import { useState, type FormEvent } from "react";
import { adminSupabase } from "./admin-auth";

export default function AdminChallenges() {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const week = new FormData(event.currentTarget).get("week");
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const { error } = await adminSupabase.rpc("publish_community_challenge", { p_week_start: week });
      if (error) setError("Could not publish. Choose this Monday or next Monday and check your admin session.");
      else setMessage("Community Scout is scheduled for that week.");
    } finally { setBusy(false); }
  }

  return <section className="page narrow">
    <h1>Weekly challenges</h1>
    <p>Community Scout requires three eligible reviewed contributions after joining and awards 50 Common Points.</p>
    <form onSubmit={event => void publish(event)}>
      <label>Week starting Monday<input name="week" type="date" required /></label>
      <button type="submit" disabled={busy}>Publish weekly challenge</button>
    </form>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
