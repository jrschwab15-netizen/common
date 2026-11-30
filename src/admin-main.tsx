import { StrictMode, useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import type { Session } from "@supabase/supabase-js";
import AdminMfa from "./AdminMfa";
import AdminAudit from "./AdminAudit";
import AdminAssessments from "./AdminAssessments";
import ReportModeration from "./ReportModeration";
import { adminSupabase } from "./admin-auth";
import "./style.css";

function AdminWorkspace() {
  const [view, setView] = useState<"queue" | "audit" | "assessments">("queue");
  return <>
    <nav className="page filters" aria-label="Admin navigation">
      <button type="button" className="secondary" aria-pressed={view === "queue"} onClick={() => setView("queue")}>Review queue</button>
      <button type="button" className="secondary" aria-pressed={view === "assessments"} onClick={() => setView("assessments")}>Assessments</button>
      <button type="button" className="secondary" aria-pressed={view === "audit"} onClick={() => setView("audit")}>Audit log</button>
    </nav>
    {view === "queue" ? <ReportModeration /> : view === "assessments" ? <AdminAssessments /> : <AdminAudit />}
  </>;
}

function AdminPortal() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const { data } = adminSupabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (sent) {
        const { error } = await adminSupabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: "email" });
        if (error) setError("The email code could not be verified.");
      } else {
        const { error } = await adminSupabase.auth.signInWithOtp({
          email: email.trim(),
          options: { emailRedirectTo: new URL("/admin/", location.origin).href },
        });
        if (error) setError("Could not send a sign-in email. Try again.");
        else setSent(true);
      }
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    const { error } = await adminSupabase.auth.signOut({ scope: "local" });
    if (error) setError("Could not sign out. Try again.");
    else {
      setSent(false);
      setCode("");
      setError("");
    }
  }

  return <>
    <header className="top"><a href="/">Common</a>{session && <button className="secondary" onClick={() => void signOut()}>Sign out of admin</button>}</header>
    <main>
      {error && <p className="page narrow" role="alert">{error}</p>}
      {!ready ? <p className="page narrow" role="status">Checking your session…</p>
        : session ? <AdminMfa key={session.user.id}><AdminWorkspace /></AdminMfa>
        : <section className="page narrow">
          <h1>Common admin sign-in</h1>
          <p>Use your authorized email and an authenticator app.</p>
          <form onSubmit={event => void signIn(event)}>
            <label>Admin email<input type="email" autoComplete="email" required readOnly={sent} value={email} onChange={event => setEmail(event.currentTarget.value)} /></label>
            {sent && <label>Email code<input autoComplete="one-time-code" inputMode="numeric" required value={code} onChange={event => setCode(event.currentTarget.value)} /></label>}
            <button type="submit" disabled={busy}>{sent ? "Verify email code" : "Send email code"}</button>
            {sent && <button type="button" className="secondary" disabled={busy} onClick={() => { setSent(false); setCode(""); setError(""); }}>Use a different email</button>}
          </form>
        </section>}
    </main>
  </>;
}

createRoot(document.getElementById("root")!).render(<StrictMode><AdminPortal /></StrictMode>);
