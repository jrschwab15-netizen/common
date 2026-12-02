import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { placeState, supabase } from "./lib";

type Condition = {
  slug: string; town: string;
  status: "INSUFFICIENT_DATA" | "PARTIAL_DATA" | "PROVISIONAL" | "RANKED";
  score: number | null; rank: number | null; window_end: string; method_version: string;
  frame_version: string; effective_observations: number; covered_units: number; eligible_units: number;
  change_from_previous: number | null; published_at: string; components: Record<string, number | null> | null;
};

const labels: Record<Condition["status"], string> = {
  INSUFFICIENT_DATA: "Insufficient data", PARTIAL_DATA: "Partial data", PROVISIONAL: "Provisional", RANKED: "Ranked",
};
const components = [
  ["condition", "Observed condition"], ["resolution", "Verified resolution"], ["severity", "Severity and age"],
  ["recurrence", "Recurrence prevention"], ["accessibility", "Observed accessibility"],
] as const;

function useConditions() {
  const [data, setData] = useState<Condition[] | null>(null);
  const [error, setError] = useState(false);
  const [version, reload] = useState(0);
  useEffect(() => {
    let active = true;
    void supabase.rpc("public_index_condition_rankings").then(({ data, error }) => {
      if (!active) return;
      if (error) setError(true);
      else setData(data);
    });
    return () => { active = false; };
  }, [version]);

  return { data, error, retry: () => { setError(false); reload(value => value + 1); } };
}

function Coverage({ town }: { town: Condition }) {
  return <span>{town.effective_observations} effective observations
    {" · "}{town.eligible_units ? `${town.covered_units} of ${town.eligible_units} units covered` : "Coverage unavailable"}</span>;
}

export function ConditionRankings({ state }: { state: string }) {
  const [version, setVersion] = useState("v1");
  return <>
    <label>Condition ranking version<select value={version} onChange={event => setVersion(event.target.value)}>
      <option value="v1">Common Index v1</option><option value="v2">Common Index v2</option>
    </select></label>
    {version === "v2" ? <ConditionV2 key={state} state={state} /> : <ConditionV1 state={state} />}
  </>;
}

function ConditionV1({ state }: { state: string }) {
  const { data, error, retry } = useConditions();
  const [search, setSearch] = useState("");
  if (error) return <><p role="alert">Condition rankings could not be loaded.</p><button type="button" className="secondary" onClick={retry}>Retry</button></>;
  if (!data) return <p role="status">Loading condition rankings…</p>;
  const towns = data.filter(row => placeState(row.slug) === state);
  if (towns.length === 0) return <p role="status">Not enough verified observations to rank towns yet. Help build a clearer picture of your community.</p>;

  const ranks = new Map<number, number>();
  const ranked = towns.filter(row => row.rank !== null);
  ranked.forEach((town, index) => { if (town.rank !== null && !ranks.has(town.rank)) ranks.set(town.rank, index + 1); });
  const updatedAt = towns.reduce((latest, row) => row.published_at > latest ? row.published_at : latest, towns[0].published_at);
  const filtered = towns.filter(row => row.town.toLowerCase().includes(search.trim().toLowerCase()));
  return <>
    <p>{ranked.length} ranked towns · {towns.length - ranked.length} unranked published snapshots</p>
    <p>90-day window through {towns[0].window_end} · Method {towns[0].method_version}</p>
    <p>Last updated <time dateTime={updatedAt}>{new Date(updatedAt).toLocaleDateString("en-US", { timeZone: "America/New_York" })}</time></p>
    <label>Filter published towns<input type="search" value={search} onChange={event => setSearch(event.currentTarget.value)} /></label>
    {filtered.length === 0 && <p role="status">No published towns match this search.</p>}
    <ul className="town-city-directory">{filtered.map(town => <li key={town.slug}>
      <Link to={`/town-commons/${town.slug}`}>{town.rank === null ? "" : `#${ranks.get(town.rank)} `}{town.town}</Link>
      <span>{labels[town.status]} · {town.score === null ? "Score unavailable" : `${town.score.toFixed(1)} / 100`}</span>
      <Coverage town={town} />
      {town.change_from_previous !== null && <span>Change from comparable snapshot {town.change_from_previous.toFixed(1)}</span>}
    </li>)}</ul>
  </>;
}

type V2 = { slug: string; town: string; score: number; place: number; window_end: string; method_version: string;
  direct_score: number; population_score: number; spending_score: number; open_burden: number;
  population_peers: number; spending_peers: number; spending_year: number; observed_units: number; eligible_units: number };

