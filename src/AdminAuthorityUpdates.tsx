import { useState, type FormEvent } from "react";
import { adminSupabase } from "./admin-auth";

export default function AdminAuthorityUpdates() {
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function record(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setStatus("");
    setError("");
    try {
      const data = new FormData(event.currentTarget);
      const { error } = await adminSupabase.rpc("record_verified_authority_update", {
        p_public_id: data.get("issue"), p_kind: data.get("kind"), p_authority: data.get("authority"),
        p_source: data.get("source"), p_occurred_at: new Date(String(data.get("occurred"))).toISOString(),
      });
      if (error) setError(error.message);
      else setStatus("Verified authority update recorded.");
    } catch { setError("Could not record the update."); }
    finally { setBusy(false); }
  }
  return <section className="page narrow">
    <h1>Authority updates</h1>
    <p>Record a delivery or response that can be verified from a source. A reported completion remains separate from an independently verified fix.</p>
    <form onSubmit={event => void record(event)}>
      <label>Public issue ID<input name="issue" required /></label>
      <label>Update<select name="kind">
        <option value="delivered">Verified delivery</option>
        <option value="acknowledged">Authority acknowledgment</option>
        <option value="reported_complete">Authority reported completion</option>
      </select></label>
      <label>Responsible authority<input name="authority" minLength={2} maxLength={120} required /></label>
      <label>Evidence URL<input name="source" type="url" maxLength={1000} required /></label>
      <label>Evidence date and time (your device’s time zone)<input name="occurred" type="datetime-local" required /></label>
      <button disabled={busy} type="submit">Record update</button>
    </form>
    {status && <p role="status">{status}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
