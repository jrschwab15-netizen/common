import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "./lib";
import { ConditionRankings, TownCondition } from "./ConditionRankings";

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

export default function CommonIndex() {
  const [view, setView] = useState<"condition" | "participation">("condition");
  const participation = useParticipation(view === "participation");

  return <section className="city-statistics" aria-labelledby="common-index-title">
    <div className="city-statistics-heading">
      <div>
        <h2 id="common-index-title">Common Index</h2>
        <p>Compare public-space conditions and community participation across participating communities.</p>
      </div>
      <div role="tablist" aria-label="Common Index views">
        {(["condition","participation"] as const).map((name, i) =>
          <button key={name} type="button" role="tab" id={`index-tab-${name}`}
            aria-selected={view===name} aria-controls="index-view-panel" tabIndex={view===name ? 0 : -1}
            onClick={() => setView(name)} onKeyDown={event => {
              if (!["ArrowLeft","ArrowRight","Home","End"].includes(event.key)) return;
              event.preventDefault();
              const next = event.key==="Home" ? "condition" : event.key==="End" ? "participation" : i===0 ? "participation" : "condition";
              setView(next);
              document.getElementById(`index-tab-${next}`)?.focus();
            }}>{name==="condition" ? "Condition" : "Participation"}</button>)}
      </div>
    </div>
    <div id="index-view-panel" role="tabpanel" tabIndex={0} aria-labelledby={`index-tab-${view}`}>
    {view === "condition" ? <ConditionRankings /> : <div role="status">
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

export function TownIndexStatus({ slug }: { slug: string }) {
  const { rows, error } = useParticipation(true);
  const town = rows?.find(row => row.slug === slug);
  return <section className="city-statistics" aria-labelledby="town-index-title">
    <h2 id="town-index-title">Common Index</h2>
    <dl className="city-statistics-totals">
      <div><dt>Condition</dt><TownCondition slug={slug} /></div>
      <div><dt>Participation rank</dt><dd>{town ? `#${town.rank}` : rows || error ? "Unavailable" : "Loading…"}</dd></div>
    </dl>
    <p>Condition scores require reviewed public-space observations and verified follow-up records.</p>
    <p><Link to={`/leaderboard?town=${encodeURIComponent(slug)}`}>View individual points rankings for this town</Link></p>
    <Link to="/methodology">Read the methodology</Link>
  </section>;
}