function ConditionV2({ state }: { state: string }) {
  const [rows, setRows] = useState<V2[] | null | undefined>();
  useEffect(() => {
    const request = new AbortController();
    void supabase.rpc("public_index_v2_rankings", { p_state: state }).abortSignal(request.signal).then(({ data, error }) => {
      if (!request.signal.aborted) setRows(error ? null : data as V2[]);
    });
    return () => request.abort();
  }, [state]);
  if (rows === undefined) return <p role="status">Loading Common Index v2…</p>;
  if (rows === null) return <p role="status">Common Index v2 is unavailable.</p>;
  if (!rows.length) return <p role="status">No towns meet the v2 evidence and comparable peer requirements. Eligible v1 scores appear in Common Index v1.</p>;
  return <>
    <p>Common Index v2 · Window through {rows[0].window_end} · Evidence method {rows[0].method_version}</p>
    <p>Open cases per 1,000 residents count verified issues in observed units. The denominator reflects residents. Visitors and daytime demand are outside this measure.</p>
    <ul className="town-city-directory">{rows.map(row => <li key={row.slug}>
      <Link to={`/town-commons/${row.slug}`}>#{row.place} {row.town}</Link>
      <strong>{row.score.toFixed(1)} / 100</strong>
      <span>Direct outcomes {row.direct_score.toFixed(1)} · Population component {row.population_score.toFixed(1)} · Spending component {row.spending_score.toFixed(1)}</span>
      <span>{row.open_burden.toFixed(2)} verified open cases per 1,000 residents · {row.observed_units} of {row.eligible_units} sample units observed</span>
      <span>{row.population_peers} population peers · {row.spending_peers} spending peers · FY{row.spending_year} actuals</span>
    </li>)}</ul>
  </>;
}

export function TownCondition({ slug }: { slug: string }) {
  const { data, error } = useConditions();
  const town = data?.find(row => row.slug === slug);
  if (error) return <dd>Unavailable</dd>;
  if (!data) return <dd>Loading…</dd>;
  if (!town) return <dd>Insufficient data</dd>;
  return <dd>
    {labels[town.status]}{town.score === null ? "" : ` · ${town.score.toFixed(1)} / 100`}
    <div><Coverage town={town} /></div>
    {town.components && <ul>{components.map(([key, label]) => {
      const score = town.components?.[key];
      return <li key={key}>
        <span>{label} {score == null ? "—" : score.toFixed(1)}</span>
        {score != null && <meter min={0} max={100} value={score} aria-label={label} />}
      </li>;
    })}</ul>}
    {town.components?.mature_receipts != null && <p>{town.components.mature_receipts} eligible mature authority receipts.</p>}
    {town.components?.mature_followups != null && town.components.adequate_followups != null &&
      <p>{town.components.adequate_followups} of {town.components.mature_followups} mature fixes had adequate follow-up.</p>}
  </dd>;
}

type ConditionProgress = {
  calculated_at: string; frame_approved: boolean; method_approved: boolean;
  effective_observations: number; contributors_ready: boolean; areas: number; covered: number; eligible: number;
  concentration_ready: boolean | null; mature_resolution_ready: boolean | null; recurrence_ready: boolean | null;
  early_units: number; early_score: number | null;
};

export function TownConditionProgress({ slug }: { slug: string }) {
  const [progress, setProgress] = useState<ConditionProgress | null | undefined>();
  useEffect(() => {
    const request = new AbortController();
    void supabase.rpc("town_condition_progress", { p_town: slug }).abortSignal(request.signal).maybeSingle()
      .then(({ data, error }) => {
        if (!request.signal.aborted) setProgress(error ? null : data as ConditionProgress | null);
      });
    return () => request.abort();
  }, [slug]);
  if (progress === undefined) return <p role="status">Loading scoring progress…</p>;
  if (progress === null) return <p role="status">Scoring progress is unavailable.</p>;
  const check = (ready: boolean | null) => ready === null ? "Unavailable" : ready ? "Met" : "Pending";
  return <details>
    <summary>Progress toward an official condition rank</summary>
    <p>{progress.early_score === null ? "No eligible rated site visits in the last 90 days." :
      `Early condition indicator ${progress.early_score.toFixed(1)}/100 from ${progress.early_units} site-day observations. Early evidence — not an official rank.`}</p>
    <ul>
      <li>{progress.effective_observations} of 100 effective observations. Preliminary scoring requires at least 30.</li>
      <li>Contributor threshold of 10 {check(progress.contributors_ready).toLowerCase()}.</li>
      <li>{progress.areas} of 3 required geographic areas observed.</li>
      <li>{progress.covered} of {progress.eligible} approved inventory units covered. At least 30% required.</li>
      <li>Contributor concentration limit of 20% · {check(progress.concentration_ready)}</li>
      <li>Mature resolution evidence (at least 20 cases) · {check(progress.mature_resolution_ready)}</li>
      <li>Recurrence evidence (at least 70% follow-up coverage and minimum cases) · {check(progress.recurrence_ready)}</li>
      <li>Approved sampling frame · {check(progress.frame_approved)}</li>
      <li>Approved ranking method · {check(progress.method_approved)}</li>
    </ul>
    <p>Other component and comparability requirements also apply. Calculated <time dateTime={progress.calculated_at}>{new Date(progress.calculated_at).toLocaleString()}</time>.</p>
  </details>;
}
