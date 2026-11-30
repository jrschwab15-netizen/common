import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "./lib";

type Correction = { id: string; reason: string; decision: "accepted" | "declined" | null; decision_reason: string | null };

export default function ReportCorrection({ submissionId }: { submissionId: string }) {
  const [rows, setRows] = useState<Correction[] | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, reload] = useState(0);

  useEffect(() => {
    let active = true;
    void supabase.rpc("my_report_corrections", { p_submission: submissionId }).then(({ data, error }) => {
      if (!active) return;
      if (error) setError("Could not load correction requests.");
      else setRows(data);
    });
    return () => { active = false; };
  }, [submissionId, version]);

  async function request(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error } = await supabase.rpc("request_report_correction", { p_submission: submissionId, p_reason: reason });
      if (error) setError("Could not send the request.");
      else {
        setReason("");
        setNotice("Your correction request is pending review.");
        reload(value => value + 1);
      }
    } finally { setBusy(false); }
  }

  return <details className="notice">
    <summary>Request a correction or appeal a decision</summary>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    {!rows && !error && <p role="status">Loading requests…</p>}
    {rows && !rows.some(row => !row.decision) && <form onSubmit={event => void request(event)}>
      <label>What should Common review?<textarea required maxLength={500} value={reason} onChange={event => setReason(event.currentTarget.value)} /></label>
      <button type="submit" disabled={busy}>Send correction request</button>
    </form>}
    {rows?.map(row => <section key={row.id}>
      <p><strong>{row.decision ? `Review ${row.decision}` : "Pending review"}</strong> · {row.reason}</p>
      {row.decision_reason && <p>{row.decision_reason}</p>}
    </section>)}
  </details>;
}
