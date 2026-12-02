import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "./lib";

type Follow = { public_id: string; title: string; maintenance_status: string };

export function IssueFollow({ publicId, signedIn }: { publicId: string; signedIn: boolean }) {
  const [following, setFollowing] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    void supabase.rpc("is_following_issue", { p_public_id: publicId }).then(({ data, error }) => {
      if (!active) return;
      if (error) setError("Could not check follow status.");
      else setFollowing(data);
    });
    return () => { active = false; };
  }, [publicId, signedIn]);

  if (!signedIn) return <p><Link to={`/auth/member?${new URLSearchParams({ return: `/issues/${publicId}?action=follow` })}`}>Sign in to follow this issue</Link></p>;

  async function toggle() {
    if (busy || following === null) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { data, error } = await supabase.rpc("set_issue_follow", { p_public_id: publicId, p_follow: !following });
      if (error) setError("Could not update follow status.");
      else {
        setFollowing(data);
        setNotice(data ? "You’re following this issue." : "You’ve unfollowed this issue.");
      }
    } finally { setBusy(false); }
  }

  return <>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {following !== null && <button className="secondary" type="button" disabled={busy} onClick={() => void toggle()}>
      {following ? "Unfollow issue" : "Follow issue updates"}
    </button>}
  </>;
}

export function FollowedIssues() {
  const [issues, setIssues] = useState<Follow[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void supabase.rpc("my_issue_follows").then(({ data, error }) => {
      if (!active) return;
      if (error) setError(true);
      else setIssues(data);
    });
    return () => { active = false; };
  }, []);
  return <section className="city-statistics">
    <h2>Followed issues</h2>
    {error ? <p role="alert">Could not load followed issues.</p> :
      !issues ? <p role="status">Loading followed issues…</p> :
      issues.length === 0 ? <p>You are not following any issues.</p> :
      <ul>{issues.map(issue => <li key={issue.public_id}><Link to={`/issues/${issue.public_id}`}>{issue.title}</Link>
        {" · "}{issue.maintenance_status.replaceAll("_", " ")}</li>)}</ul>}
  </section>;
}
