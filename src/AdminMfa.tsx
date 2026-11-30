import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { adminSupabase as supabase } from "./admin-auth";

type Factor = { id: string; qr?: string; secret?: string };
type Mode = "loading" | "denied" | "error" | "enroll" | "verify" | "ready";

export default function AdminMfa({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>("loading");
  const [factor, setFactor] = useState<Factor | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    async function check() {
      const access = await supabase.rpc("has_report_moderator_access");
      if (!live) return;
      if (access.error) return setMode("error");
      if (!access.data) return setMode("denied");
      const level = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (!live) return;
      if (level.error) return setMode("error");
      if (level.data.currentLevel === "aal2" && level.data.nextLevel === "aal2") return setMode("ready");
      const factors = await supabase.auth.mfa.listFactors();
      if (!live) return;
      if (factors.error) return setMode("error");
      const existing = factors.data.totp[0];
      if (existing) {
        setFactor({ id: existing.id });
        setMode("verify");
      } else {
        setMode("enroll");
      }
    }
    void check().catch(() => { if (live) setMode("error"); });
    return () => { live = false; };
  }, []);

  async function enroll() {
    setBusy(true);
    setError("");
    try {
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        issuer: "Common",
      });
      if (error) return setError("Could not start authenticator setup.");
      setFactor({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
      setMode("verify");
    } catch {
      setError("Could not start authenticator setup.");
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!factor || busy) return;
    setBusy(true);
    setError("");
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
      if (error) return setError("That code could not be verified. Try the latest code from your authenticator app.");
      setFactor(null);
      setCode("");
      setMode("ready");
    } catch {
      setError("Could not verify the code. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (mode === "ready") return children;

  return <section className="page narrow">
    <h1>Common admin sign-in</h1>
    {mode === "loading" && <p role="status">Checking admin access…</p>}
    {mode === "denied" && <p role="alert">This account does not have admin access.</p>}
    {mode === "error" && <p role="alert">Admin access could not be checked. Reload this page to try again.</p>}
    {error && <p role="alert">{error}</p>}
    {mode === "enroll" && <button type="button" disabled={busy} onClick={() => void enroll()}>Set up authenticator app</button>}
    {mode === "verify" && <form onSubmit={event => void verify(event)}>
      {factor?.qr && <>
        <p>Scan this QR code in your authenticator app, or enter the setup key manually.</p>
        <img src={factor.qr} alt="Common authenticator setup QR code" width={180} height={180} />
        <p>Setup key <code>{factor.secret}</code></p>
      </>}
      <label>Authenticator code
        <input required value={code} onChange={event => setCode(event.currentTarget.value)} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} />
      </label>
      <button type="submit" disabled={busy}>Verify code</button>
    </form>}
  </section>;
}
