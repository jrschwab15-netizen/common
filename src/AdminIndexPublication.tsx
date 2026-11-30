import { useEffect, useState, type FormEvent } from "react";
import { adminSupabase } from "./admin-auth";

type Frame = { id: string; town: string; version: string };
type Configuration = { frames: Frame[]; methods: string[] };
type Preview = { town: string; status: string; score: number | null; covered: number; eligible: number; observations: number };

export default function AdminIndexPublication() {
  const [config, setConfig] = useState<Configuration | null>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, reload] = useState(0);
  const [preview, setPreview] = useState<Preview[]>([]);

  useEffect(() => {
    let active = true;
    void adminSupabase.rpc("index_admin_configuration").single().then(({ data, error }) => {
      if (!active) return;
      if (error) setError("Could not load the Index configuration.");
      else setConfig(data as Configuration);
    });
    return () => { active = false; };
  }, [refresh]);

  async function submit(event: FormEvent<HTMLFormElement>, operation: "method" | "evidence" | "publish") {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    const data = new FormData(event.currentTarget);
    const previewOnly = operation === "publish" && ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === "preview";
    try {
      let result;
      if (operation === "method") {
        const targets: unknown = JSON.parse(String(data.get("targets")));
        if (!Array.isArray(targets)) throw new Error("Enter the approved response targets as a JSON array.");
        result = await adminSupabase.rpc("approve_index_method", {
          p_version: data.get("version"), p_class: data.get("class"), p_source: data.get("source"),
          p_description: data.get("description"), p_allow_ranked: data.get("ranked") === "on", p_targets: targets,
        });
      } else if (operation === "evidence") {
        result = await adminSupabase.rpc("record_index_issue_event", {
          p_public_id: data.get("issue"), p_unit: data.get("unit") || null, p_kind: data.get("kind"),
          p_severity: data.get("severity") || null, p_occurred_at: new Date(String(data.get("occurred"))).toISOString(),
          p_source: data.get("source"),
        });
      } else if (previewOnly) {
        result = await adminSupabase.rpc("preview_index_snapshot_batch", {
          p_frames: data.getAll("frame"), p_version: data.get("version"), p_window_end: data.get("window"),
        });
      } else {
        result = await adminSupabase.rpc("publish_index_snapshot_batch", {
          p_frames: data.getAll("frame"), p_version: data.get("version"), p_window_end: data.get("window"), p_reason: data.get("reason"),
        });
      }
      if (result.error) throw new Error(result.error.message);
      if (previewOnly) {
        setPreview(result.data);
        setStatus("Preview calculated.");
        return;
      }
      setPreview([]);
      if (operation === "publish" && !result.data?.published) throw new Error("Snapshot publication failed. The previous cohort is still published.");
      setStatus(operation === "publish" ? "Calculated snapshot published." :
        operation === "method" ? "Methodology approved." : "Issue evidence recorded.");
      if (operation === "method") reload(value => value + 1);
    } catch (error) { setError(error instanceof Error ? error.message : "Could not save the Index decision."); }
    finally { setBusy(false); }
  }

  return <section className="page narrow">
    <h1>Common Index publication</h1>
    {status && <p role="status">{status}</p>}
    {error && <p role="alert">{error}</p>}
    <details>
      <summary>Approve a methodology version</summary>
      <form onSubmit={event => void submit(event, "method")}>
        <label>Method version<input name="version" required maxLength={80} /></label>
        <label>Comparison class<input name="class" required maxLength={100} /></label>
        <label>Methodology source<input name="source" type="url" required /></label>
        <label>Approval rationale and comparability limits<textarea name="description" required maxLength={2000} /></label>
        <label>Approved response targets (JSON)<textarea name="targets" required aria-describedby="response-target-fields" /></label>
        <p id="response-target-fields">Include category, calendar_days, target_type (common_benchmark or authority_sla) and source_url for each target.</p>
        <label><input name="ranked" type="checkbox" /> Approve ranked publication for comparable frames when all thresholds pass</label>
        <button type="submit" disabled={busy}>Approve methodology</button>
      </form>
    </details>
    <details>
      <summary>Record verified issue evidence</summary>
      <form onSubmit={event => void submit(event, "evidence")}>
        <label>Public issue ID<input name="issue" required /></label>
        <label>Sampling unit ID<input name="unit" /></label>
        <label>Evidence<select name="kind">
          <option value="authority_receipt">Authority receipt</option>
          <option value="verified_open">Verified open issue</option>
          <option value="verified_fixed">Independently verified fix</option>
          <option value="verified_reopened">Verified recurrence or reopening</option>
          <option value="independent_followup">Independent follow-up</option>
        </select></label>
        <label>Reviewed severity<select name="severity"><option value="">Not applicable</option>
          <option value="low">Low</option><option value="moderate">Moderate</option><option value="high">High</option>
          <option value="critical_non_emergency">Critical, non-emergency</option>
        </select></label>
        <label>Evidence date and time (your device’s time zone)<input type="datetime-local" name="occurred" required /></label>
        <label>Evidence source<input name="source" type="url" required /></label>
        <button type="submit" disabled={busy}>Record evidence</button>
      </form>
    </details>
    <details open>
      <summary>Calculate and publish a town snapshot</summary>
      <form onChange={() => setPreview([])} onSubmit={event => void submit(event, "publish")}>
        <label>Sampling frames<select name="frame" multiple required defaultValue={[]}>
          {config?.frames.map(frame => <option key={frame.id} value={frame.id}>{frame.town} · {frame.version}</option>)}
        </select></label>
        <label>Method version<select name="version" required defaultValue=""><option disabled value="">Choose a version</option>
          {config?.methods.map(method => <option key={method}>{method}</option>)}
        </select></label>
        <label>Last day included (Massachusetts local date)<input name="window" type="date" required /></label>
        <label>Publication reason<textarea name="reason" required maxLength={500} /></label>
        <button type="submit" value="preview" formNoValidate disabled={busy || !config?.frames.length || !config?.methods.length}>Preview scores</button>
        <button type="submit" disabled={busy || !config?.frames.length || !config?.methods.length}>Publish calculated snapshot</button>
      </form>
      {preview.length>0 && <ul aria-label="Snapshot preview">{preview.map((row,i) =>
        <li key={i}>{row.town} · {row.status} · {row.score ?? "Score unavailable"} · {row.observations} observations · {row.covered} of {row.eligible} units covered</li>)}</ul>}
    </details>
  </section>;
}
