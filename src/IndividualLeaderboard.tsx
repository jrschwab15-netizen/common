import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "./lib";

type Row = { pseudonym: string; points: number; rank: number; cohort_size: number };

export default function IndividualLeaderboard() {
  const [params] = useSearchParams();
  const town = params.get("town");
  const [period, setPeriod] = useState<"month" | "lifetime">("month");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState(false);
  const [version, reload] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.resolve(supabase.rpc("individual_report_leaderboard", { p_period: period, p_town_slug: town })).then(({ data, error }) => {
      if (!active) return;
      if (error) setError(true);
      else setRows(data);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [period, town, version]);

  return <section className="page narrow">
    <h1>Individual Common Points rankings</h1>
    <p>Members who opt in appear under pseudonyms. Town rankings use eligible report and assessment points. Statewide rankings also include challenge and referral rewards.</p>
    <p>{town ? <Link to={`/town-commons/${encodeURIComponent(town)}`}>Back to town profile</Link> : <Link to="/town-commons">Back to the town directory</Link>}</p>
    <label>Ranking period<select value={period} onChange={event => {
      setRows(null);
      setError(false);
      setPeriod(event.currentTarget.value === "lifetime" ? "lifetime" : "month");
    }}><option value="month">This month</option><option value="lifetime">Lifetime</option></select></label>
    {error ? <><p role="alert">Could not load rankings.</p><button type="button" className="secondary" onClick={() => { setError(false); reload(value => value + 1); }}>Retry</button></>
      : !rows ? <p role="status">Loading rankings…</p>
      : rows.length === 0 ? <p role="status">This ranking needs at least 10 eligible members who have opted in.</p>
      : <><p>{rows[0].cohort_size} eligible members · {town ? "Town" : "All communities"} · {period === "month" ? "This month" : "Lifetime"}</p>
        <ul>{rows.map((row, index) => <li key={`${row.pseudonym}-${index}`}>#{row.rank} {row.pseudonym} · {row.points} Common Points</li>)}</ul></>}
  </section>;
}
