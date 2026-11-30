import { useEffect, useState, type FormEvent } from "react";
import { adminSupabase as supabase } from "./admin-auth";

type ReviewState = "pending" | "approved" | "denied" | "revoked" | "reinstated";
type Action = "approve" | "deny" | "revoke" | "reinstate" | "revoke-reinstated";
type Review = {
  submission_id: string;
  public_id: string;
  category: string;
  town: string;
  location: string;
  submitted_at: string;
  review_state: ReviewState;
  decision_reason: string | null;
  can_reinstate: boolean;
};

const labels: Record<ReviewState, string> = {
  pending: "Needs review",
  approved: "Approved",
  denied: "Denied",
  revoked: "Revoked",
  reinstated: "Reinstated",
};

const actionLabels: Record<Action, string> = {
  approve: "Approve reward",
  deny: "Deny reward",
  revoke: "Revoke reward",
  reinstate: "Reinstate original reward",
  "revoke-reinstated": "Revoke reinstated reward",
};

export default function ReportModeration() {
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<ReviewState | "all">("pending");
  const [selection, setSelection] = useState<{ id: string; action: Action } | null>(null);

  useEffect(() => {
    let active = true;
    void supabase.rpc("report_reward_revision_queue").then(({ data, error }) => {
      if (!active) return;
      if (error) {
        setReviews(null);
        setError(error.code === "42501" ? "Report review permission is required." : "Could not load the review queue.");
      } else {
        setReviews(data);
      }
    });
    return () => { active = false; };
  }, [reload]);

  async function review(event: FormEvent<HTMLFormElement>, report: Review, action: Action) {
    event.preventDefault();
    if (busy) return;
    const inputs = new FormData(event.currentTarget);
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const revised = action === "reinstate" || action === "revoke-reinstated";
      const { error } = revised ? await supabase.rpc("revise_report_reward", {
        p_submission: report.submission_id,
        p_enabled: action === "reinstate",
        p_reason: inputs.get("reason"),
      }) : await supabase.rpc("moderate_report_reward", {
        p_submission: report.submission_id,
        p_action: action,
        p_reason: inputs.get("reason"),
        p_source: inputs.get("source"),
      });
      if (error) {
        setError(error.code === "42501" ? "Report review permission is required." : "Could not record this decision. Check the report and refresh the queue before retrying.");
        return;
      }
      setNotice(`Reward decision recorded for ${report.category} in ${report.town}.`);
      setSelection(null);
      setReload(value => value + 1);
    } finally {
      setBusy(false);
    }
  }

  const visible = reviews?.filter(report => filter === "all" || report.review_state === filter);

  return <section className="page" aria-labelledby="admin-title">
    <div className="eyebrow">Common admin</div>
    <h1 id="admin-title">Report reward review</h1>
    <p>Review published evidence for Common Points eligibility.</p>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="filters">
      {reviews && <label>Review status
        <select value={filter} onChange={event => {
          setFilter(event.currentTarget.value as ReviewState | "all");
          setSelection(null);
        }}>
          <option value="all">All statuses</option>
          {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>}
      <button type="button" className="secondary" disabled={busy} onClick={() => {
        setError("");
        setReload(value => value + 1);
      }}>Refresh queue</button>
    </div>
    {!reviews && !error && <p role="status">Loading review queue…</p>}
    {visible?.length === 0 && <p>No reports match this status.</p>}
    {visible?.map(report => {
      const action = selection?.id === report.submission_id ? selection.action : null;
      return <article key={report.submission_id} className="issue-card">
        <h2>{report.category}</h2>
        <p>{report.town} · {report.location} · {labels[report.review_state]}</p>
        <p>Submitted <time dateTime={report.submitted_at}>{new Date(report.submitted_at).toLocaleDateString("en-US", { timeZone: "America/New_York" })}</time></p>
        {report.decision_reason && <p>Decision reason — {report.decision_reason}</p>}
        <a href={`/#/issues/${report.public_id}`} target="_blank" rel="noreferrer">Open public report (new tab)</a>
        {!action && <div className="filters">
          {report.review_state === "pending" && (["approve", "deny"] as const).map(value =>
            <button type="button" key={value} className="secondary" disabled={busy} onClick={() => setSelection({ id: report.submission_id, action: value })}>{actionLabels[value]}</button>)}
          {report.review_state === "approved" && <button type="button" className="secondary" disabled={busy} onClick={() => setSelection({ id: report.submission_id, action: "revoke" })}>Revoke reward</button>}
          {report.review_state === "revoked" && report.can_reinstate && <button type="button" className="secondary" disabled={busy} onClick={() => setSelection({ id: report.submission_id, action: "reinstate" })}>Reinstate original reward</button>}
          {report.review_state === "reinstated" && <button type="button" className="secondary" disabled={busy} onClick={() => setSelection({ id: report.submission_id, action: "revoke-reinstated" })}>Revoke reinstated reward</button>}
        </div>}
        {action && <form key={action} onSubmit={event => void review(event, report, action)}>
          {action === "approve" && <>
            <label>Official maintenance responsibility source
              <input name="source" type="url" placeholder="https://" required maxLength={1000} />
            </label>
            <label>
              <input type="checkbox" required /> I reviewed the location and public photo and confirmed public maintenance responsibility and a distinct report.
            </label>
          </>}
          <label>Review reason<textarea name="reason" required maxLength={500} /></label>
          <button type="submit" disabled={busy}>{actionLabels[action]}</button>{" "}
          <button type="button" className="secondary" disabled={busy} onClick={() => setSelection(null)}>Cancel</button>
        </form>}
      </article>;
    })}
  </section>;
}
