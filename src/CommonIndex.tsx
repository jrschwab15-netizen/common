import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { placeState, supabase } from "./lib";
import { ConditionRankings, TownCondition, TownConditionProgress } from "./ConditionRankings";

type RankedTown = { slug: string; town: string; contributions: number; contributors: number; rank: number };
type TownActivity = { slug: string; name: string; reports: number; verified_fixed: number; population: number | null; land_square_meters: number | null };
const squareMile = 2589988.110336;
const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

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
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("reports");
  const [shown, setShown] = useState(25);
  const [towns, setTowns] = useState<TownActivity[] | null>();
  const participation = useParticipation(view === "participation");
  const regionalParticipation = participation.rows?.filter(town => placeState(town.slug) === "MA");
  const participationRanks = new Map<number, number>();
  regionalParticipation?.forEach((town, index) => {
    if (!participationRanks.has(town.rank)) participationRanks.set(town.rank, index + 1);
  });
  useEffect(() => {
    const request = new AbortController();
    void (async () => {
      const towns: TownActivity[] = [];
      const pageSize = 200;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await supabase.rpc("town_activity_rankings", { p_state: "MA" })
          .order("slug").range(offset, offset + pageSize - 1).abortSignal(request.signal);
        if (request.signal.aborted) return;
        if (error) { setTowns(null); return; }
        towns.push(...data);
        if (data.length < pageSize) break;
      }
      setTowns(towns);
    })();
    return () => request.abort();
  }, []);
  const ranked = towns?.map(town => {
    const published = town.reports;
    const fixed = town.verified_fixed;
    const open = published - fixed;
    const perThousand = town.population ? 1000 * published / town.population : null;
    const value = sort === "rate" ? (published >= 5 ? fixed / published : -1)
      : sort === "per-capita" ? perThousand ?? -1 : sort === "open" ? open : published;
    return { ...town, published, fixed, open, value, perThousand, rank: 0 };
  }).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name) || a.slug.localeCompare(b.slug));
  ranked?.forEach((town, index) => {
    town.rank = index > 0 && ranked[index - 1].value === town.value ? ranked[index - 1].rank : index + 1;
  });
  const matches = ranked?.filter(town => town.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));

  return <section className="city-statistics" aria-labelledby="common-index-title">
    <div className="city-statistics-heading">
      <div>
        <h2 id="common-index-title">Common Index</h2>
        <p>Compare published reports, public-space conditions, and participation in Massachusetts.</p>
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
        <label>Find a town <input type="search" value={query} onChange={event => { setQuery(event.target.value); setShown(25); }} /></label>
        <label>Rank by <select value={sort} onChange={event => { setSort(event.target.value); setShown(25); }}>
          <option value="reports">Published reports</option><option value="open">Open cases</option><option value="rate">Verified-fix rate</option>
          <option value="per-capita">Reports per 1,000 residents</option>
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
              {town.population != null && <span>{town.population.toLocaleString()} residents{town.land_square_meters ? ` · ${decimal.format(town.population * squareMile / town.land_square_meters)} residents/mi²` : ""}
                {town.perThousand !== null && ` · ${decimal.format(town.perThousand)} reports per 1,000 residents`}</span>}
            </li>)}
          </ul>
          {matches.length > shown && <button type="button" className="secondary" onClick={() => setShown(count => count + 25)}>Show more towns</button>}
        </>}
    </>}
    {view === "condition" && <ConditionRankings state="MA" />}
    {view === "participation" && <div role="status">
      {participation.error
          ? <p>Participation rankings are unavailable. Try switching views to reload.</p>
          : !regionalParticipation
            ? <p>Loading participation rankings…</p>
            : regionalParticipation.length === 0
              ? <p>Participation rankings are unavailable. A town needs at least 10 eligible contributors over the last 90 days.</p>
              : <p>Ranked by distinct accepted contributions over the last 90 days.</p>}
    </div>}
    {view === "participation" && regionalParticipation && regionalParticipation.length > 0 &&
      <ul className="town-city-directory">
        {regionalParticipation.map(town => <li key={town.slug}>
          <Link to={`/town-commons/${town.slug}`}>#{participationRanks.get(town.rank)} {town.town}</Link>
          <span>{town.contributions} accepted contributions · {town.contributors} contributors</span>
        </li>)}
      </ul>}
    </div>
    <p><Link to="/leaderboard">View individual points rankings</Link>{" · "}<Link to="/challenges">Weekly challenge</Link></p>
    <Link to="/methodology">Read the methodology</Link>
  </section>;
}

type Demography = {
  vintage: number; population: number; land_square_meters: number;
  population_data: { url: string } | null; area_data: { url: string } | null;
};
type Finance = { fiscal_year: number; status: "actual" | "adopted" | "recommended"; scope: string; spending_dollars: number; total_operating_dollars: number | null; program_amounts: Record<string, number> | null; source: { url: string } | null };
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const scheduleAScope = "MA DLS Schedule A · General Fund Public Works";

