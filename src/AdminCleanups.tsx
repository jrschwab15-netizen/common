import { useEffect, useState, type FormEvent } from "react";
import { adminSupabase } from "./admin-auth";

type Cleanup = { id: string; place_name: string; state: "pending" | "accepted" };

export default function AdminCleanups() {
  const [rows, setRows] = useState<Cleanup[] | null>(null);
  const [photos, setPhotos] = useState<{ id: string; urls: string[] } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, reload] = useState(0);

  useEffect(() => {
    let active = true;
    void adminSupabase.rpc("cleanup_review_queue").then(({ data, error }) => {
      if (!active) return;
      if (error) setError("Could not load cleanup evidence.");
      else setRows(data);
    });
    return () => { active = false; };
  }, [version]);

  async function view(row: Cleanup) {
    setError("");
    setPhotos(null);
    setBusy(true);
    try {
      const { data, error } = await adminSupabase.functions.invoke<{ urls: string[] }>("common-api", {
        body: { action: "cleanup-review-photos", id: row.id },
      });
      if (error || !data) throw error;
      setPhotos({ id: row.id, urls: data.urls });
    } catch { setError("Could not open private photos. Confirm your admin session."); }
    finally { setBusy(false); }
  }

  async function review(event: FormEvent<HTMLFormElement>, row: Cleanup) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    const form = new FormData(event.currentTarget);
    try {
      const { error } = await adminSupabase.rpc("review_cleanup_submission", {
        p_id: row.id, p_decision: form.get("decision"), p_reason: form.get("reason"),
      });
      if (error) setError("Could not record this review.");
      else { setNotice("Cleanup review recorded."); setPhotos(null); reload(value => value + 1); }
    } finally { setBusy(false); }
  }

  return <section className="page">
    <h1>Cleanup evidence</h1>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!rows && !error && <p role="status">Loading cleanup submissions…</p>}
    {rows?.length === 0 && <p>No cleanup evidence to review.</p>}
    {rows?.map(row => <article className="issue-card" key={row.id}>
      <h2>{row.place_name}</h2>
      <p>{row.state === "accepted" ? "Accepted" : "Pending review"}</p>
      <button className="secondary" type="button" disabled={busy} onClick={() => void view(row)}>Open private before and after photos</button>
      {photos?.id === row.id && <>
        {photos.urls.map((url, index) => <img key={url} className="photo-preview" src={url} alt={index === 0 ? "Before cleanup" : "After cleanup"} referrerPolicy="no-referrer" />)}
        <form key={row.state} onSubmit={event => void review(event, row)}>
          <label>Decision<select name="decision">{row.state === "pending" && <option value="accepted">Accept</option>}
            <option value="declined">{row.state === "accepted" ? "Revoke reward" : "Decline"}</option></select></label>
          <label>Review reason<textarea name="reason" maxLength={500} required /></label>
          <button disabled={busy} type="submit">Save review</button>
        </form>
      </>}
    </article>)}
  </section>;
}
