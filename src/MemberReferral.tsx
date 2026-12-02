import { useState } from "react";
import { supabase } from "./lib";

export default function MemberReferral() {
  const [invitation, setInvitation] = useState<{ url: string; expires: string } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function generateLink() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { data, error } = await supabase.rpc("my_referral_code").single();
      if (error || !data) throw error;
      const referral = data as { code: string; expires_at: string };
      const url = new URL("/", location.origin);
      url.hash = `/auth/member?ref=${encodeURIComponent(referral.code)}`;
      setInvitation({ url: url.href, expires: referral.expires_at });
    } catch { setError("Could not create your invitation. Try again."); }
    finally { setBusy(false); }
  }

  return <section className="city-statistics" aria-labelledby="invitation-heading">
    <h2 id="invitation-heading">Invite a contributor</h2>
    <p>Earn 25 Common Points after someone who signs up with your link makes their first eligible reviewed contribution. Up to three referral rewards per week.</p>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {invitation ? <>
      <label>Your invitation link<input readOnly value={invitation.url} onFocus={event => event.currentTarget.select()} /></label>
      <button type="button" className="secondary" onClick={async () => {
        setNotice("");
        setError("");
        try {
          if (navigator.share) {
            await navigator.share({ title: "Join Common", url: invitation.url });
            setNotice("Invitation shared.");
          } else {
            await navigator.clipboard.writeText(invitation.url);
            setNotice("Invitation link copied.");
          }
        } catch (error) {
          if (!(error instanceof DOMException && error.name === "AbortError")) setError("Select the invitation link to copy it manually.");
        }
      }}>{typeof navigator.share === "function" ? "Share invitation" : "Copy invitation link"}</button>
      <p>Expires <time dateTime={invitation.expires}>{new Date(invitation.expires).toLocaleDateString("en-US", { timeZone: "America/New_York" })}</time>.</p>
    </> : <button type="button" disabled={busy} onClick={() => void generateLink()}>Get my invitation link</button>}
  </section>;
}
