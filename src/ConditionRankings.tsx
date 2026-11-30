import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "./lib";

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

export function ConditionRankings() {
  const { data, error, retry } = useConditions();
  const [search, setSearch] = useState("");
  if (error) return <><p role="alert">Condition rankings could not be loaded.</p><button type="button" className="secondary" onClick={retry}>Retry</button></>;
  if (!data) return <p role="status">Loading condition rankings…</p>;
  if (data.length === 0) return <p role="status">Not enough verified observations to rank towns yet. Help build a clearer picture of your community.</p>;

  const ranked = data.filter(row => row.rank !== null).length;
  const updatedAt = data.reduce((latest, row) => row.published_at > latest ? row.published_at : latest, data[0].published_at);
  const filtered = data.filter(row => row.town.toLowerCase().includes(search.trim().toLowerCase()));
  return <>
    <p>{ranked} ranked towns · {data.length - ranked} unranked published snapshots</p>
    <p>90-day window ending before {data[0].window_end} · Method {data[0].method_version}</p>
    <p>Last updated <time dateTime={updatedAt}>{new Date(updatedAt).toLocaleDateString("en-US", { timeZone: "America/New_York" })}</time></p>
    <label>Filter published towns<input type="search" value={search} onChange={event => setSearch(event.currentTarget.value)} /></label>
    {filtered.length === 0 && <p role="status">No published towns match this search.</p>}
    <ul className="town-city-directory">{filtered.map(town => <li key={town.slug}>
      <Link to={`/town-commons/${town.slug}`}>{town.rank === null ? "" : `#${town.rank} `}{town.town}</Link>
      <span>{labels[town.status]} · {town.score === null ? "Score unavailable" : `${town.score.toFixed(1)} / 100`}</span>
      <Coverage town={town} />
      {town.change_from_previous !== null && <span>Change from comparable snapshot {town.change_from_previous.toFixed(1)}</span>}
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
