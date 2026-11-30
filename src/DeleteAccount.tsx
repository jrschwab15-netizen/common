import { useState } from "react";
import { api, supabase } from "./lib";

export default function DeleteAccount() {
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <details>
    <summary>Delete my account</summary>
    <p>This permanently removes your sign-in, profile, and leaderboard entry. Reviewed public cases and anonymous review history can remain.</p>
    <form onSubmit={async event => {
      event.preventDefault();
      if (busy || confirmation !== "DELETE") return;
      setBusy(true);
      setError("");
      try {
        await api("delete-account", { confirmation });
        await supabase.auth.signOut({ scope: "local" });
        window.location.replace("/");
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Account deletion could not finish.");
        setBusy(false);
      }
    }}>
      <label>Type DELETE to confirm<input value={confirmation} onChange={event => setConfirmation(event.target.value)} /></label>
      <button disabled={busy || confirmation !== "DELETE"}>{busy ? "Deleting account…" : "Permanently delete my account"}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  </details>;
}
