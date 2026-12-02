import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "./lib";
import { ConditionRankings, TownCondition } from "./ConditionRankings";
import type { MapCity } from "./map-data";

type RankedTown = { slug: string; town: string; contributions: number; contributors: number; rank: number };

function useParticipation(enabled: boolean) {
  const [rows, setRows] = useState<RankedTown[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void supabase.rpc("reviewed_report_participation").then(({ data, error }) => {
      if (!active) return;
      setError(Boolean(error));
      if (!error) setRows(data);
    });
    return () => { active = false; };
  }, [enabled]);
  return { rows, error };
}

const indexViews = [
  ["reports", "Reports"],
  ["condition", "Condition"],
  ["participation", "Participation"],
] as const;

export default function CommonIndex({ cities, reportsError }: { cities: MapCity[] | null; reportsError: boolean }) {
  const [view, setView] = useState<(typeof indexViews)[number][0]>("reports");
  const participation = useParticipation(view === "participation");

  return <section className="city-statistics" aria-labelledby="common-index-title">
    <div className="city-statistics-heading">
      <div>
        <h2 id="common-index-title">Common Index</h2>
        <p>Compare published reports, public-space conditions, and community participation.</p>
      </div>
      <div role="tablist" aria-label="Common Index views">
        {indexViews.map(([name, label], i) =>
          <button key={name} type="button" role="tab" id={`index-tab-${name}`}
            aria-selected={view===name} aria-controls="index-view-panel" tabIndex={view===name ? 0 : -1}
            onClick={() => setView(name)} onKeyDown={event => {
              if (!["ArrowLeft","ArrowRight","Home","End"].includes(event.key)) return;
              event.preventDefault();
              const direction = event.key === "ArrowLeft" ? -1 : 1;
              const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? indexViews.length - 1
                : (i + direction + indexViews.length) % indexViews.length;
              const [next] = indexViews[nextIndex];
              setView(next);
              document.getElementById(`index-tab-${next}`)?.focus();
            }}>{label}</button>)}
      </div>
    </div>
    <div id="index-view-panel" role="tabpanel" tabIndex={0} aria-labelledby={`index-tab-${view}`}>
    {view === "reports" && <>
      {reportsError ? <p role="status">Published report counts are unavailable.</p>
        : cities === null ? <p role="status">Loading published report counts…</p>
        : cities.length === 0 ? <p role="status">No published reports yet.</p>
        : <>
          <p>Total published reports by town.</p>
          <ul className="town-city-directory">
            {[...cities].sort((a, b) => b.reports - a.reports || a.name.localeCompare(b.name)).map(city => <li key={city.slug}>
              <Link to={`/town-commons/${city.slug}`}>{city.name}</Link>
              <span>{city.reports} published {city.reports === 1 ? "report" : "reports"}</span>
            </li>)}
          </ul>
        </>}
    </>}
    {view === "condition" && <ConditionRankings />}
    {view === "participation" && <div role="status">
      {participation.error
          ? <p>Participation rankings are unavailable. Try switching views to reload.</p>
          : participation.rows === null
            ? <p>Loading participation rankings…</p>
            : participation.rows.length === 0
              ? <p>Participation rankings are unavailable. A town needs at least 10 eligible contributors over the last 90 days.</p>
              : <p>Ranked by distinct accepted contributions over the last 90 days.</p>}
    </div>}
    {view === "participation" && participation.rows && participation.rows.length > 0 &&
      <ul className="town-city-directory">
        {participation.rows.map(town => <li key={town.slug}>
          <Link to={`/town-commons/${town.slug}`}>#{town.rank} {town.town}</Link>
          <span>{town.contributions} accepted contributions · {town.contributors} contributors</span>
        </li>)}
      </ul>}
    </div>
    <p><Link to="/leaderboard">View individual points rankings</Link>{" · "}<Link to="/challenges">Weekly challenge</Link></p>
    <Link to="/methodology">Read the methodology</Link>
  </section>;
}

export function TownIndexStatus({ slug, reportCount }: { slug: string; reportCount: number | null }) {
  const { rows, error } = useParticipation(true);
  const town = rows?.find(row => row.slug === slug);
  return <section className="city-statistics" aria-labelledby="town-index-title">
    <h2 id="town-index-title">Common Index</h2>
    <dl className="city-statistics-totals">
      <div><dt>Published reports</dt><dd>{reportCount ?? "Unavailable"}</dd></div>
      <div><dt>Condition</dt><TownCondition slug={slug} /></div>
      <div><dt>Participation rank</dt><dd>{town ? `#${town.rank}` : error ? "Unavailable" : rows ? "Not ranked" : "Loading…"}</dd></div>
    </dl>
    <p>Condition scores require reviewed public-space observations and verified follow-up records.</p>
    <p><Link to={`/leaderboard?town=${encodeURIComponent(slug)}`}>View individual points rankings for this town</Link></p>
    <Link to="/methodology">Read the methodology</Link>
  </section>;
}
