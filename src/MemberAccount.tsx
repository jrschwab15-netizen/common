import { useEffect, useId, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { Link, useNavigate } from "react-router-dom";
import DeleteAccount from "./DeleteAccount";
import MemberCommunity from "./MemberCommunity";
import { api, supabase, type Report } from "./lib";

export function memberName(user: User) {
  for (const value of [user.user_metadata.display_name, user.user_metadata.full_name, user.user_metadata.name]) {
    if (typeof value === "string" && value.trim()) return value.trim().slice(0, 60);
  }
  return "";
}

export function AccountMenu({ user }: { user: User }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const navigate = useNavigate();
  const name = memberName(user) || "My account";

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  return <div className="header-account" ref={root}
    onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}
    onKeyDown={event => {
      if (event.key === "Escape" && open) {
        event.preventDefault();
        setOpen(false);
        trigger.current?.focus();
      }
    }}>
    <button className="account-toggle" type="button" ref={trigger} title={name}
      aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}>
      <span>{name}</span><span className="account-chevron" aria-hidden="true" />
    </button>
    <div className="account-dropdown" id={id} hidden={!open}>
      <Link to="/my-reports" onClick={() => setOpen(false)}>My Reports</Link>
      <Link to="/account" onClick={() => setOpen(false)}>My Account</Link>
      <button type="button" disabled={busy} onClick={async () => {
        setBusy(true);
        setError("");
        try {
          const { error } = await supabase.auth.signOut({ scope: "local" });
          if (error) throw error;
          navigate("/", { replace: true });
        } catch {
          setError("Could not sign out. Please try again.");
        } finally {
          setBusy(false);
        }
      }}>{busy ? "Signing out…" : "Sign out"}</button>
      {error && <p role="alert">{error}</p>}
    </div>
  </div>;
}

export function MemberOverview({ user }: { user: User }) {
  const [reports, setReports] = useState<Report[]>();
  const [improvements, setImprovements] = useState<number>();
  const [loading, setLoading] = useState(true);
  const name = memberName(user);

  useEffect(() => {
    let active = true;
    void Promise.allSettled([
      api<Report[]>("my-reports"),
      supabase.rpc("my_footprint"),
    ]).then(([reportResult, footprintResult]) => {
      if (!active) return;
      if (reportResult.status === "fulfilled") setReports(reportResult.value);
      if (footprintResult.status === "fulfilled" && !footprintResult.value.error && footprintResult.value.data) {
        setImprovements(footprintResult.value.data.improvements);
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const stats = [
    { label: reports?.length === 200 ? "Recent reports" : "Saved reports", value: reports?.length },
    { label: reports?.length === 200 ? "Recently published" : "Published reports", value: reports?.filter(report => report.status === "accepted").length },
    { label: "Verified improvements", value: improvements },
  ];
  return <section className="member-overview" aria-labelledby="member-overview-title">
    <div className="member-overview-inner">
      <div className="member-overview-heading">
        <h2 id="member-overview-title">{name ? `Welcome, ${name}` : "Welcome back"}</h2>
        <div className="member-overview-actions">
          <Link className="secondary" to="/my-reports">View my reports</Link>
          <Link className="button" to="/report">Start a report</Link>
          {!name && <Link className="textlink" to="/account">Add your name</Link>}
        </div>
      </div>
      <dl className="member-stats" aria-busy={loading}>
        {stats.map(({ label, value }) => <div key={label}>
          <dt>{label}</dt>
          <dd>{value?.toLocaleString() ?? <span aria-label={loading ? "Loading" : "Unavailable"}>—</span>}</dd>
        </div>)}
      </dl>
    </div>
  </section>;
}

export function MemberAccount({ user }: { user: User }) {
  const [name, setName] = useState(memberName(user));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  return <section className="page narrow member-account">
    <h1>My account</h1>
    {user.email && <p>{user.email}</p>}
    <form onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      if (!name.trim()) {
        setError("Enter the name you want Common to show.");
        return;
      }
      setBusy(true);
      setError("");
      setMessage("");
      try {
        const { error } = await supabase.auth.updateUser({ data: { display_name: name.trim() } });
        if (error) throw error;
        setName(name.trim());
        setMessage("Your name was saved.");
      } catch {
        setError("Could not save your name. Please try again.");
      } finally {
        setBusy(false);
      }
    }}>
      <label>Display name<input autoComplete="name" value={name} onChange={event => setName(event.currentTarget.value)} maxLength={60} required /></label>
      <button type="submit" disabled={busy}>Save name</button>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </form>
    <MemberCommunity />
    <DeleteAccount />
  </section>;
}
