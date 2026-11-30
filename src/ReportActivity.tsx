import { useEffect, useState } from "react";
import { supabase } from "./lib";

type ProfileActivity = {
  achievements: { achievement: string }[];
  events: { event_id: string; category: string; amount: number; created_at: string }[];
};

export default function ReportActivity() {
  const [activity, setActivity] = useState<ProfileActivity | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    void Promise.all([
      supabase.rpc("my_reviewed_report_achievements"),
      supabase.rpc("my_community_points_activity"),
    ]).then(([achievements, events]) => {
      if (!active) return;
      if (achievements.error || events.error) {
        setError(true);
        return;
      }
      setActivity({ achievements: achievements.data, events: events.data });
    });
    return () => { active = false; };
  }, []);

  if (error) return <p role="status">Achievements and recent points activity are unavailable.</p>;
  if (!activity) return <p role="status">Loading achievements and points activity…</p>;

  return <>
    <h3>Achievements</h3>
    {activity.achievements.length
      ? <ul>{activity.achievements.map(({ achievement }) => <li key={achievement}>{achievement}</li>)}</ul>
      : <p>No community achievements yet.</p>}
    <h3>Recent points activity</h3>
    {activity.events.length
      ? <ul>{activity.events.map(event => <li key={event.event_id}>
        {event.amount > 0 ? `+${event.amount} Common Points awarded` : `${Math.abs(event.amount)} Common Points reversed`}
        {" · "}{event.category}{" · "}<time dateTime={event.created_at}>{new Date(event.created_at).toLocaleDateString("en-US", { timeZone: "America/New_York" })}</time>
      </li>)}</ul>
      : <p>No points activity yet.</p>}
  </>;
}
