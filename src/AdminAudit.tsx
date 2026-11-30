import { useEffect, useState } from "react";
import { adminSupabase } from "./admin-auth";

type AuditEntry = { id: string; action: string; reason: string; created_at: string };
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
    void adminSupabase.rpc("report_reward_audit").then(({ data, error }) => {
      if (!active) return;
      if (error) setError(true);
      else setEntries(data);
    });
    return () => { active = false; };
  }, []);

  return <section className="page">
    <h1>Reward audit log</h1>
    {error ? <p role="alert">The audit log could not be loaded.</p>
      : !entries ? <p role="status">Loading audit log…</p>
      : entries.length === 0 ? <p>No reward decisions have been recorded.</p>
      : <ul>{entries.map(entry => <li key={entry.id}>
        <strong>{labels[entry.action] ?? entry.action}</strong>{" · "}
        <time dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleString("en-US", { timeZone: "America/New_York" })}</time>
        <p>{entry.reason}</p>
      </li>)}</ul>}
  </section>;
}
