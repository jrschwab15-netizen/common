import {msg} from "./i18n";
import {useUsageEvent} from "./usage-event";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "./lib";

const squareMile = 2589988.110336;
const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

type IndexRow = {
  slug: string; name: string; score: number | null; grade: string | null; rank: number | null;
  reports: number; fixed: number; all_time_reports: number; all_time_fixed: number;
  as_of: string; confidence: string; population: number | null; density: number | null;
  spending_per_resident: number | null; statewide_median: number | null; incomplete_dates: number;
  resolution: number; backlog: number; burden: number; resources: number;
};

export function useIndex(slug?: string) {
  const [state, setState] = useState<{ rows?: IndexRow[]; error?: boolean }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    const query = supabase.from("latest_report_index").select("*");
    if (slug) query.eq("slug", slug);
    void query.order("rank", { nullsFirst: false }).order("name").abortSignal(request.signal)
      .then(({data,error}) => {
        if (!request.signal.aborted) setState(previous => error ? {...previous,error:true} : {rows:data});
      });
    return () => request.abort();
  }, [slug,attempt]);
  return {...state,retry: () => setAttempt(count => count + 1)};
}

export function Grade({ row }: { row: IndexRow }) {
  return row.score === null ? <>Not yet rated · {row.all_time_reports ? "no published reports in the Index window" : "no published reports"}</>
    : <><strong>{row.grade} · {row.score.toFixed(1)}/100</strong> <small>{row.confidence}</small></>;
}

function IndexError({ retry }: { retry: () => void }) {
  return <p role="status">The latest Index could not be loaded. <button type="button" onClick={retry}>Retry</button></p>;
}

export default function Streets() {
  useUsageEvent("index_view");
  const {rows,error,retry} = useIndex();
  const [query,setQuery] = useState("");
  const [population,setPopulation] = useState("");
  const [density,setDensity] = useState("");
  const [shown,setShown] = useState(25);
  const matches = rows?.filter(row =>
    row.name.toLowerCase().includes(query.trim().toLowerCase()) &&
    (!population || (row.population != null && (row.population >= 50000) === (population === "large"))) &&
    (!density || (row.density != null && (row.density >= 500) === (density === "dense"))),
  );
  return <section className="city-statistics" aria-labelledby="streets-title">
    <h2 id="streets-title">Streets</h2>
    <p>Observed-report ranking for Massachusetts. Coverage depends on where people report issues.</p>
    <div className="actions">
      <label>Find a town <input type="search" value={query} onChange={event => {setQuery(event.target.value); setShown(25);}} /></label>
      <label>Population <select value={population} onChange={event => setPopulation(event.target.value)}>
        <option value="">All</option><option value="small">Under 50,000</option><option value="large">50,000 or more</option>
      </select></label>
      <label>Density <select value={density} onChange={event => setDensity(event.target.value)}>
        <option value="">All</option><option value="low">Under 500 residents/km²</option><option value="dense">500 or more residents/km²</option>
      </select></label>
    </div>
    {error && <IndexError retry={retry} />}
    {!rows && !error && <p role="status">Loading Streets…</p>}
    {matches?.length === 0 && <p>No towns match your search.</p>}
    <ul className="town-city-directory">{matches?.slice(0,shown).map(row => <li key={row.slug}>
      <Link to={'/town-commons/' + row.slug}>{row.rank ? '#' + row.rank + ' ' : ''}{row.name}</Link>
      <span><Grade row={row} /></span>
      <span>{row.reports} reports in the Index cohort · Updated {new Date(row.as_of).toLocaleDateString()}</span>
    </li>)}</ul>
    {matches && matches.length > shown && <button type="button" onClick={() => setShown(shown + 25)}>Show more towns</button>}
    <Link to="/methodology">Read the methodology</Link>
  </section>;
}

export function TownIndexStatus({ slug, compact = false }: { slug: string; compact?: boolean }) {
  const {rows,error,retry} = useIndex(slug);
  const row = rows?.find(item => item.slug === slug);
  return <section className={compact ? "city-snapshot-index" : "city-statistics"} aria-label="Streets">
    {!compact && <h2>Streets</h2>}
    {error && <IndexError retry={retry} />}
    {row ? <>
      <p><Grade row={row} /></p>
      <p><small><time dateTime={row.as_of} title={new Date(row.as_of).toLocaleString()}>{msg("Updated")} {new Date(row.as_of).toDateString()===new Date().toDateString()?msg("today"):new Date(row.as_of).toLocaleDateString()}</time>{Date.now() - Date.parse(row.as_of) > 36 * 3600 * 1000 && " · Update overdue"}</small></p>
      {!compact && <>
        <p>{row.all_time_reports} published · {row.all_time_reports - row.all_time_fixed} open · {row.all_time_reports
          ? (100 * row.all_time_fixed / row.all_time_reports).toFixed(1) + "% fixed" : "— fixed"} (all time)</p>
        {row.score !== null && <>
          <p>{row.reports} issues · {row.fixed} fixed · {row.reports - row.fixed} open in the 365-day-plus-backlog cohort.</p>
          <dl className="city-statistics-totals">
            {([["Issues fixed",row.resolution],["Open issue age",row.backlog],["Reported issue burden",row.burden],["Spending context",row.resources]] as const)
              .map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value.toFixed(1)}/100</dd></div>)}
          </dl>
          {(!row.population || !row.density || row.spending_per_resident === null || !row.statewide_median || row.incomplete_dates > 0) &&
            <p>Limited inputs: {[
              !row.population && "population unavailable", !row.density && "density unavailable",
              (row.spending_per_resident === null || !row.statewide_median) && "comparable spending unavailable",
              row.incomplete_dates > 0 && "some dates incomplete",
            ].filter(Boolean).join(", ")}.</p>}
        </>}
        <Link to="/methodology">Read the methodology</Link>
      </>}
    </> : !error && <p role="status">{rows ? "Streets data is unavailable." : "Loading Streets…"}</p>}
  </section>;
}

