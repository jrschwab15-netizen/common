import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api, supabase } from "./lib";

type Sample = { id: string; name: string; place_type: string; accessibility_applicable: boolean; frame_version: string };
type ReviewState = "pending_review" | "accepted" | "rejected";
type Receipt = { id: string; token: string; state: ReviewState; claimed?: boolean };

export default function SpaceAssessment({ signedIn }: { signedIn: boolean }) {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const linkedIssue = params.get('issue');
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const storageKey = `common-assessment-receipt:${slug}`;
  const [receipt, setReceipt] = useState<Receipt | null>(() => {
    try { return JSON.parse(sessionStorage.getItem(storageKey) ?? "null"); }
    catch { return null; }
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [units, setUnits] = useState<Sample[]>([]);
  const [selected, setSelected] = useState("");
  const [mode, setMode] = useState<"structured" | "positive">("structured");
  const [samplesUnavailable, setSamplesUnavailable] = useState(false);
  const unit = units.find(candidate => candidate.id === selected);

  useEffect(() => {
    let active = true;
    void supabase.rpc("active_index_sampling_units", { p_town_slug: slug }).then(({ data, error }) => {
      if (!active) return;
      if (error) setSamplesUnavailable(true);
      else setUnits(data);
    });
    return () => { active = false; };
  }, [slug]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const receipt = await api<Receipt>("submit-assessment", {
        ...Object.fromEntries(form), town: slug, idempotency_key: idempotencyKey,
        ...(linkedIssue ? { linked_public_issue: linkedIssue } : {}),
        ...(unit ? { place_name: unit.name, place_type: unit.place_type, sampling_unit_id: unit.id } : {}),
        ...(unit && !unit.accessibility_applicable ? { access: "unobserved" } : {}),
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
      const { state, claimed } = await api<{ state: ReviewState; claimed: boolean }>("assessment-status", { id: receipt.id, token: receipt.token });
      const updated = { ...receipt, state, claimed };
      setReceipt(updated);
      sessionStorage.setItem(storageKey, JSON.stringify(updated));
    } catch {
      setError("Could not check assessment status. Try again.");
    } finally { setBusy(false); }
  }

  async function claim() {
    if (!receipt || busy) return;
    setBusy(true);
    setError("");
    try {
      await api("claim-assessment", { id: receipt.id, token: receipt.token });
      const updated = { ...receipt, claimed: true };
      setReceipt(updated);
      sessionStorage.setItem(storageKey, JSON.stringify(updated));
    } catch (error) { setError(error instanceof Error ? error.message : "Could not claim assessment."); }
    finally { setBusy(false); }
  }

  return <section className="page narrow">
    <Link to={`/town-commons/${slug}`}>Back to town profile</Link>
    <h1>Assess a public space</h1>
    <p>{params.get("town") ?? "Community assessment"} · Record what you observed during your visit.</p>
    {linkedIssue && <p>Linked to <Link to={`/issues/${encodeURIComponent(linkedIssue)}`}>the public report</Link>. If this is the same evidence as your report, only one base contribution earns points.</p>}
    <p>Stay in a safe public area. If a problem needs attention, you can also <Link to="/report">file a Quick Report</Link>.</p>
    {receipt ? <div role="status">
      <h2>Assessment received</h2>
      <p>Status {receipt.state === "pending_review" ? "Pending review" : receipt.state === "accepted" ? "Accepted" : "Rejected"}</p>
      <p>Reference ID <code>{receipt.id}</code> · <Link to={`/assessment-receipt/${receipt.id}/${receipt.token}`}>Open or save your private receipt</Link></p>
      <p>Save your receipt before starting another assessment.</p>
      <button type="button" className="secondary" disabled={busy} onClick={() => {
        sessionStorage.removeItem(storageKey);
        setReceipt(null);
        setError("");
        setSelected("");
        setMode("structured");
        setIdempotencyKey(crypto.randomUUID());
      }}>Start another assessment</button>
      {error && <p role="alert">{error}</p>}
      <button type="button" className="secondary" disabled={busy} onClick={() => void refresh()}>Check review status</button>
      {receipt.claimed ? <p>Assessment linked to your account.</p> : signedIn ? <button type="button" disabled={busy} onClick={() => void claim()}>Link to my account</button> : <p><Link to="/auth/member">Sign in</Link> and return here to link this assessment to your account.</p>}
    </div> : <form onSubmit={event => void submit(event)}>
      {error && <p role="alert">{error}</p>}
      {units.length > 0 && <label>Sampling assignment
        <select value={selected} onChange={event => setSelected(event.currentTarget.value)}>
          <option value="">Assess another public place</option>
          {units.map(unit => <option key={unit.id} value={unit.id}>{unit.name} · {unit.place_type}</option>)}
        </select>
      </label>}
      {samplesUnavailable && <p role="status">Sampling assignments could not be loaded. You can still submit a descriptive assessment.</p>}
      {unit ? <p>Sampling frame {unit.frame_version} · {unit.name}</p> : <>
      <label>Public place name<input name="place_name" required minLength={2} maxLength={120} /></label>
      <label>Type of place<select name="place_type">
        <option value="park">Park</option><option value="playground">Playground</option>
        <option value="path">Path or trail</option><option value="public facility">Other public facility</option>
      </select></label>
      </>}
      <label>Observation type<select name="assessment_mode" value={mode} onChange={event =>
        setMode(event.currentTarget.value === "positive" ? "positive" : "structured")}>
        <option value="structured">Structured assessment</option><option value="positive">Positive condition observation</option>
      </select></label>
      <fieldset key={(unit?.id ?? "descriptive") + mode}>
        <legend>What did you observe?</legend>
        {([["cleanliness", "Litter and cleanliness"], ["maintenance", "Visible wear or damage"], ["access", "Paths and access"]] as const).map(([name,label]) =>
          <label key={name}>{label}<select name={name} defaultValue="unobserved" disabled={name === "access" && unit?.accessibility_applicable === false}>
            <option value="unobserved">Not assessed</option>
            <option value="clear">No visible {name === "access" ? "barrier" : "concern"}</option>
            {mode === "structured" && <option value="concern">Visible {name === "access" ? "barrier" : "concern"}</option>}
          </select></label>)}
      </fieldset>
      {mode === "structured" && unit && <label>Overall visible condition<select name="early_condition" defaultValue="">
        <option value="">Not observed</option><option value="good">Good</option><option value="minor">Minor concern</option>
        <option value="moderate">Moderate concern</option><option value="significant">Significant concern</option><option value="severe">Severe concern</option>
      </select></label>}
      <button type="submit" disabled={busy}>{busy ? "Saving…" : "Submit assessment"}</button>
    </form>}
  </section>;
}
