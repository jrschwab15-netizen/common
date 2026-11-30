import { useEffect, useState } from "react";
import { supabase } from "./lib";
import ReportActivity from "./ReportActivity";

type Balance = { lifetime: number; monthly: number };
const levels = [
  [0, "Neighbor"], [100, "Community Scout"], [300, "Neighborhood Steward"],
  [1000, "Community Champion"], [2500, "Civic Ambassador"],
  [5000, "Common Guardian"], [10000, "Local Legend"],
] as const;

export default function ReportPoints() {
  const [balance, setBalance] = useState<Balance | null>(null);
  const [status, setStatus] = useState("Loading Common Points…");
  const [retry, setRetry] = useState(0);
  const [estimate, setEstimate] = useState<{ contributions: number; maximum_points: number } | null>(null);

  useEffect(() => {
    let active = true;
    setStatus("Loading Common Points…");
    void supabase.rpc("my_report_points").single().then(({ data, error }) => {
      if (!active) return;
      if (error || !data) {
        setStatus("Common Points are unavailable.");
        return;
      }
      setBalance(data as Balance);
      setStatus("");
    });
    setEstimate(null);
    void supabase.rpc("my_pending_points_estimate").single().then(({ data, error }) => {
      if (active && !error) setEstimate(data as { contributions: number; maximum_points: number });
    });
    return () => { active = false; };
  }, [retry]);

  const currentIndex = balance ? levels.filter(([threshold]) => balance.lifetime >= threshold).length - 1 : -1;
  const current = levels[currentIndex];
  const next = levels[currentIndex + 1];

  return <section className="city-statistics" aria-labelledby="report-impact-title">
    <h2 id="report-impact-title">My Impact</h2>
    {status && <p role="status">{status}</p>}
    {status === "Common Points are unavailable." && <button type="button" className="secondary" onClick={() => setRetry(retry + 1)}>Retry</button>}
    {balance && current && <>
      <dl className="city-statistics-totals">
        <div><dt>Lifetime points</dt><dd>{balance.lifetime}</dd></div>
        <div><dt>This month</dt><dd>{balance.monthly}</dd></div>
        <div><dt>Level</dt><dd>{current[1]}</dd></div>
      </dl>
      {next && <>
        <label htmlFor="report-level-progress">{next[0] - balance.lifetime} points to {next[1]}</label>{" "}
        <progress id="report-level-progress" value={balance.lifetime - current[0]} max={next[0] - current[0]} />
      </>}
      <p>Eligible contributions earn points after independent review.</p>
      {estimate && estimate.contributions > 0 && <p>{estimate.contributions} contributions pending review · Up to {estimate.maximum_points} estimated points. Pending points are excluded from your balance.</p>}
    </>}
    <ReportActivity />
  </section>;
}
