import { useEffect, useState, type FormEvent } from "react";
import { adminSupabase } from "./admin-auth";

type Item = { submission_id: string; public_id: string; category: string; requested_at: string };
type Preview = { url: string; note: string };

export default function AdminMediaReview() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [preview, setPreview] = useState<{ id: string; data: Preview } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    let active = true;
    void adminSupabase.rpc("report_media_review_queue").then(({ data, error }) => {
      if (!active) return;
      if (error) setError("Could not load the report media queue.");
      else setItems(data);
    });
    return () => { active = false; };
  }, []);

  async function open(item: Item) {
    setBusy(true);
    setError("");
    setPreview(null);
    try {
      const { data, error } = await adminSupabase.functions.invoke<Preview>("common-api", {
        body: { action: "review-report-media", id: item.submission_id, decision: "view" },
      });
      if (error || !data) throw error;
      setPreview({ id: item.submission_id, data });
    } catch { setError("Could not open this private media. Confirm your admin session."); }
    finally { setBusy(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>, item: Item) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    const form = new FormData(event.currentTarget);
    try {
      const { error } = await adminSupabase.functions.invoke("common-api", {
        body: { action: "review-report-media", id: item.submission_id, decision: form.get("decision"), reason: form.get("reason") },
      });
      if (error) throw error;
      setItems(items => items?.filter(row => row.submission_id !== item.submission_id) ?? null);
      setPreview(null);
      setStatus("Media review recorded.");
    } catch { setError("Could not record this media review."); }
    finally { setBusy(false); }
  }

  return <section className="page">
    <h1>Private report media review</h1>
    <p>Withhold photos or notes that identify people, homes, children, or license plates. Approval publishes a metadata-stripped copy and the reviewed note.</p>
    {error && <p role="alert">{error}</p>}
    {status && <p role="status">{status}</p>}
    {!items && !error && <p role="status">Loading report media…</p>}
    {items?.length === 0 && <p>No reports are waiting for photo review.</p>}
    {items?.map(item => <article className="issue-card" key={item.submission_id}>
      <h2>{item.category}</h2>
      <a href={`/#/issues/${item.public_id}`} target="_blank" rel="noreferrer">Open public case (new tab)</a>{" "}
      <button type="button" className="secondary" disabled={busy} onClick={() => void open(item)}>Open private evidence</button>
      {preview?.id === item.submission_id && <>
        <img className="photo-preview" src={preview.data.url} alt="Private report evidence" referrerPolicy="no-referrer" />
        <p>{preview.data.note || "No report note."}</p>
        <form onSubmit={event => void submit(event, item)}>
          <label>Decision<select name="decision" defaultValue="withheld">
            <option value="withheld">Withhold photo and note</option><option value="approved">Approve for public display</option>
          </select></label>
          <label>Review reason<textarea name="reason" required maxLength={500} /></label>
          <button type="submit" disabled={busy}>Save media review</button>
        </form>
      </>}
    </article>)}
  </section>;
}
