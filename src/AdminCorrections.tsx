import { useEffect, useState, type FormEvent } from "react";
import { adminSupabase } from "./admin-auth";

type Request = { id: string; submission_id: string; reason: string };

export default function AdminCorrections() {
  const [rows, setRows] = useState<Request[] | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, reload] = useState(0);
  useEffect(() => {
    let active = true;
    void adminSupabase.rpc("report_correction_queue").then(({ data, error }) => {
      if (!active) return;
      if (error) setError("Could not load correction requests.");
      else setRows(data);
    });
    return () => { active = false; };
  }, [version]);

  async function submit(event: FormEvent<HTMLFormElement>, request?: Request) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    const data = new FormData(event.currentTarget);
    try {
      const result = request
        ? await adminSupabase.rpc("decide_report_correction", {
          p_id: request.id, p_decision: data.get("decision"), p_reason: data.get("reason"),
        })
        : await adminSupabase.rpc("merge_duplicate_issue", {
          p_source: data.get("source"), p_canonical: data.get("canonical"), p_reason: data.get("reason"),
        });
      if (result.error) setError(result.error.message);
      else {
        setStatus(request ? "Decision recorded." : "Duplicate issue merged.");
        reload(value => value + 1);
      }
    } finally { setBusy(false); }
  }

  return <section className="page narrow">
    <h1>Report corrections</h1>
    {status && <p role="status">{status}</p>}
    {error && <p role="alert">{error}</p>}
    <details>
      <summary>Merge a duplicate public issue</summary>
      <form onSubmit={event => void submit(event)}>
        <label>Duplicate public issue ID<input name="source" required /></label>
        <label>Canonical public issue ID<input name="canonical" required /></label>
        <label>Merge reason<textarea name="reason" maxLength={500} required /></label>
        <button disabled={busy} type="submit">Merge duplicate</button>
      </form>
    </details>
    <h2>Correction and appeal queue</h2>
    {!rows && !error && <p role="status">Loading correction requests…</p>}
    {rows?.length === 0 && <p>No correction requests are waiting.</p>}
    {rows?.map(row => <article className="issue-card" key={row.id}>
      <p><strong>Private submission {row.submission_id}</strong></p>
      <p>{row.reason}</p>
      <form onSubmit={event => void submit(event, row)}>
        <label>Decision<select name="decision"><option value="accepted">Accept</option><option value="declined">Decline</option></select></label>
        <label>Decision reason<textarea name="reason" maxLength={500} required /></label>
        <button disabled={busy} type="submit">Record decision</button>
      </form>
    </article>)}
  </section>;
}