type Demography = {
  vintage: number; population: number; land_square_meters: number;
  population_data: { url: string } | null; area_data: { url: string } | null;
};
type Finance = { fiscal_year: number; status: "actual" | "adopted" | "recommended"; scope: string; spending_dollars: number; total_operating_dollars: number | null; program_amounts: Record<string, number> | null; source: { url: string; metadata: { retrieved?: string } | null } | null };
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const scheduleAScope = "MA DLS Schedule A · General Fund Public Works";

export function TownDemographics({ id, reportCount }: { id: string; reportCount: number | null }) {
  const [data, setData] = useState<Demography | null | undefined>();
  const [measure,setMeasure] = useState<"actual" | "adopted">("actual");
  const [allYears,setAllYears] = useState(false);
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
    void supabase.from("municipal_public_works_finance").select("fiscal_year,status,scope,spending_dollars,total_operating_dollars,program_amounts,source:data_sources(url,metadata)")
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
    <h2 id="town-finance-title">Public works spending over time</h2>
    <label>Measure <select value={measure} onChange={event=>setMeasure(event.target.value as typeof measure)}>
      <option value="actual">Actual expenditure</option><option value="adopted">Adopted budget</option>
    </select></label>
    <label><input type="checkbox" checked={allYears} onChange={event=>setAllYears(event.target.checked)} /> Show all fiscal years</label>
    {finance === undefined ? <p role="status">Loading public works spending…</p>
      : finance === null ? <p role="status">Public works spending could not be loaded.</p>
      : !finance.some(row=>row.status===measure) ? <p>No verified {measure === "actual" ? "actual expenditures" : "adopted budgets"} are available.</p>
      : <>
        <p>Nominal USD. Each accounting scope is shown separately. Missing years have no reported amount.</p>
        {measure === "actual" && actual && <p>Latest reported actual in {actual.scope} · FY{actual.fiscal_year} · {dollars.format(actual.spending_dollars)}
          {prior && prior.spending_dollars>0 && <> · {decimal.format(100*(actual.spending_dollars/prior.spending_dollars-1))}% from FY{prior.fiscal_year}</>}</p>}
        {[...new Set(finance.filter(row=>row.status===measure).map(row=>row.scope))].map(scope=>{
          const rows=finance.filter(row=>row.status===measure&&row.scope===scope);
          const latest=rows[0].fiscal_year;
          const earliest=rows[rows.length-1].fiscal_year;
          const start=allYears?earliest:Math.max(earliest,latest-9);
          const years=Array.from({length:latest-start+1},(_,i)=>{
            const year=start+i;
            return {year,row:rows.find(row=>row.fiscal_year===year)};
          });
          const max=Math.max(1,...rows.map(row=>row.spending_dollars));
          return <section key={scope}>
            <h3>{scope}</h3>
            <div className="spending-chart" aria-hidden="true">{years.map(({year,row})=>
              <div key={year}><span>{year}</span>{row&&<meter min={0} max={max} value={row.spending_dollars}/>}</div>)}</div>
            <div className="spending-table"><table>
              <caption>{measure==="actual"?"Actual expenditure":"Adopted budget"} in nominal USD</caption>
              <thead><tr><th scope="col">Fiscal year</th><th scope="col">Amount</th><th scope="col">Per resident</th><th scope="col">Source</th></tr></thead>
              <tbody>{years.map(({year,row})=><tr key={year}><th scope="row">{year}</th>
                <td>{row ? dollars.format(row.spending_dollars) : "—"}</td>
                <td>{row&&data?.vintage===year&&data.population>0 ? dollars.format(row.spending_dollars/data.population) : "—"}</td>
                <td>{row?.source ? <><a href={row.source.url}>Source</a>{row.source.metadata?.retrieved && <> · retrieved {row.source.metadata.retrieved}</>}</> : "—"}</td>
              </tr>)}</tbody>
            </table></div>
          </section>;
        })}
      </>}
  </section></>;
}
