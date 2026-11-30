import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "./lib";

type ReviewState = "pending_review" | "accepted" | "rejected";
const labels: Record<ReviewState, string> = { pending_review: "Pending review", accepted: "Accepted", rejected: "Rejected" };

export default function AssessmentReceipt({ signedIn }: { signedIn: boolean }) {
  const { id, token } = useParams();
  const [state, setState] = useState<ReviewState | null>(null);
  const [claimed, setClaimed] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, reload] = useState(0);

  useEffect(() => {
    let active = true;
    void api<{ state: ReviewState; claimed: boolean }>("assessment-status", { id, token }).then(result => {
      if (!active) return;
      setState(result.state);
      setClaimed(result.claimed);
    }).catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, [id, token, version, signedIn]);

  async function claim() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api("claim-assessment", { id, token });
      setClaimed(true);
    } catch (error) { setError(error instanceof Error ? error.message : "Could not claim this assessment."); }
    finally { setBusy(false); }
  }

  return <section className="page narrow">
    <h1>Private assessment receipt</h1>
    <p>Keep this link private. It contains your assessment access token.</p>
    {error && <p role="alert">{error}</p>}
    {!state && !error && <p role="status">Loading review status…</p>}
    {state && <p role="status">{labels[state]}</p>}
    <button type="button" className="secondary" disabled={busy} onClick={() => { setError(""); reload(value => value + 1); }}>Refresh status</button>
    {claimed && <p>Assessment linked to your account.</p>}
    {state && !claimed && signedIn && <button type="button" disabled={busy} onClick={() => void claim()}>Link to my account</button>}
    {!signedIn && <p><Link to="/auth/member">Sign in</Link> and return to this receipt to link it to your account.</p>}
  </section>;
}
