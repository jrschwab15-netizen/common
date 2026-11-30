import { useEffect, useState } from "react";
import { adminSupabase } from "./admin-auth";

type Metric = { metric: string; value: number; denominator: number | null };

const labels: Record<string, string> = {
  daily_contributors: "Active contributors today",
  weekly_contributors: "Active contributors this week",
  monthly_contributors: "Active contributors this month",
  new_contributors_this_month: "First-time contributors this month",
  returning_contributors_this_month: "Returning contributors this month",
  contributors_since_launch: "Contributors since launch",
  registered_accounts: "Confirmed registrations",
  return_day_7: "Day 7 contributor return",
  return_day_30: "Day 30 contributor return",
  report_intake: "Reports submitted",
  reports_pending_review: "Reports awaiting review",
  reports_rejected: "Reports rejected",
  guest_claims: "Guest reports claimed",
  checks_accepted: "Reviewed checks accepted",
  published_open_issues: "Published open issues",
  published_verified_fixes: "Published independently verified fixes",
  points_awarded: "Common Points awarded",
  points_reversed: "Common Points reversed",
  challenge_memberships: "Weekly challenge memberships",
  ranked_participation_towns: "Towns with published participation ranks",
  approved_sampling_towns: "Towns with approved Index sampling frames",
};

export default function AdminCommunityMetrics() {
  const [metrics, setMetrics] = useState<Metric[] | null>(null);
  const [error, setError] = useState(false);
  const [version, reload] = useState(0);
  useEffect(() => {
    let active = true;
    void adminSupabase.rpc("admin_community_metrics").then(({ data, error }) => {
      if (!active) return;
      if (error) setError(true);
      else setMetrics(data);
    });
    return () => { active = false; };
  }, [version]);

  return <section className="page narrow">
    <h1>Community metrics</h1>
    <p>Contributor metrics count distinct accounts with accepted contributions. Calendar periods follow Massachusetts local time.</p>
    {error ? <>
      <p role="alert">Could not load community metrics.</p>
      <button type="button" className="secondary" onClick={() => { setError(false); reload(value => value + 1); }}>Retry</button>
    </> : !metrics ? <p role="status">Loading community metrics…</p>
      : <dl className="city-statistics-totals">{metrics.map(row => <div key={row.metric}>
        <dt>{labels[row.metric] ?? row.metric}</dt>
        <dd>{row.denominator === null ? row.value : row.denominator === 0 ? "Unavailable" : `${row.value} of ${row.denominator}`}</dd>
      </div>)}</dl>}
  </section>;
}
