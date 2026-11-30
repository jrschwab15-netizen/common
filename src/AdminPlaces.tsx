import { useState, type FormEvent } from "react";
import { adminSupabase } from "./admin-auth";

export default function AdminPlaces() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  async function approve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const { error } = await adminSupabase.rpc("approve_verified_place", {
        p_town: form.get("town"), p_source_key: form.get("key"), p_name: form.get("name"), p_type: form.get("type"),
        p_lat: Number(form.get("lat")), p_lng: Number(form.get("lng")), p_source: form.get("source"), p_version: form.get("version"),
      });
      if (error) setError("Could not approve the place. Check the official source and coordinates.");
      else setStatus("Verified place profile approved.");
    } finally { setBusy(false); }
  }

  return <section className="page narrow">
    <h1>Verified public place profiles</h1>
    <p>Use an official inventory and confirm that the site is publicly accessible and maintained.</p>
    <form onSubmit={event => void approve(event)}>
      <label>Town slug<input name="town" required /></label>
      <label>Official source identifier<input name="key" required maxLength={200} /></label>
      <label>Official place name<input name="name" required maxLength={120} /></label>
      <label>Place type<select name="type"><option value="park">Park</option><option value="playground">Playground</option>
        <option value="path">Path or trail</option><option value="public facility">Other public facility</option></select></label>
      <label>Official latitude<input name="lat" type="number" min={41} max={43} step="any" required /></label>
      <label>Official longitude<input name="lng" type="number" min={-74} max={-69} step="any" required /></label>
      <label>Official source URL<input name="source" type="url" required /></label>
      <label>Source version<input name="version" required maxLength={80} /></label>
      <label><input type="checkbox" required /> I verified public access and maintenance responsibility from the official source.</label>
      <button type="submit" disabled={busy}>Approve place profile</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {status && <p role="status">{status}</p>}
  </section>;
}
