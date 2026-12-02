import { useEffect, useState, type FormEvent } from "react";
import { adminSupabase } from "./admin-auth";

type Check = { id: string; public_id: string; title: string; answer: boolean; state: "pending" | "accepted"; note: string; reopening: boolean; has_photo: boolean };

export default function AdminVerifications() {
  const [checks, setChecks] = useState<Check[] | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, reload] = useState(0);
  const reference = new URLSearchParams(window.location.search).get("verification");
  const [filter, setFilter] = useState(reference ? "reference" : "pending");
  const [photo, setPhoto] = useState<{ id: string; url: string } | null>(null);

  useEffect(() => {
    let current = true;
    void adminSupabase.rpc("verification_review_queue_with_evidence").then(({ data, error }) => {
      if (!current) return;
      if (error) setError("Could not load the verification queue.");
      else setChecks(data);
    });
    return () => { current = false; };
  }, [version]);

  async function review(event: FormEvent<HTMLFormElement>, check: Check) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    const data = new FormData(event.currentTarget);
    try {
      const usePrivatePhoto = data.get("decision") === "accepted" && data.get("private-evidence") === "on";
      const { error } = usePrivatePhoto
        ? await adminSupabase.rpc("accept_independent_check_with_private_photo", { p_check: check.id, p_reason: data.get("reason") })
        : await adminSupabase.rpc("review_independent_check", {
        p_check: check.id, p_decision: data.get("decision"), p_reason: data.get("reason"),
        p_source: data.get("source") || null,
      });
      if (error) setError(error.code === "42501" ? "Independent review with moderator access is required." : "Could not record the review. Check the decision and evidence source.");
      else {
        setPhoto(null);
        setMessage("Verification review recorded.");
        reload(value => value + 1);
      }
    } finally { setBusy(false); }
  }

  const visible = checks?.filter(check => filter === "reference" ? check.id === reference : filter === "all" || (check.state === "pending" &&
    (filter === "pending" || (filter === "fixes" ? check.answer : check.reopening))));

  return <section className="page">
    <h1>Independent verifications</h1>
    <p>Review evidence from other contributors before granting points or marking a fix verified.</p>
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {!checks && !error && <p role="status">Loading checks…</p>}
    <label>Filter checks <select value={filter} onChange={event => setFilter(event.target.value)}>
      {reference && <option value="reference">Linked evidence review</option>}
      <option value="pending">All pending checks</option><option value="fixes">Pending fixes</option>
      <option value="reopen">Pending reopening evidence</option><option value="all">Pending and accepted checks</option>
    </select></label>
    {visible?.length === 0 && <p>No checks match this filter.</p>}
    {visible?.map(check => <article className="issue-card" key={check.id}>
      <h2>{check.title}</h2>
      <p>{check.answer ? "Contributor observed a fix" : "Contributor observed the issue still present"} · {check.state}</p>
      {check.note && <p>{check.note}</p>}
      {check.has_photo && <button className="secondary" type="button" disabled={busy} onClick={async () => {
        setBusy(true);
        setError("");
        setPhoto(null);
        try {
          const { data, error } = await adminSupabase.functions.invoke<{ url: string }>("common-api", {
            body: { action: "verification-review-photo", id: check.id },
          });
          if (error || !data) throw error;
          setPhoto({ id: check.id, url: data.url });
        } catch { setError("Could not open private evidence. Confirm your moderator session."); }
        finally { setBusy(false); }
      }}>View private evidence</button>}
      {photo?.id === check.id && <img className="photo-preview" src={photo.url} alt="Private verification evidence" referrerPolicy="no-referrer" />}
      <a href={`/#/issues/${check.public_id}`} target="_blank" rel="noreferrer">Open public issue (new tab)</a>
      <form key={check.state} onSubmit={event => void review(event, check)}>
        <label>Review decision<select name="decision" required defaultValue="">
          <option value="" disabled>Choose a decision</option>
          {check.state === "pending" && <option value="accepted">Accept</option>}
          <option value="rejected">{check.state === "accepted" ? "Revoke verification reward" : "Decline"}</option>
        </select></label>
        {check.state === "pending" && <>
          <label>Evidence source URL<input type="url" name="source" maxLength={1000} /></label>
          {photo?.id === check.id && <label><input type="checkbox" name="private-evidence" /> I reviewed the private photo and am using it as the evidence source</label>}
        </>}
        <label>Review reason<textarea name="reason" maxLength={500} required /></label>
        <button type="submit" disabled={busy}>Save decision</button>
      </form>
    </article>)}
  </section>;
}
