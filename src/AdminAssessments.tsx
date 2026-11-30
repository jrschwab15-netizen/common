import { useEffect, useState, type FormEvent } from "react";
import { adminSupabase } from "./admin-auth";

type Assessment = {
  id: string; town: string; place_name: string; place_type: string;
  cleanliness: string; maintenance: string; access: string; linked_public_id: string | null;
};
const observations: Record<string, string> = {
  clear: "No visible concern", concern: "Visible concern", unobserved: "Not assessed",
};

export default function AdminAssessments() {
  const [rows, setRows] = useState<Assessment[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void adminSupabase.rpc("assessment_review_queue_with_sources").then(({ data, error }) => {
      if (!active) return;
      if (error) setError("Could not load the assessment queue.");
      else setRows(data);
    });
    return () => { active = false; };
  }, []);

  async function review(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    const inputs = new FormData(event.currentTarget);
    try {
      const { error } = await adminSupabase.rpc("review_space_assessment", {
        p_id: id, p_decision: inputs.get("decision"), p_reason: inputs.get("reason"),
      });
      if (error) setError("Could not record this decision.");
      else {
        setRows(rows => rows?.filter(row => row.id !== id) ?? null);
        setNotice("Assessment review recorded.");
      }
    } finally { setBusy(false); }
  }

  return <section className="page">
    <h1>Public-space assessments</h1>
    <p>Review community observations. Only independently reviewed observations from approved sampling assignments can affect scores or earn assessment points.</p>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!rows && !error && <p role="status">Loading assessments…</p>}
    {rows?.length === 0 && <p>No assessments are waiting for review.</p>}
    {rows?.map(row => <article key={row.id} className="issue-card">
      <h2>{row.place_name}</h2><p>{row.town} · {row.place_type}</p>
      {row.linked_public_id && <p><a href={`/#/issues/${row.linked_public_id}`} target="_blank" rel="noreferrer">Open linked public report (new tab)</a></p>}
      <dl>
        <dt>Cleanliness</dt><dd>{observations[row.cleanliness]}</dd>
        <dt>Maintenance</dt><dd>{observations[row.maintenance]}</dd>
        <dt>Access</dt><dd>{observations[row.access]}</dd>
      </dl>
      <form onSubmit={event => void review(event, row.id)}>
        <label>Decision<select name="decision" required defaultValue="">
          <option value="" disabled>Choose a decision</option>
          <option value="accepted">Accept</option><option value="rejected">Reject</option>
        </select></label>
        <label>Review reason<textarea name="reason" maxLength={500} required /></label>
        <button type="submit" disabled={busy}>Record decision</button>
      </form>
    </article>)}
  </section>;
}
