import { useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api } from "./lib";

type ReviewState = "pending_review" | "accepted" | "rejected";
type Receipt = { id: string; token: string; state: ReviewState };

export default function SpaceAssessment() {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const storageKey = `common-assessment-receipt:${slug}`;
  const [receipt, setReceipt] = useState<Receipt | null>(() => {
    try { return JSON.parse(sessionStorage.getItem(storageKey) ?? "null"); }
    catch { return null; }
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const receipt = await api<Receipt>("submit-assessment", {
        ...Object.fromEntries(form), town: slug, idempotency_key: idempotencyKey,
      });
      setReceipt(receipt);
      sessionStorage.setItem(storageKey, JSON.stringify(receipt));
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not save assessment.");
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    if (!receipt || busy) return;
    setBusy(true);
    setError("");
    try {
      const { state } = await api<{ state: ReviewState }>("assessment-status", { id: receipt.id, token: receipt.token });
      const updated = { ...receipt, state };
      setReceipt(updated);
      sessionStorage.setItem(storageKey, JSON.stringify(updated));
    } catch {
      setError("Could not check assessment status. Try again.");
    } finally { setBusy(false); }
  }

  return <section className="page narrow">
    <Link to={`/town-commons/${slug}`}>Back to town profile</Link>
    <h1>Assess a public space</h1>
    <p>{params.get("town") ?? "Massachusetts"} · Record what you observed during your visit.</p>
    <p>Stay in a safe public area. If a problem needs attention, you can also <Link to="/report">file a Quick Report</Link>.</p>
    {receipt ? <div role="status">
      <h2>Assessment received</h2>
      <p>Status {receipt.state === "pending_review" ? "Pending review" : receipt.state === "accepted" ? "Accepted" : "Rejected"}</p>
      <p>Reference ID <code>{receipt.id}</code></p>
      {error && <p role="alert">{error}</p>}
      <button type="button" className="secondary" disabled={busy} onClick={() => void refresh()}>Check review status</button>
    </div> : <form onSubmit={event => void submit(event)}>
      {error && <p role="alert">{error}</p>}
      <label>Public place name<input name="place_name" required minLength={2} maxLength={120} /></label>
      <label>Type of place<select name="place_type">
        <option value="park">Park</option><option value="playground">Playground</option>
        <option value="path">Path or trail</option><option value="public facility">Other public facility</option>
      </select></label>
      <fieldset>
        <legend>What did you observe?</legend>
        {([["cleanliness", "Litter and cleanliness"], ["maintenance", "Visible wear or damage"], ["access", "Paths and access"]] as const).map(([name,label]) =>
          <label key={name}>{label}<select name={name} defaultValue="unobserved">
            <option value="unobserved">Not assessed</option>
            <option value="clear">No visible {name === "access" ? "barrier" : "concern"}</option>
            <option value="concern">Visible {name === "access" ? "barrier" : "concern"}</option>
          </select></label>)}
      </fieldset>
      <button type="submit" disabled={busy}>{busy ? "Saving…" : "Submit assessment"}</button>
    </form>}
  </section>;
}
