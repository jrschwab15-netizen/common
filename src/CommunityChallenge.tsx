import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "./lib";

type Week = { week_start: string; title: string; goal: number; reward: number; joined: boolean; progress: number; completed: boolean };
type History = { week_start: string; title: string; goal: number; approved: number; pending: number; points: number; ends_at: string };

export default function CommunityChallenge({ signedIn }: { signedIn: boolean }) {
  const [week, setWeek] = useState<Week | null | undefined>(undefined);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, refresh] = useState(0);
  const [history, setHistory] = useState<History[] | null>();
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    let active = true;
    void supabase.rpc("current_community_challenge").maybeSingle().then(({ data, error }) => {
      if (!active) return;
      if (error) setError("Could not load the challenge.");
      else setWeek(data as Week | null);
    });
    if (signedIn) void supabase.rpc("my_challenge_history").then(({ data, error }) => {
      if (active) setHistory(error ? null : data as History[]);
    });
    return () => { active = false; };
  }, [signedIn, version]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const current = history?.find(row => row.week_start === week?.week_start);
  const past = history?.filter(row => row.week_start !== week?.week_start);
  const minutes = current ? Math.max(0, Math.ceil((Date.parse(current.ends_at) - now) / 60000)) : null;

  async function join() {
    if (!week || busy) return;
    setBusy(true);
    setError("");
    try {
      const { error } = await supabase.rpc("join_community_challenge", { p_week_start: week.week_start });
      if (error) setError("Could not join this challenge. Refresh and try again.");
      else refresh(value => value + 1);
    } finally { setBusy(false); }
  }

  return <section className="city-statistics" aria-labelledby="challenge-title">
    <h2 id="challenge-title">Weekly challenge</h2>
    {error && <><p role="alert">{error}</p><button type="button" className="secondary" onClick={() => {
      setError("");
      refresh(value => value + 1);
    }}>Refresh challenge</button></>}
    {week === undefined && !error && <p role="status">Loading challenge…</p>}
    {week === null && <p>No challenge has been published this week.</p>}
    {week && <>
      <h3>{week.title}</h3>
      <p>Week of <time dateTime={week.week_start}>{week.week_start}</time> · {week.reward} Common Points</p>
      {current && minutes !== null && <p>{minutes >= 60 ? `${Math.floor(minutes / 1440)}d ${Math.floor(minutes % 1440 / 60)}h` : `${minutes}m`} left · Ends <time dateTime={current.ends_at}>{new Date(current.ends_at).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" })}</time> Eastern</p>}
      <p>Join first, then contribute {week.goal} distinct reports, independent confirmations, positive observations, or structured assessments that pass review. The week follows the Massachusetts local calendar.</p>
      {week.joined ? <>
        <p role="status">{week.completed ? `Challenge complete. You earned ${week.reward} Common Points.` : `${Math.min(week.progress, week.goal)} of ${week.goal} approved contributions.`}</p>
        <progress aria-label="Approved challenge contributions" value={Math.min(week.progress, week.goal)} max={week.goal} />
        {current && current.pending > 0 && <p>{current.pending} contributions pending review. Eligibility is confirmed after review.</p>}
        {!week.completed && <p><Link to="/report">Make a contribution</Link></p>}
      </>
        : signedIn ? <button type="button" disabled={busy} onClick={() => void join()}>Join challenge</button>
          : <Link to="/auth/member?return=%2Fchallenges">Sign in to join</Link>}
    </>}
    {signedIn && <details><summary>Challenge history</summary>
      {history === null ? <p>Challenge history is unavailable.</p> : !past ? <p>Loading challenge history…</p> : past.length === 0 ? <p>No past challenges joined.</p> :
        <ul>{past.map(row => <li key={row.week_start}>{row.week_start} · {row.title} · {row.approved} of {row.goal} approved · {row.points} points</li>)}</ul>}
    </details>}
  </section>;
}
