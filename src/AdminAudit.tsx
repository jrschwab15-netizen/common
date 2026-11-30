import { useEffect, useState } from "react";
import { adminSupabase } from "./admin-auth";

type AuditEntry = { id: string; action: string; reason: string; created_at: string; actor: string | null; object_id: string | null };
const labels: Record<string, string> = {
  approve_report_reward: "Reward approved",
  deny_report_reward: "Reward denied",
  reverse_report_reward: "Reward revoked",
};

export default function AdminAudit() {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void adminSupabase.rpc("admin_review_audit").then(({ data, error }) => {
      if (!active) return;
      if (error) setError(true);
      else setEntries(data);
    });
    return () => { active = false; };
  }, []);

  return <section className="page">
    <h1>Admin audit log</h1>
    {error ? <p role="alert">The audit log could not be loaded.</p>
      : !entries ? <p role="status">Loading audit log…</p>
      : entries.length === 0 ? <p>No admin decisions have been recorded.</p>
      : <ul>{entries.map(entry => <li key={entry.id}>
        <strong>{labels[entry.action] ?? entry.action.replaceAll("_", " ")}</strong>{" · "}
        <time dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleString("en-US", { timeZone: "America/New_York" })}</time>
        <p>{entry.reason}</p>
        {entry.actor && <p>Moderator <code>{entry.actor}</code></p>}
        {entry.object_id && <p>Record <code>{entry.object_id}</code></p>}
      </li>)}</ul>}
  </section>;
}
