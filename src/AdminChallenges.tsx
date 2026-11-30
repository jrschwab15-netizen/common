import { useEffect, useState, type FormEvent } from "react";
import { adminSupabase } from "./admin-auth";

export default function AdminChallenges() {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [templates, setTemplates] = useState<string[]>([]);
  const [towns, setTowns] = useState<{id:string; name:string}[]>([]);
  useEffect(() => {
    let active = true;
    void Promise.all([
      adminSupabase.from("community_challenge_templates").select("title").order("title"),
      adminSupabase.from("municipalities").select("id,name").order("name"),
    ]).then(([options, places]) => {
      if (!active) return;
      if (options.error || places.error) setError("Challenge options could not be loaded. Reload to retry.");
      else {
        setTemplates(options.data.map(row => row.title));
        setTowns(places.data);
      }
    });
    return () => { active = false; };
  }, []);

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const { error } = await adminSupabase.rpc("schedule_challenge_template", {
        p_week: fields.get("week"), p_title: fields.get("template"), p_town: fields.get("town") || null,
      });
      if (error) setError(error.message);
      else setMessage(`${fields.get("template")} is scheduled for the week of ${fields.get("week")}.`);
    } finally { setBusy(false); }
  }

  return <section className="page narrow">
    <h1>Weekly challenges</h1>
    <p>Each weekly challenge awards 50 Common Points for three eligible reviewed contributions after joining.</p>
    <form onSubmit={event => void publish(event)}>
      <label>Week starting Monday<input name="week" type="date" required /></label>
      <label>Challenge template<select name="template" required>{templates.map(title => <option key={title}>{title}</option>)}</select></label>
      <label>Observation location<select name="town"><option value="">All supported municipalities</option>
        {towns.map(town => <option key={town.id} value={town.id}>{town.name}</option>)}</select></label>
      <button type="submit" disabled={busy || !templates.length}>Publish weekly challenge</button>
    </form>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
