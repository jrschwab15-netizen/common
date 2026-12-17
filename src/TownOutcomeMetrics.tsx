import {msg} from "./i18n";
import { useEffect, useState } from "react";
import { supabase } from "./lib";

type Metrics = {
  window_start: string; window_end: string;
  accepted_reports: number; verified_open: number; verified_fixes: number;
  ack_count: number | null; median_ack_hours: number | null;
  fix_count: number | null; median_fix_hours: number | null; p90_fix_hours: number | null;
  backlog_count: number | null; median_backlog_age_hours: number | null;
  contributor_count: number | null; contributors_suppressed: boolean;
};

function duration(hours: number | null, count: number | null) {
  if (count === null) return "Fewer than five eligible cases";
  if (hours === null) return "— (no eligible cases)";
  return `${hours.toFixed(1)} hours · ${count} cases`;
}

export default function TownOutcomeMetrics({ town }: { town: string }) {
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void supabase.rpc("municipal_verified_outcomes", { p_town: town }).maybeSingle().then(({ data, error }) => {
      if (!active) return;
      if (error || !data) setError(true);
      else setMetrics(data as Metrics);
    });
    return () => { active = false; };
  }, [town]);

  return <section className="city-statistics">
    <h2>Verified report outcomes</h2>
    {error ? <p role="alert">Verified outcomes could not be loaded.</p> : !metrics ? <p role="status">Loading verified outcomes…</p> : <>
      <p>90-day window from {metrics.window_start} through the day before {metrics.window_end}, Massachusetts local time. Sources are moderated Common reports and verified authority records.</p>
      <dl className="city-statistics-totals">
        <div><dt>Accepted reports</dt><dd>{metrics.accepted_reports}</dd></div>
        <div><dt>Verified open cases (current)</dt><dd>{metrics.verified_open}</dd></div>
        <div><dt>Independently verified fixes</dt><dd>{metrics.verified_fixes}</dd></div>
        <div><dt>Eligible contributors</dt><dd>{metrics.contributors_suppressed ? "<5" : metrics.contributor_count ?? "—"}</dd></div>
        <div><dt>{msg("Typical time until the town responds")}</dt><dd>{duration(metrics.median_ack_hours, metrics.ack_count)}</dd></div>
        <div><dt>Median resolution</dt><dd>{duration(metrics.median_fix_hours, metrics.fix_count)}</dd></div>
        <div><dt>90th percentile resolution</dt><dd>{duration(metrics.p90_fix_hours, metrics.fix_count)}</dd></div>
        <div><dt>Median unresolved age after delivery</dt><dd>{duration(metrics.median_backlog_age_hours, metrics.backlog_count)}</dd></div>
      </dl>
      <p>Duration measures start at verified authority receipt. Resolution times cover completed cases. Unresolved cases are shown separately.</p>
    </>}
  </section>;
}
