import { useEffect, useState } from "react";
import { supabase } from "./lib";
import ReportActivity from "./ReportActivity";
import { pointLevel } from "./point-level";

type Balance = { lifetime: number; monthly: number };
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

  const level = balance ? pointLevel(balance.lifetime) : null;
  const next = level?.next;

  return <section className="city-statistics" aria-labelledby="report-impact-title">
    <h2 id="report-impact-title">My Impact</h2>
    {status && <p role="status">{status}</p>}
    {status === "Common Points are unavailable." && <button type="button" className="secondary" onClick={() => setRetry(retry + 1)}>Retry</button>}
    {balance && !level && <p role="alert">This balance could not be reconciled. Common Points progress is unavailable.</p>}
    {balance && level && <>
      <dl className="city-statistics-totals">
        <div><dt>Lifetime points</dt><dd>{balance.lifetime}</dd></div>
        <div><dt>This month</dt><dd>{balance.monthly}</dd></div>
        <div><dt>Level</dt><dd>{level.name}</dd></div>
      </dl>
      {next && <>
        <label htmlFor="report-level-progress">{next.remaining} points to {next.name}</label>{" "}
        <progress id="report-level-progress" value={next.progress} max={next.span} />
      </>}
      <p>Eligible contributions earn points after independent review.</p>
      {estimate && estimate.contributions > 0 && <p>{estimate.contributions} contributions pending review · Up to {estimate.maximum_points} estimated points. Pending points are excluded from your balance.</p>}
    </>}
    <ReportActivity />
  </section>;
}
