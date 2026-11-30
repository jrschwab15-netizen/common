import { useState, type FormEvent } from "react";
import { adminSupabase } from "./admin-auth";

export default function AdminSampling() {
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function approve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setStatus("");
    setError("");
    try {
      const data = new FormData(event.currentTarget);
      const units: unknown = JSON.parse(String(data.get("units") ?? ""));
      if (!Array.isArray(units)) throw new Error("Enter a JSON array of verified units.");
      const { error } = await adminSupabase.rpc("approve_index_sampling_frame", {
        p_town_slug: data.get("town"), p_version: data.get("version"), p_comparison_class: data.get("comparison"),
        p_source_url: data.get("source"), p_retrieved_on: data.get("retrieved"), p_license: data.get("license"),
        p_scope: data.get("scope"), p_protocol: data.get("protocol"), p_units: units,
      });
      if (error) throw new Error("Could not approve the inventory. Check that the version is new and the source, dates and strata are valid.");
      setStatus("Sampling frame approved. Active units are available on the town assessment form.");
    } catch (error) { setError(error instanceof Error ? error.message : "Could not approve the frame."); }
    finally { setBusy(false); }
  }

  return <section className="page narrow">
    <h1>Common Index sampling</h1>
    <p>Approve a dated inventory from an official source. Every unit needs its own evidence of public maintenance responsibility and an assessment window.</p>
    <form onSubmit={event => void approve(event)}>
      <label>Town slug<input name="town" required /></label>
      <label>Frame version<input name="version" required maxLength={80} /></label>
      <label>Comparison class<input name="comparison" required maxLength={100} /></label>
      <label>Official inventory URL<input name="source" type="url" required /></label>
      <label>Retrieved on<input name="retrieved" type="date" required /></label>
      <label>Source license<input name="license" required maxLength={200} /></label>
      <label>Scope and limitations<textarea name="scope" required maxLength={2000} /></label>
      <label>Sampling protocol<textarea name="protocol" required maxLength={2000} /></label>
      <label>Verified unit inventory (JSON)<textarea name="units" rows={8} required aria-describedby="unit-fields" /></label>
      <p id="unit-fields">Each unit needs source_key, name, place_type, geographic_stratum, responsibility_source, accessibility_applicable, scheduled_start and scheduled_end.</p>
      <label><input type="checkbox" required /> I reviewed the source coverage, public responsibility, inventory, and protocol.</label>
      <button type="submit" disabled={busy}>Approve sampling frame</button>
    </form>
    {status && <p role="status">{status}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
