import { useEffect, useState } from "react";
import { supabase } from "./lib";

type Preference = { leaderboard_opt_in: boolean; in_app_notifications: boolean; quiet_from: string | null; quiet_until: string | null; daily_digest: boolean };
type Notice = { id: number; event_type: string; point_change: number | null; created_at: string; read_at: string | null };

export default function MemberCommunity() {
  const [preferences, setPreferences] = useState<Preference | null>(null);
  const [notices, setNotices] = useState<Notice[] | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, reload] = useState(0);

  useEffect(() => {
    let active = true;
    void Promise.all([
      supabase.from("member_community_preferences").select("leaderboard_opt_in,in_app_notifications,quiet_from,quiet_until,daily_digest").maybeSingle(),
      supabase.from("member_notifications").select("id,event_type,point_change,created_at,read_at").order("created_at", { ascending: false }).order("id", { ascending: false }).limit(50),
    ]).then(([settings, events]) => {
      if (!active) return;
      if (settings.error || events.error) setError("Could not load community settings and notifications.");
      else {
        setPreferences(settings.data ?? { leaderboard_opt_in: false, in_app_notifications: true, quiet_from: null, quiet_until: null, daily_digest: false });
        setNotices(events.data);
      }
    }).catch(() => { if (active) setError("Could not load community settings and notifications."); });
    return () => { active = false; };
  }, [version]);

  async function save() {
    if (!preferences || busy) return;
    if (!!preferences.quiet_from !== !!preferences.quiet_until || (preferences.quiet_from && preferences.quiet_from === preferences.quiet_until)) {
      setError("Enter two different quiet-hours times, or leave both blank.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { error } = await supabase.rpc("save_member_community_settings", {
        p_leaderboard: preferences.leaderboard_opt_in,
        p_in_app: preferences.in_app_notifications,
        p_quiet_from: preferences.quiet_from,
        p_quiet_until: preferences.quiet_until,
        p_digest: preferences.daily_digest,
      });
      if (error) throw error;
      setMessage("Community preferences saved.");
    } catch { setError("Could not save community preferences."); }
    finally { setBusy(false); }
  }

  async function changeNotice(notice: Notice, remove: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const readAt = new Date().toISOString();
      const query = supabase.from("member_notifications");
      const { error } = await (remove ? query.delete() : query.update({ read_at: readAt })).eq("id", notice.id);
      if (error) throw error;
      setNotices(current => current?.flatMap(row => row.id !== notice.id ? [row] : remove ? [] : [{ ...row, read_at: readAt }]) ?? null);
    } catch { setError("Could not update the notification."); }
    finally { setBusy(false); }
  }

  return <section className="city-statistics" aria-labelledby="member-community-title">
    <h2 id="member-community-title">Community preferences and notifications</h2>
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {!preferences && !error && <p role="status">Loading community preferences…</p>}
    {!preferences && error && <button type="button" className="secondary" onClick={() => { setError(""); reload(value => value + 1); }}>Retry</button>}
    {preferences && <form onSubmit={event => { event.preventDefault(); void save(); }}>
      <label><input type="checkbox" checked={preferences.leaderboard_opt_in} onChange={event =>
        setPreferences({ ...preferences, leaderboard_opt_in: event.currentTarget.checked })} /> Include me in individual points rankings under a pseudonym</label>
      <label><input type="checkbox" checked={preferences.in_app_notifications} onChange={event =>
        setPreferences({ ...preferences, in_app_notifications: event.currentTarget.checked })} /> Receive in-app report and points notifications</label>
      <label><input type="checkbox" checked={preferences.daily_digest} onChange={event =>
        setPreferences({ ...preferences, daily_digest: event.currentTarget.checked })} /> Collect notifications in a daily in-app digest</label>
      <fieldset>
        <legend>Quiet hours in Massachusetts time (optional)</legend>
        <label>Quiet hours start<input type="time" value={preferences.quiet_from?.slice(0, 5) ?? ""} onChange={event =>
          setPreferences({ ...preferences, quiet_from: event.currentTarget.value || null })} /></label>
        <label>Quiet hours end<input type="time" value={preferences.quiet_until?.slice(0, 5) ?? ""} onChange={event =>
          setPreferences({ ...preferences, quiet_until: event.currentTarget.value || null })} /></label>
      </fieldset>
      <button type="submit" disabled={busy}>Save preferences</button>
    </form>}
    {notices?.length === 0 && <p>No notifications yet.</p>}
    {notices?.length ? <ul>{notices.map(notice => <li key={notice.id}>
      {notice.event_type === "report_accepted" ? "Your report passed review." :
        notice.event_type === "achievement_earned" ? "You earned a new community achievement." :
        notice.event_type === "followed_place_updated" ? "A public place you follow has new reviewed observations." :
        notice.event_type === "verified_authority_delivery" ? "Delivery to the responsible authority was verified." :
        notice.event_type === "verified_authority_acknowledgment" ? "The responsible authority acknowledged the issue." :
        notice.event_type === "authority_reported_completion" ? "The authority reported completion. Independent verification is recorded separately." :
        notice.event_type === "independent_fix_verified" ? "An independent fix was verified." :
        notice.event_type === "independent_reopen_verified" ? "The issue was verified as reopened." :
        notice.event_type === "issue_follow_up_reminder" ? "A report you follow is due for a safe follow-up." :
        notice.event_type === "challenge_completed" ? "Weekly challenge complete. 50 Common Points awarded." :
        notice.event_type === "challenge_points_reversed" ? "Weekly challenge reward reversed." :
        notice.event_type === "referral_awarded" ? "Your referral became an active contributor. 25 Common Points awarded." :
        notice.event_type === "referral_points_reversed" ? "Referral reward reversed." :
        notice.event_type === "points_awarded" ? `${notice.point_change} Common Points awarded.` :
          `${Math.abs(notice.point_change ?? 0)} Common Points reversed.`}
      {" "}<time dateTime={notice.created_at}>{new Date(notice.created_at).toLocaleDateString("en-US", { timeZone: "America/New_York" })}</time>
      <div>
        {!notice.read_at && <button type="button" className="secondary" disabled={busy} onClick={() => void changeNotice(notice, false)}>Mark as read</button>}
        <button type="button" className="secondary" disabled={busy} onClick={() => void changeNotice(notice, true)}>Delete notification</button>
      </div>
    </li>)}</ul> : null}
  </section>;
}