export function TownDemographics({ id, reportCount }: { id: string; reportCount: number | null }) {
  const [data, setData] = useState<Demography | null | undefined>();
  const [finance, setFinance] = useState<Finance[] | null | undefined>();
  useEffect(() => {
    const request = new AbortController();
    void supabase.from("municipal_demographics").select(`vintage,population,land_square_meters,
      population_data:data_sources!municipal_demographics_population_source_fkey(url),
      area_data:data_sources!municipal_demographics_area_source_fkey(url)`)
      .eq("municipality_id", id).order("vintage", { ascending: false }).limit(1).abortSignal(request.signal).maybeSingle()
      .then(({ data, error }) => {
        if (!request.signal.aborted) setData(error ? null : data as unknown as Demography | null);
      });
    void supabase.from("municipal_public_works_finance").select("fiscal_year,status,scope,spending_dollars,total_operating_dollars,program_amounts,source:data_sources(url)")
      .eq("municipality_id", id).order("fiscal_year", { ascending: false }).abortSignal(request.signal)
      .then(({ data, error }) => {
        if (!request.signal.aborted) setFinance(error ? null : data as unknown as Finance[]);
      });
    return () => request.abort();
  }, [id]);

  const miles = data ? data.land_square_meters / squareMile : null;
  const scheduleA = finance?.filter(row => row.scope === scheduleAScope);
  const localFinance = finance?.filter(row => row.scope !== scheduleAScope);
  const actual = scheduleA?.[0] ?? localFinance?.find(row => row.status === "actual");
  const prior = actual && finance?.find(row => row.status === "actual" && row.fiscal_year === actual.fiscal_year - 1 && row.scope === actual.scope);
  return <><section className="city-statistics" aria-labelledby="town-population-title">
    <h2 id="town-population-title">Population and land area</h2>
    {data === undefined ? <p role="status">Loading Census statistics…</p> : !data || !miles ? <p>Verified Census statistics are unavailable.</p> : <>
      <dl className="city-statistics-totals">
        <div><dt>Population estimate</dt><dd>{data.population.toLocaleString()} {data.population_data && <a href={data.population_data.url}>{data.vintage} ACS</a>}</dd></div>
        <div><dt>Land area</dt><dd>{decimal.format(miles)} mi² {data.area_data && <a href={data.area_data.url}>{data.vintage} Census Gazetteer</a>}</dd></div>
        <div><dt>Population density</dt><dd>{decimal.format(data.population / miles)} residents/mi²</dd></div>
        <div><dt>Reports per 1,000 residents</dt><dd>{reportCount === null || !data.population ? "Unavailable" : decimal.format(1000 * reportCount / data.population)}</dd></div>
        <div><dt>Reports per square mile</dt><dd>{reportCount === null ? "Unavailable" : decimal.format(reportCount / miles)}</dd></div>
      </dl>
      <p>Report rates use all-time published Common reports and {data.vintage - 4}–{data.vintage} resident estimates.</p>
    </>}
  </section>
  <section className="city-statistics" aria-labelledby="town-finance-title">
    <h2 id="town-finance-title">Public works finances</h2>
    {finance === undefined ? <p role="status">Loading public works finances…</p> : <>
      {!finance?.some(row => row.status === "adopted") && <p>Verified adopted operating budget unavailable.</p>}
      {!actual && <p>Verified actual expenditures unavailable.</p>}
      {scheduleA && scheduleA.length > 0 && <>
        <h3>Massachusetts Schedule A spending history</h3>
        <p>Reported General Fund actuals. Public Works can include water and sewer, and its scope varies by municipality. Years without a reported total are omitted.</p>
        <ul className="town-city-directory">{scheduleA.map(row => <li key={row.fiscal_year}>
          <strong>FY{row.fiscal_year} actual · {dollars.format(row.spending_dollars)}</strong>
          {row.total_operating_dollars && <span>{decimal.format(100 * row.spending_dollars / row.total_operating_dollars)}% of {dollars.format(row.total_operating_dollars)} in reported General Fund expenditures</span>}
          {row.source && <a href={row.source.url}>MA DLS Schedule A source</a>}
        </li>)}</ul>
      </>}
      {localFinance && localFinance.length > 0 && <ul className="town-city-directory">{localFinance.map(row => <li key={`${row.fiscal_year}-${row.status}-${row.scope}`}>
        <strong>FY{row.fiscal_year} {row.status} · {dollars.format(row.spending_dollars)}</strong>
        <span>{row.scope}{row.source && <> · <a href={row.source.url}>Municipal source</a></>}</span>
        {row.total_operating_dollars && <span>{decimal.format(100 * row.spending_dollars / row.total_operating_dollars)}% of the {dollars.format(row.total_operating_dollars)} operating appropriation in the same source</span>}
        {row.program_amounts && <details><summary>Selected public works programs</summary>
          <dl>{Object.entries(row.program_amounts).map(([program, amount]) => <div key={program}><dt>{program}</dt><dd>{dollars.format(amount)}</dd></div>)}</dl>
        </details>}
      </li>)}</ul>}
      {actual && data && data.population > 0 && <p>FY{actual.fiscal_year} {actual.scope === scheduleAScope ? "Schedule A " : ""}actual per {data.vintage} estimated resident · {dollars.format(actual.spending_dollars / data.population)}</p>}
      {actual && prior && prior.spending_dollars > 0 && <p>FY{actual.fiscal_year} {actual.scope === scheduleAScope ? "Schedule A " : ""}actual change from FY{prior.fiscal_year} · {decimal.format(100 * (actual.spending_dollars / prior.spending_dollars - 1))}%</p>}
    </>}
  </section></>;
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
