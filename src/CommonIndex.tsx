import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "./lib";
import { ConditionRankings, TownCondition, TownConditionProgress } from "./ConditionRankings";

type RankedTown = { slug: string; town: string; contributions: number; contributors: number; rank: number };
type TownActivity = { slug: string; name: string; reports: number; verified_fixed: number };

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
  ["reports", "Reported activity"],
  ["condition", "Condition"],
  ["participation", "Participation"],
] as const;

export default function CommonIndex() {
  const [view, setView] = useState<(typeof indexViews)[number][0]>("reports");
  const [state, setState] = useState("MA");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("reports");
  const [shown, setShown] = useState(25);
  const [directory, setDirectory] = useState<{ state: string; towns: TownActivity[] | null }>();
  const participation = useParticipation(view === "participation");
  useEffect(() => {
    const request = new AbortController();
    void (async () => {
      const towns: TownActivity[] = [];
      const pageSize = 200;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await supabase.rpc("town_activity_rankings", { p_state: state })
          .order("slug").range(offset, offset + pageSize - 1).abortSignal(request.signal);
        if (request.signal.aborted) return;
        if (error) { setDirectory({ state, towns: null }); return; }
        towns.push(...data);
        if (data.length < pageSize) break;
      }
      setDirectory({ state, towns });
    })();
    return () => request.abort();
  }, [state]);
  const towns = directory?.state === state ? directory.towns : undefined;
  const ranked = towns?.map(town => {
    const published = town.reports;
    const fixed = town.verified_fixed;
    const open = published - fixed;
    const value = sort === "rate" ? (published >= 5 ? fixed / published : -1) : sort === "open" ? open : published;
    return { ...town, published, fixed, open, value, rank: 0 };
  }).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name) || a.slug.localeCompare(b.slug));
  ranked?.forEach((town, index) => {
    town.rank = index > 0 && ranked[index - 1].value === town.value ? ranked[index - 1].rank : index + 1;
  });
  const matches = ranked?.filter(town => town.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));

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
      <div className="actions">
        <label>State <select value={state} onChange={event => { setState(event.target.value); setShown(25); }}>
          <option value="MA">Massachusetts</option><option value="NJ">New Jersey</option><option value="NC">North Carolina</option>
        </select></label>
        <label>Find a town <input type="search" value={query} onChange={event => { setQuery(event.target.value); setShown(25); }} /></label>
        <label>Rank by <select value={sort} onChange={event => { setSort(event.target.value); setShown(25); }}>
          <option value="reports">Published reports</option><option value="open">Open cases</option><option value="rate">Verified-fix rate</option>
        </select></label>
      </div>
      {towns === null ? <p role="status">Town report statistics are unavailable.</p>
        : matches === undefined ? <p role="status">Loading town report statistics…</p>
        : matches.length === 0 ? <p role="status">No towns match your search.</p>
        : <>
          <p>All-time published activity. Low or zero reporting can reflect limited participation. Verified-fix rate ranks require at least five published cases.</p>
          <ul className="town-city-directory">
            {matches.slice(0, shown).map(town => <li key={town.slug}>
              <Link to={`/town-commons/${town.slug}`}>{town.value >= 0 && `#${town.rank} `}{town.name}</Link>
              <span>{town.published} published · {town.open} open · {town.fixed} verified fixed
                {town.published > 0 && ` (${(100 * town.fixed / town.published).toFixed(1)}% of ${town.published})`}</span>
            </li>)}
          </ul>
          {matches.length > shown && <button type="button" className="secondary" onClick={() => setShown(count => count + 25)}>Show more towns</button>}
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

export function TownIndexStatus({ slug, reportCount, fixed, lastReport }: { slug: string; reportCount: number | null; fixed: number; lastReport?: string }) {
  const { rows, error } = useParticipation(true);
  const town = rows?.find(row => row.slug === slug);
  return <section className="city-statistics" aria-labelledby="town-index-title">
    <h2 id="town-index-title">Common Index</h2>
    <dl className="city-statistics-totals">
      <div><dt>Published reports (all time)</dt><dd>{reportCount ?? "Unavailable"}</dd></div>
      <div><dt>Open cases</dt><dd>{reportCount === null ? "Unavailable" : reportCount - fixed}</dd></div>
      <div><dt>Verified fixed</dt><dd>{reportCount === null ? "Unavailable" : `${fixed} of ${reportCount}${reportCount ? ` (${(100 * fixed / reportCount).toFixed(1)}%)` : ""}`}</dd></div>
      <div><dt>Latest report</dt><dd>{reportCount === null ? "Unavailable" : lastReport ? new Date(lastReport).toLocaleDateString() : "No published reports"}</dd></div>
      <div><dt>Condition</dt><TownCondition slug={slug} /></div>
      <div><dt>Participation rank</dt><dd>{town ? `#${town.rank}` : error ? "Unavailable" : rows ? "Not ranked" : "Loading…"}</dd></div>
    </dl>
    <p>Condition scores require reviewed public-space observations and verified follow-up records.</p>
    <TownConditionProgress key={slug} slug={slug} />
    <p><Link to={`/leaderboard?town=${encodeURIComponent(slug)}`}>View individual points rankings for this town</Link></p>
    <Link to="/methodology">Read the methodology</Link>
  </section>;
}
