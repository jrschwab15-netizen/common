import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, supabase } from "./lib";

const metadata = (file: File) => ({ mime: file.type, bytes: file.size });
type Upload = { path: string; token: string };

export default function CleanupEvidence({ placeId, signedIn }: { placeId: string; signedIn: boolean }) {
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!signedIn) return <p><Link to="/auth/member">Sign in to document a completed cleanup</Link></p>;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const before = form.get("before");
    const after = form.get("after");
    if (!(before instanceof File) || !(after instanceof File)) return;
    setBusy(true);
    setError("");
    try {
      const intake = await api<{ state: string; id: string; uploads?: Upload[] }>("cleanup-prepare", {
        place_id: placeId, idempotency_key: key, safe_cleanup: true, before: metadata(before), after: metadata(after),
      });
      if (intake.state === "uploading") {
        if (intake.uploads?.length !== 2) throw new Error("Private upload could not be prepared.");
        const photos = [before, after];
        for (const [index, upload] of intake.uploads.entries()) {
          const { error } = await supabase.storage.from("originals").uploadToSignedUrl(upload.path, upload.token, photos[index]);
          if (error && !/already exists|duplicate/i.test(error.message)) throw error;
        }
        await api("cleanup-finalize", { id: intake.id });
      }
      setDone(true);
    } catch (error) { setError(error instanceof Error ? error.message : "Could not submit cleanup evidence."); }
    finally { setBusy(false); }
  }

  return <details>
    <summary>Document a completed cleanup</summary>
    <p>Submit before and after photos from an activity you were authorized to do. Leave hazardous materials and cleanup in roads or unsafe locations to the responsible authority.</p>
    {error && <p role="alert">{error}</p>}
    {done ? <p role="status">Cleanup evidence received for independent review.</p> : <form onSubmit={event => void submit(event)}>
      <label>Private before photo<input required name="before" type="file" accept="image/jpeg,image/png,image/webp" onChange={() => setKey(crypto.randomUUID())} /></label>
      <label>Private after photo<input required name="after" type="file" accept="image/jpeg,image/png,image/webp" onChange={() => setKey(crypto.randomUUID())} /></label>
      <label><input type="checkbox" required /> This was permitted work in a safe public area. The photos contain no identifying people or private details.</label>
      <button disabled={busy} type="submit">{busy ? "Uploading…" : "Submit private evidence"}</button>
    </form>}
  </details>;
}
