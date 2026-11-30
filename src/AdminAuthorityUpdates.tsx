import { useEffect, useState, type FormEvent } from "react";
import { adminSupabase } from "./admin-auth";

type Contact = { id: string; authority_name: string };
const publicIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function AdminAuthorityUpdates() {
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [caseId, setCaseId] = useState("");
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [revision, reload] = useState(0);

  useEffect(() => {
    let active = true;
    if (!publicIdPattern.test(caseId.trim())) return;
    void adminSupabase.rpc("case_authority_contacts", { p_public_id: caseId.trim() }).then(({ data, error }) => {
      if (!active) return;
      if (error) setError("Could not load the case’s approved authorities.");
      else setContacts(data);
    });
    return () => { active = false; };
  }, [caseId, revision]);

  async function submit(event: FormEvent<HTMLFormElement>, approve: boolean) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setStatus("");
    setError("");
    try {
      const data = new FormData(event.currentTarget);
      const result = approve
        ? await adminSupabase.rpc("approve_authority_contact", {
          p_town: data.get("town"), p_category: data.get("category"), p_authority: data.get("authority"),
          p_destination: data.get("destination"), p_source: data.get("source"),
        })
        : await adminSupabase.rpc("record_registered_authority_update", {
          p_public_id: caseId.trim(), p_contact: data.get("authority"), p_kind: data.get("kind"),
          p_source: data.get("source"), p_occurred_at: new Date(String(data.get("occurred"))).toISOString(),
        });
      if (result.error) setError(result.error.message);
      else {
        setStatus(approve ? "Official authority contact approved." : "Verified authority update recorded.");
        if (approve) reload(value => value + 1);
      }
    } catch { setError("Could not record the update."); }
    finally { setBusy(false); }
  }
  return <section className="page narrow">
    <h1>Authority updates</h1>
    <p>Record a delivery or response verified from an official source. Reported completion remains separate from an independently verified fix.</p>
    <details>
      <summary>Approve a routing contact</summary>
      <form onSubmit={event => void submit(event, true)}>
        <label>Town slug<input name="town" required /></label>
        <label>Issue category<input name="category" required maxLength={120} /></label>
        <label>Authority name<input name="authority" required maxLength={120} /></label>
        <label>Official reporting URL<input name="destination" type="url" required maxLength={1000} /></label>
        <label>Verification source URL<input name="source" type="url" required maxLength={1000} /></label>
        <button disabled={busy} type="submit">Approve contact</button>
      </form>
    </details>
    <form onSubmit={event => void submit(event, false)}>
      <label>Public issue ID<input name="issue" value={caseId} onChange={event => { setCaseId(event.currentTarget.value); setContacts(null); }} required /></label>
      {contacts?.length === 0 && <p role="status">No authority is approved for this issue.</p>}
      <label>Update<select name="kind">
        <option value="delivered">Verified delivery</option>
        <option value="acknowledged">Authority acknowledgment</option>
        <option value="reported_complete">Authority reported completion</option>
      </select></label>
      <label>Responsible authority<select name="authority" required defaultValue=""><option value="" disabled>Choose an approved authority</option>
        {contacts?.map(contact => <option key={contact.id} value={contact.id}>{contact.authority_name}</option>)}
      </select></label>
      <label>Evidence URL<input name="source" type="url" maxLength={1000} required /></label>
      <label>Evidence date and time (your device’s time zone)<input name="occurred" type="datetime-local" required /></label>
      <button disabled={busy || !contacts?.length} type="submit">Record update</button>
    </form>
    {status && <p role="status">{status}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
