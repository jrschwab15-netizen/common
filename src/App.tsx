import {Welcome,Directory} from "./Welcome";
import {rankTowns} from "./findTown";
import {trust} from "./trust";
import {msg} from "./i18n";
import {Watchlist} from "./Watch";
import PublicationPage from "./Publications";
import FollowThrough from "./FollowThrough";
import CivicRecord,{Corrections} from "./CivicRecord";
import {TownNav,TownShell,CivicAlerts} from "./TownShell";
import {t} from "./i18n";
import { useUsageEvent } from "./usage-event";
import { useScreenTransition } from "./useScreenTransition";
import PersonalFootprint from "./PersonalFootprint";
import Support from "./Support";
import ReportTypePicker, { ReportIcon } from "./ReportTypePicker";
import { legacyTypes, reportType, reportTypeIds } from "../supabase/functions/_shared/report-taxonomy";
import IssueAuthorityContacts from "./IssueAuthorityContacts";
import AssessmentReceipt from "./AssessmentReceipt";
import TownOutcomeMetrics from "./TownOutcomeMetrics";
import ReportCorrection from "./ReportCorrection";
import PublicPlaceProfile, { TownVerifiedPlaces, FollowedPlaces } from "./VerifiedPlaces";
import { IssueFollow, FollowedIssues } from "./IssueFollows";
import { ReportActions } from "./ReportActions";
import MemberReferral from "./MemberReferral";
import { AccountMenu, MemberAccount, MemberOverview } from "./MemberAccount";
import SpaceAssessment from "./SpaceAssessment";
import NearbyCases from "./NearbyCases";
import { usePublicReportPhotos } from "./usePublicReportPhotos";
import AccountEntry from "./AccountEntry";
import ApprovedHome from "./ApprovedHome";
import CityMap from "./CityMap";
import CitySnapshot from "./CitySnapshot";
import CityStatistics from "./CityStatistics";
import Streets, { TownDemographics, TownIndexStatus } from "./Streets";
import { useEffect, useId, useRef, useState } from "react";
import {
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import type { Session } from "@supabase/supabase-js";
import { get, set, del } from "idb-keyval";
import GoogleReportMap from "./GoogleReportMap";
import { verifiedFixRate, type MapCity } from "./map-data";
import "leaflet/dist/leaflet.css";
import {
  api,
  ageLabel,
  categories,
  publicPlaceTypes,
  reportPlaceLabel,
  emergencyText,
  supabase,
  validatePhoto,
  validPoint,
  placeState,
  placeStateName,
  type Place,
  type Coverage,
  type Report,
} from "./lib";

function ErrorNotice({ error }: { error: string }) {
  return error ? (
    <p className="notice error" role="alert">
      {error}
    </p>
  ) : null;
}
function Search({ initial = "" }: { initial?: string }) {
  const [q, Q] = useState(initial),
    [results, R] = useState<Place[]>([]),
    [error, E] = useState(""),
    [loading, B] = useState(false),
    [active, A] = useState(-1),
    [open, O] = useState(Boolean(initial));
  const navigate = useNavigate();
  const uid = useId();
  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) return;
    const request = new AbortController();
    B(true);
    const timer = setTimeout(async () => {
      const { data, error } = await supabase.rpc("search_places", { q: query }).abortSignal(request.signal);
      if (!request.signal.aborted) {
        R(rankTowns(data || [],query));
        E(error ? "Search is temporarily unavailable. Please try again." : "");
        B(false);
        A(-1);
      }
    }, 200);
    return () => {
      request.abort();
      clearTimeout(timer);
    };
  }, [q]);
  const choose = (p: Place) => {
    O(false);
    Q("");
    R([]);
    B(false);
    A(-1);
    navigate(
      `/town-commons/${p.slug}${["/threads","/numbers"].includes(location.hash.slice(1)) ? location.hash.slice(1) : ""}${p.matched_alias ? `?neighborhood=${encodeURIComponent(p.matched_alias)}` : ""}`,
    );
  };
  return (
    <form
      className="search town-search"
      onSubmit={(e) => {
        e.preventDefault();
        const result = results[active] || results[0];
        if (result) choose(result);
        else if (q.trim().length >= 2) {
          O(true);
          navigate(`/search?q=${encodeURIComponent(q.trim())}`);
        }
      }}
    >
      <label htmlFor={uid}>Search by city, town, county, or neighborhood</label>
      <div className="searchbar">
        <span aria-hidden="true">⌕</span>
        <input
          id={uid}
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open && results.length > 0}
          aria-controls={open && results.length > 0 ? `${uid}-list` : undefined}
          aria-activedescendant={
            open && active >= 0 ? `${uid}-${active}` : undefined
          }
          placeholder="Search a city, town or neighborhood"
          value={q}
          onChange={(e) => {
            Q(e.target.value);
            R([]);
            E("");
            B(e.target.value.trim().length >= 2);
            A(-1);
            O(true);
          }}
          onFocus={() => O(true)}
          onBlur={() => { O(false); A(-1); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              A(Math.min(active + 1, results.length - 1));
              O(true);
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              A(results.length ? (active < 0 ? results.length - 1 : Math.max(active - 1, 0)) : -1);
              O(true);
            }
            if (e.key === "Escape") { O(false); A(-1); }
          }}
        />
        <button type="submit" onMouseDown={(e) => e.preventDefault()}>Search</button>
      </div>
      {open && results.length > 0 && (
        <ul className="suggestions" role="listbox" id={`${uid}-list`}>
          {results.map((p, i) => (
            <li
              key={`${p.id}-${i}`}
              role="option"
              aria-selected={active === i}
              id={`${uid}-${i}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(p)}
            >
              {p.matched_alias && <small>{p.matched_alias} ({msg("a village in")} {p.name}) · </small>}
              {p.name}, {placeState(p.slug)} {p.county && <small>· {p.county} County</small>}
            </li>
          ))}
        </ul>
      )}
      <p className="searchhint" aria-live="polite">
        {open && loading ? "Searching…" :
          open && !error && q.trim().length >= 2 && results.length === 0
            ? "No matching community."
            : ""}
      </p>
      <ErrorNotice error={error} />
    </form>
  );
}
function Home({ session }: { session: Session | null }) {
  return <>
    {session && <MemberOverview key={session.user.id} user={session.user} />}
    <Welcome><Search /></Welcome>
  </>;
}
function SearchPage() {
  const [params] = useSearchParams();
  const query = params.get("q") || "";
  return (
    <section className="page narrow">
      <div className="eyebrow">YOUR COMMUNITY</div>
      <h1>Find your place.</h1>
      <Search key={query} initial={query} />
      <Link to="/town-commons">Browse the Town directory map</Link>
      <p>
        Search Massachusetts, New Jersey, and North Carolina. Add a state to narrow your results.
      </p>
    </section>
  );
}
function CoveragePanel({ coverage }: { coverage?: Coverage }) {
  return (
    <div className="coverage">
      {[
        ["Directory", coverage?.directory_loaded],
        ["Public reporting", coverage?.public_reporting_enabled],
        ["Responsibility GIS", coverage?.gis_responsibility_ready],
        ["Agency routing", coverage?.agency_routing_ready],
      ].map(([label, on]) => (
        <div key={String(label)}>
          <span>{label}</span>
          <strong>{on ? "Available" : "Not yet available"}</strong>
        </div>
      ))}
    </div>
  );
}
type Issue = {
  id: string;
  public_id: string;
  title: string;
  category: string;
  public_location: string;
  public_note?: string;
  public_details?: boolean;
  media_approved?: boolean;
  public_point?: unknown;
  town?: { slug: string } | null;
  first_reported_at: string;
  verified_fixed_at: string | null;
  maintenance_status: string;
  agency_status: string;
  verification_status: string;
  routing_delivery_status: string;
  reopened_at: string | null;
};
async function publishedIssues(signal: AbortSignal, municipalityId?: string) {
  const issues: Issue[] = [];
  for (let offset = 0; !signal.aborted; offset += 1000) {
    let query = supabase.from("issues")
      .select("id,public_id,title,category,public_location,public_note,public_details,media_approved,public_point,first_reported_at,verified_fixed_at,maintenance_status,agency_status,verification_status,routing_delivery_status,reopened_at,town:municipalities(slug)")
      .eq("publication_status", "published");
    if (municipalityId) query = query.eq("municipality_id", municipalityId);
    const { data, error } = await query
      .order("first_reported_at", { ascending: false })
      .order("id")
      .range(offset, offset + 999)
      .abortSignal(signal);
    if (error) return { issues, incomplete: true };
    issues.push(...data as unknown as Issue[]);
    if (data.length < 1000) break;
  }
  return { issues, incomplete: false };
}
const incompleteReports = "Published reports could not be fully loaded. Map and counts may be incomplete.";

function TownCommonsPage() {
  const [params] = useSearchParams();
  const [issues, setIssues] = useState<Issue[] | null>(null);
  const [citySummaries, setCitySummaries] = useState<MapCity[] | null>(null);
  const cities = citySummaries ?? [];
  const [litterComplete, setLitterComplete] = useState(false);
  const [error, setError] = useState("");
  const [showReports, setShowReports] = useState(params.get("reports") === "1");
  useEffect(() => {
    const request = new AbortController();
    void Promise.all([
      publishedIssues(request.signal),
      supabase.rpc("town_commons_city_summaries").abortSignal(request.signal),
    ]).then(([{ issues, incomplete }, summaries]) => {
      if (request.signal.aborted) return;
      setCitySummaries(summaries.data);
      setLitterComplete(!incomplete);
      setIssues(issues);
      if (summaries.error) setError("City markers could not be loaded. You can still search for a town or browse reports below.");
      else if (incomplete) setError(incompleteReports);
    });
    return () => request.abort();
  }, []);
  const openLitterByCity = new Map<string, number>();
  for (const issue of issues ?? []) {
    const slug = issue.town?.slug;
    if (slug && issue.maintenance_status !== "verified_fixed" &&
      ["litter","illegal_dumping","overflowing_public_bin"].includes(reportType(issue.category).id)) {
      openLitterByCity.set(slug, (openLitterByCity.get(slug) || 0) + 1);
    }
  }
  return <section className="page town-commons">
    <div className="town-commons-heading">
      <div>
        <h1>Town directory<span className="punctuation">.</span></h1>
        <p>Compare city statistics, then open a city to see what’s been reported.</p>
      </div>
      <Search />
    </div>
    <ErrorNotice error={error} />
    <Streets />
    {issues ? <>
      <CityStatistics cities={cities} openLitterByCity={openLitterByCity} litterComplete={litterComplete} />
      <CityMap name="Town directory" issues={issues} cities={cities} />
      {cities.length > 0 && <details className="city-coverage-details">
        <summary>Browse cities with reports</summary>
        <ul className="town-city-directory">
          {cities.map(city => <li key={city.slug}>
            <span><strong>{city.name}</strong><small>{city.reports} {city.reports === 1 ? "report" : "reports"} · {verifiedFixRate(city)}% verified fixed</small></span>
            <Link className="secondary" to={`/town-commons/${city.slug}`} aria-label={`Open city: ${city.name}`}>Open city</Link>
          </li>)}
        </ul>
      </details>}
      {issues.length > 0 && <details className="city-coverage-details" open={showReports} onToggle={(event) => setShowReports(event.currentTarget.open)}>
        <summary>Browse published reports</summary>
        {showReports && <IssueList issues={issues} />}
      </details>}
    </> : <p role="status">Loading published reports…</p>}
  </section>;
}
function PlacePage({selectTown,view}:{selectTown:(slug:string)=>void;view?:string}) {
  useUsageEvent("town_view");
  const { slug } = useParams();
  const [params] = useSearchParams();
  const [p, P] = useState<Place | null>(null),
    [issues, I] = useState<Issue[]>([]),
    [error, E] = useState(""),
    [loading, B] = useState(true),
    [status, S] = useState("all"),
    [cat, C] = useState("all"),
    [requested, R] = useState(false);
  const [reportsComplete, setReportsComplete] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    B(true);
    E("");
    P(null);
    S("all");
    C("all");
    R(false);
    (async () => {
      const { data, error } = await supabase
        .from("municipalities")
        .select(
          "id,name,slug,county,municipality_type,source_version,imported_at,government_form,boundary,coverage(*)",
        )
        .eq("slug", slug)
        .abortSignal(request.signal)
        .maybeSingle();
      if (request.signal.aborted) return;
      if (error || !data) {
        E(error ? "Could not load this community." : "Community not found.");
        B(false);
        return;
      }
      selectTown(data.slug);
      P({ ...data, coverage: data.coverage as unknown as Coverage });
      const { issues, incomplete } = await publishedIssues(request.signal, data.id);
      if (!request.signal.aborted) {
        I(issues);
        setReportsComplete(!incomplete);
        if (incomplete) E(incompleteReports);
        B(false);
      }
    })();
    return () => request.abort();
  }, [slug]);
  if (loading)
    return (
      <section className="page" role="status">
        Loading community…
      </section>
    );
  if (!p)
    return (
      <section className="page">
        <ErrorNotice error={error} />
        <Search />
      </section>
    );
  const filteredIssues = issues.filter(i =>
    (status === "all" || (status === "open" ? i.maintenance_status !== "verified_fixed" : i.maintenance_status === status)) &&
    (cat === "all" || reportType(i.category).id === cat)
  );
  const fixed = issues.filter(i => i.maintenance_status === "verified_fixed").length;
  return (
    <section className="page town-commons">
      {params.get("neighborhood") && <p>{msg("Showing town-wide reports for")} {params.get("neighborhood")}.</p>}
      <ErrorNotice error={error} />
      {view!=="streets"&&<TownShell fixed={fixed} government={p.government_form} key={p.id} name={p.name} id={p.id} slug={p.slug} view={view} count={reportsComplete ? issues.length : null}/>}
      {view==="streets" && <><h1><Link to={"/town-commons/"+p.slug}>{p.name}</Link> · {t("streets")}</h1>
      <CityMap name={p.name} state={placeStateName(p.slug)} boundary={p.boundary} issues={filteredIssues}
        summary={<CitySnapshot name={p.name} state={placeStateName(p.slug)} reports={issues.length} fixed={fixed} profile><TownIndexStatus key={p.slug} slug={p.slug} compact /></CitySnapshot>} />
      <TownIndexStatus key={p.slug} slug={p.slug} />
      <TownOutcomeMetrics key={p.slug} town={p.slug} />
      <TownVerifiedPlaces key={p.slug} slug={p.slug} />
      <Link className="secondary" to={`/town-commons/${p.slug}/assess?town=${encodeURIComponent(p.name)}`}>Assess a public space</Link>
      <div className="section-head">
        <h2>The public record</h2>
        <Link to="/report" className="button">
          Quick Report ↗
        </Link>
      </div>
      <div className="filters">
        <label>
          Status
          <select value={status} onChange={(e) => S(e.target.value)}>
            <option value="all">All statuses</option>
            <option value="open">Open</option>
            <option value="verified_fixed">Verified fixed</option>
          </select>
        </label>
        <label>
          Category
          <select value={cat} onChange={(e) => C(e.target.value)}>
            <option value="all">All categories</option>
            {[...new Set(issues.map(issue=>reportType(issue.category).id))].map((c) => (
              <option key={c} value={c}>{reportType(c).label}</option>
            ))}
          </select>
        </label>
      </div>
      {!reportsComplete && issues.length === 0 ? <p role="status">Published reports are unavailable.</p> : issues.length === 0 ? (
        <div className="empty">
          <h3>No Common reports yet</h3>
          <p>
            This is a directory profile. GIS review and agency routing may not
            yet be available.
          </p>
        </div>
      ) : (
        filteredIssues.length ? <IssueList issues={filteredIssues} />
          : <p className="notice">No published cases match these filters.</p>
      )}
      <details className="city-coverage-details"><summary>Reporting coverage &amp; data sources</summary><CoveragePanel coverage={p.coverage} />
      <p className="muted">
        {placeState(p.slug) === "MA" ? "MassGIS" : "U.S. Census Bureau TIGERweb"} directory imported{" "}
        {new Date(p.imported_at).toLocaleDateString()}. Boundary source version:{" "}
        {new Date(p.source_version).toLocaleDateString()}. Directory coverage
        does not verify maintenance responsibility.
      </p>
      </details>
      {!p.coverage?.public_reporting_enabled && (
        <button
          className="secondary"
          disabled={requested}
          onClick={async () => {
            try {
              await api("coverage-request", { municipality_id: p.id });
              R(true);
            } catch (e) {
              E((e as Error).message);
            }
          }}
        >
          {requested
            ? "Coverage interest recorded"
            : "Request reporting coverage"}
        </button>
      )}
      <p>
        <Link to="/methodology">Sources and methodology →</Link>
      </p>
      </>}
    </section>
  );
}
function IssueList({ issues }: { issues: Issue[] }) {
  const photos = usePublicReportPhotos(issues);
  return <div className="public-issue-list">
    {issues.map(issue => <IssueCard key={issue.id} issue={issue} photo={photos[issue.public_id]} />)}
  </div>;
}
function IssueCard({ issue: i, photo }: { issue: Issue; photo?: string }) {
  return (
    <article className="issue-card public-issue-card">
      <div className="public-issue-content">
        {photo && <img className="public-issue-thumbnail" src={photo} alt={`Report photo for ${i.title}`} loading="lazy" decoding="async" />}
        <div>
          <span className="eyebrow"><ReportIcon id={i.category} />{reportType(i.category).label}</span>
          <h3><Link to={`/issues/${i.public_id}`}>{i.title}</Link></h3>
          <p>{i.public_location}</p>
          {i.public_note && <p className="public-issue-note">{i.public_note}</p>}
        </div>
      </div>
      <div>
        <strong>
          {ageLabel(
            i.first_reported_at,
            i.maintenance_status === "verified_fixed"
              ? i.verified_fixed_at
              : null,
          )}
        </strong>
        <p>
          {i.agency_status === "closed"
            ? "Agency closed — not yet verified"
            : i.maintenance_status.replaceAll("_", " ")}
        </p>
      </div>
      <ReportActions publicId={i.public_id} />
    </article>
  );
}
type Draft = {
  place_type?: string;
  lat: string;
  lng: string;
  place_label: string;
  note: string;
  category: string;
  file: File | null;
  idempotency_key: string;
};
const newDraft = (): Draft => ({
  place_type: "",
  lat: "",
  lng: "",
  place_label: "",
  note: "",
  category: categories[0],
  file: null,
  idempotency_key: crypto.randomUUID(),
});
function ReportPage({ session }: { session: Session | null }) {
  useUsageEvent("report_started");
  const [reportParams] = useSearchParams();
  const presetCategory = reportParams.get("category") || "";
  const presetPlaceType = reportParams.get("place_type") || "";
  const [step, S] = useState(session ? 1 : 0),
    [draft, D] = useState<Draft>(newDraft),
    [ready, V] = useState(false),
    [error, E] = useState(""),
    [busy, B] = useState(false),
    [emergency, H] = useState<boolean | null>(null),
    [receipt, R] = useState<{ id: string; token: string; published: boolean } | null>(null),
    [preview, P] = useState(""),
    [address, A] = useState(""),
    [found, F] = useState<{ label: string; lat: number; lng: number }[]>([]);
  const [locating, setLocating] = useState(false);
  const [locationAccuracy, setLocationAccuracy] = useState<number | null>(null);
  const [devicePoint, setDevicePoint] = useState<[number, number] | null>(null);
  const [editingReview, setEditingReview] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const reportHeading = useRef<HTMLHeadingElement>(null);
  const reportScreen = useScreenTransition<HTMLElement>(step === 1 ? `location-${emergency === false}` : String(step), ready);
  const locationRequest = useRef(0);
  const locationAsked = useRef(false);
  useEffect(() => () => { ++locationRequest.current; }, []);
  useEffect(() => {
    if (step !== 1) { ++locationRequest.current; setLocating(false); }
  }, [step]);
  useEffect(() => {
    if (!ready || step === 0) return;
    reportHeading.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [ready, step]);
  const navigate = useNavigate();
  useEffect(() => {
    get<Draft>("common-draft").then((d) => {
      setNoteOpen(Boolean(d?.note));
      D({ ...(d || newDraft()),
        ...((Object.hasOwn(legacyTypes,presetCategory) || reportTypeIds.has(presetCategory)) ? { category: presetCategory } : {}),
        ...(publicPlaceTypes.includes(presetPlaceType) ? { place_type: presetPlaceType } : {}),
      });
      V(true);
    });
  }, []);
  useEffect(() => {
    if (ready) set("common-draft", draft).catch(() => {});
  }, [draft, ready]);
  useEffect(() => {
    if (!draft.file) {
      P("");
      return;
    }
    const url = URL.createObjectURL(draft.file);
    P(url);
    return () => URL.revokeObjectURL(url);
  }, [draft.file]);
  useEffect(() => {
    if (session && step === 0) S(1);
  }, [session]);
  const update = (v: Partial<Draft>) => {
    if (v.lat !== undefined || v.lng !== undefined) {
      ++locationRequest.current;
      setLocating(false);
      setLocationAccuracy(null);
    }
    D((d) => ({ ...d, ...v }));
  };
  const point: [number, number] = [
    draft.lat !== "" && validPoint(Number(draft.lat), Number(draft.lng)) ? Number(draft.lat) : 42.36,
    draft.lng !== "" && validPoint(Number(draft.lat), Number(draft.lng)) ? Number(draft.lng) : -71.06,
  ];
  const selected =
    draft.lat !== "" &&
    draft.lng !== "" &&
    validPoint(Number(draft.lat), Number(draft.lng));
  const awayFromDevice = selected && devicePoint !== null &&
    (point[0].toFixed(6) !== devicePoint[0].toFixed(6) ||
      point[1].toFixed(6) !== devicePoint[1].toFixed(6));
  const locationLabel = reportPlaceLabel(
    draft.place_label.trim() || `Map pin: ${point[0].toFixed(6)}, ${point[1].toFixed(6)}`,
    draft.place_type,
  );
  const goToStep = (next: number) => {
    E("");
    if (next !== 3) setAcceptedTerms(false);
    S(next);
  };
  const editReport = (next: number) => {
    setEditingReview(true);
    goToStep(next);
  };
  const finishStep = () => {
    if (step === 2 && emergencyText(draft.note)) {
      H(true);
      goToStep(1);
      return;
    }
    goToStep(editingReview ? 3 : step + 1);
    setEditingReview(false);
  };
  async function choosePhoto(file?: File) {
    if (!file) return;
    try {
      await validatePhoto(file);
      update({ file });
      E("");
    } catch (error) {
      E((error as Error).message);
    }
  }
  async function locate() {
    E("");
    locationAsked.current = true;
    const request = ++locationRequest.current;
    setLocating(true);
    setLocationAccuracy(null);
    navigator.geolocation
      ? navigator.geolocation.getCurrentPosition(
          (p) => {
            if (request !== locationRequest.current) return;
            setDevicePoint([p.coords.latitude, p.coords.longitude]);
            D(d => ({ ...d,
              lat: String(p.coords.latitude),
              lng: String(p.coords.longitude),
            }));
            setLocationAccuracy(p.coords.accuracy);
            setLocating(false);
          },
          (error) => {
            if (request !== locationRequest.current) return;
            E(
              error.code === 1
                ? "Location access is blocked. Allow location for this site in your browser settings, then tap Use my location. You can also enter coordinates below."
                : error.code === 3
                  ? "Your device took too long to find its location. Try again outdoors or enter coordinates below."
                  : "Your device could not determine its location. Turn on device location services and try again, or enter coordinates below.",
            );
            setLocating(false);
          },
          { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
        )
      : (E("Device location is unavailable in this browser. Enter coordinates below."), setLocating(false));
  }
  async function submit() {
    if (!acceptedTerms) return;
    B(true);
    E("");
    try {
      if (!draft.file) throw Error("A photo is required.");
      if (locationLabel.length > 200) throw Error("Shorten the location description so it fits with the selected place type.");
      if (emergencyText(draft.note)) {
        H(true);
        S(1);
        return;
      }
      await validatePhoto(draft.file);
      const response = await api<{
        id: string;
        token: string;
        upload_token?: string;
        path?: string;
        status: string;
      }>("intake", {
        ...draft,
        place_label: locationLabel,
        file: undefined,
        lat: Number(draft.lat),
        lng: Number(draft.lng),
        mime: draft.file.type,
        bytes: draft.file.size,
      });
      await set("common-pending-receipt", {
        id: response.id,
        token: response.token,
      });
      const publish = () => api<{ status: string }>("finalize", {
        id: response.id, token: response.token, publish: true, public_details: true,
        accepted_terms: true, photo_use_acknowledged: true,
      });
      let status = response.status;
      if (response.status === "awaiting_upload") {
        const { error } = await supabase.storage
          .from("originals")
          .uploadToSignedUrl(
            response.path!,
            response.upload_token!,
            draft.file,
            { contentType: draft.file.type },
          );
        if (error) {
          try {
            status = (await publish()).status;
          } catch {
            throw Error(
              "Upload failed. Your draft is saved on this device; retry submission.",
            );
          }
        } else {
          status = (await publish()).status;
        }
      } else if (response.status === "under_review") {
        status = (await publish()).status;
      }
      if (status !== "accepted" && status !== "under_review") throw Error("Your report could not be submitted. Please retry.");
      R({ id: response.id, token: response.token, published: status === "accepted" });
      await del("common-draft");
      await del("common-pending-receipt");
      S(4);
    } catch (e) {
      E((e as Error).message);
    } finally {
      B(false);
    }
  }
  if (!ready)
    return <section className="page narrow report-flow">Loading saved draft…</section>;
  if (step === 0)
    return (
      <section ref={reportScreen} className="page narrow report-flow report-entry">
        <div className="eyebrow">QUICK REPORT</div>
        <h1>Report a local issue</h1>
        <p>
          Pin the spot, add a photo, and put the issue on the public map.
        </p>
        <button className="button wide report-next" onClick={() => S(1)}>
          Continue as guest
        </button>
        <Link className="secondary wide" to="/auth">
          Sign in or create an account
        </Link>
        <p className="muted">
          The issue location, photo, and notes will be public. Your account and contact information stay private.
        </p>
      </section>
    );
  if (step === 4 && receipt) {
    const url = `${location.origin}${location.pathname}#/track/${receipt.id}/${receipt.token}`;
    return (
      <section ref={reportScreen} className="page narrow report-flow report-receipt">
        <div className="receipt-success">
          <span className="receipt-check" aria-hidden="true">✓</span>
          <div className="eyebrow">REPORT SUBMITTED</div>
          <h1 ref={reportHeading} tabIndex={-1}>Thanks for looking out for your community.</h1>
          <p>You helped bring a local issue to light.</p>
        </div>
        <p className="receipt-next">{receipt.published ? "Your report is on the public map." : "Your report is awaiting review. Use your private tracking link for updates."}</p>
        {session ? (
          <Link className="button wide report-next" to="/my-reports">
            View in My reports →
          </Link>
        ) : (
          <>
            <Link
              className="button wide report-next"
              to={`/track/${receipt.id}/${receipt.token}`}
            >
              Track my report
            </Link>
            <Link
              className="secondary wide"
              to={`/auth?claim=${receipt.id}`}
              onClick={() =>
                sessionStorage.setItem("common-claim", JSON.stringify(receipt))
              }
            >
              Save this report to an account
            </Link>
          </>
        )}
        <Link className="secondary wide" to="/town-commons">See the public map</Link><Link to="/town-commons">{msg("Follow a town for updates")} →</Link>
        <details className="notice receipt-tracking">
          <summary>Copy or save your private tracking link</summary>
          <p>
            Anyone with this link can view private receipt status. It is not a
            public issue link. Claiming the report revokes guest access.
          </p>
          <input
            aria-label="Private tracking link"
            value={url}
            readOnly
            onFocus={(e) => e.target.select()}
          />
          <button
            className="secondary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url);
                E("");
                setCopyStatus("Tracking link copied.");
              } catch {
                setCopyStatus("");
                E("Select and copy the link manually.");
              }
            }}
          >
            Copy tracking link
          </button>
          <p role="status">{copyStatus}</p>
        </details>
        <ErrorNotice error={error} />
      </section>
    );
  }
  return (
    <section ref={reportScreen} className="page narrow report-flow report-wizard">
      <ol className="report-steps" aria-label={`Step ${step} of 3`}>
        {["Location", "Details", "Publish"].map((label, index) =>
          <li key={label} aria-current={step === index + 1 ? "step" : undefined}>
            <span aria-hidden="true">{step > index + 1 ? "✓" : index + 1}</span>{label}
          </li>
        )}
      </ol>
      <ErrorNotice error={error} />
      {step === 1 && (
        <>
          <h1 ref={reportHeading} tabIndex={-1}>{emergency === false ? "Where’s the issue?" : "Is there an immediate emergency?"}</h1>
          {emergency === false ? <div className="report-safety-summary"><span>No immediate emergency</span><button type="button" className="inline-button" onClick={() => H(null)}>Change</button></div> : <div className="notice report-safety">
            <p>
              For a fire, injury, downed wire, or other immediate danger, contact 911 or the emergency utility.
              Stay in a safe public place.
            </p>
            <div className="actions">
              <button
                className="secondary"
                onClick={() => { H(true); ++locationRequest.current; setLocating(false); }}
              >
                Yes / unsure
              </button>
              <button
                className="button"
                onClick={() => { H(false); if (!selected && !locationAsked.current) void locate(); }}
              >
                No immediate emergency
              </button>
            </div>
          </div>}
          {emergency === true ? (
            <div className="notice error" role="alert">
              Common does not dispatch emergency help. Move to a safe location
              and contact emergency services. Photo collection is paused.
            </div>
          ) : emergency === false ? (
            <>
              <div className="device-location-card">

                {locationAccuracy === null && !locating && (
                  <button className="secondary" onClick={locate} disabled={busy}>Use my location</button>
                )}
                <p role="status" aria-live="polite">
                  {locating ? "Allow location access to position the pin…" : locationAccuracy !== null
                    ? `Using your current location · estimated accuracy within ${Math.round(locationAccuracy)} meters.`
                    : awayFromDevice ? "Using the new pin location."
                    : selected ? "Using the pin location." : "Drag the pin to the issue or use manual location below."}
                </p>
                {awayFromDevice && (
                  <label className="check">
                    <input type="checkbox" checked disabled />
                    Issue is away from my current location
                  </label>
                )}
              </div>
              <GoogleReportMap
                point={point}
                onChange={(p) =>
                  update({
                    lat: p[0].toFixed(6),
                    lng: p[1].toFixed(6),
                  })
                }
              />
              <details className="report-location-options"><summary>Manual location &amp; place details</summary>
              <form
                className="address-search"
                onSubmit={async (e) => {
                  e.preventDefault();
                  B(true);
                  E("");
                  try {
                    F(await api("geocode", { q: address }));
                  } catch (e) {
                    E((e as Error).message);
                  }
                  B(false);
                }}
              >
                <label>
                  Or find an address / public place
                  <input
                    value={address}
                    onChange={(e) => A(e.target.value)}
                    placeholder="Street address, city, state"
                  />
                </label>
                <button
                  className="secondary"
                  disabled={busy || address.length < 3}
                >
                  Find location
                </button>
              </form>
              {found.map((r, i) => (
                <button
                  className="location-result"
                  key={i}
                  onClick={() => {
                    update({
                      lat: String(r.lat),
                      lng: String(r.lng),
                      place_label: r.label,
                    });
                    F([]);
                  }}
                >
                  {r.label}
                </button>
              ))}
              <div className="coordinate-fields">
                <label>
                  Latitude
                  <input
                    inputMode="decimal"
                    value={draft.lat}
                    onChange={(e) =>
                      update({ lat: e.target.value })
                    }
                  />
                </label>
                <label>
                  Longitude
                  <input
                    inputMode="decimal"
                    value={draft.lng}
                    onChange={(e) =>
                      update({ lng: e.target.value })
                    }
                  />
                </label>
              </div>
              <label>
                Public place type
                <select value={draft.place_type || ""} onChange={e => update({ place_type: e.target.value })}>
                  <option value="">Choose a place type (optional)</option>
                  {publicPlaceTypes.map(type => <option key={type}>{type}</option>)}
                </select>
              </label>
              <p className="muted">The pin marks the issue’s public location.</p>
              <label>
                Location description (optional)
                <input
                  maxLength={200 - (draft.place_type ? draft.place_type.length + 3 : 0)}
                  value={draft.place_label}
                  onChange={(e) => update({ place_label: e.target.value })}
                  placeholder="For example: sidewalk beside the library"
                />
              </label>
              </details>
            </>
          ) : null}
        </>
      )}
      {step === 2 && (
        <>
          <h1 ref={reportHeading} tabIndex={-1}>Add a photo and category</h1>
          <p>Show the issue from a safe spot. Avoid faces, plates, and private homes.</p>
          <div className="report-photo-field">
            {preview && (
              <div className="report-photo-selected">
                <img src={preview} alt="Report photo preview" />
                <div><strong>Photo added</strong><small>{draft.file?.name}</small></div>
              </div>
            )}
            <div className="report-photo-buttons">
              <label className={preview ? "secondary" : "button"}>
                {preview ? "Retake photo" : "Take a photo"}
                <input
                  className="file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  onChange={(e) => {
                    const file = e.currentTarget.files?.[0];
                    e.currentTarget.value = "";
                    void choosePhoto(file);
                  }}
                />
              </label>
              <label className="secondary">
                {preview ? "Replace from library" : "Choose from library"}
                <input
                  className="file"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const file = e.currentTarget.files?.[0];
                    e.currentTarget.value = "";
                    void choosePhoto(file);
                  }}
                />
              </label>
            </div>
            <small>Required · JPEG, PNG or WebP · up to 10 MB</small>
          </div>
          <ReportTypePicker value={draft.category} onChange={category=>update({category})} />
          {["sinkhole","fallen_tree","exposed_utility_equipment","flooding","suspected_public_water_leak","broken_traffic_signal"].includes(reportType(draft.category).id) &&
            <p className="notice">Common is not monitored for emergencies. Call 911 for immediate danger. For other urgent hazards, contact the responsible utility or public agency.</p>}
          <details className="report-disclosure" open={noteOpen} onToggle={(event) => setNoteOpen(event.currentTarget.open)}>
            <summary>Add a public note <span>(optional)</span></summary>
            <p>Describe the issue. Leave out names, contact details, and other personal information.</p>
            <label>
              Note
              <textarea
                value={draft.note}
                maxLength={500}
                rows={3}
                onChange={(e) => update({ note: e.target.value })}
                aria-describedby="report-note-count"
              />
            </label>
            <small id="report-note-count">{draft.note.length} / 500 characters</small>
          </details>
          {(draft.category === "Stinging insects / nests" || draft.category === "Other non-emergency safety hazard") && (
            <p className="notice">Keep a safe distance. Report a nest only if it affects safe use of a public place. For immediate danger or a severe allergic reaction, call 911.</p>
          )}
          {emergencyText(draft.note) && (
            <p className="notice error" role="alert">This may be an emergency. Stay clear of the hazard and contact emergency services.</p>
          )}
          <NearbyCases key={draft.category} lat={Number(draft.lat)} lng={Number(draft.lng)} category={draft.category} description={draft.note} />
        </>
      )}
      {step === 3 && (
        <>
          <h1 ref={reportHeading} tabIndex={-1}>Publish your report</h1>
          <p>Check your details before submitting for review. Approved details can appear on the public report and town page.</p>
          <div className="report-review-card">
            <h2>On the public map</h2>
            <dl>
              <div>
                <dt>Location</dt>
                <dd>{locationLabel}</dd>
                <dd><button className="inline-button" disabled={busy} onClick={() => editReport(1)} aria-label="Edit location">Edit</button></dd>
              </div>
              <div>
                <dt>Category</dt>
                <dd>{reportType(draft.category).label}</dd>
                <dd><button className="inline-button" disabled={busy} onClick={() => editReport(2)} aria-label="Edit category">Edit</button></dd>
              </div>
              <div>
                <dt>Note</dt>
                <dd>{draft.note || "No note added"}</dd>
                <dd><button className="inline-button" disabled={busy} onClick={() => { setNoteOpen(true); editReport(2); }} aria-label="Edit note">Edit</button></dd>
              </div>
            </dl>
          </div>
          <div className="report-review-card">
            <h2>Public photo</h2>
            <dl><div>
              <dt>Photo</dt>
              <dd>{preview && <img className="report-review-photo" src={preview} alt="Report photo preview" />}</dd>
              <dd><button className="inline-button" disabled={busy} onClick={() => editReport(2)} aria-label="Edit photo">Edit</button></dd>
            </div></dl>
          </div>
          <div className="report-acknowledgement">
            <label className="check">
              <input type="checkbox" aria-describedby="report-public-privacy" checked={acceptedTerms} onChange={(event) => setAcceptedTerms(event.currentTarget.checked)} required disabled={busy} />
              <span>I agree to Common’s Terms of Service and consent to publishing my photo and any description on Common. Common may also include the photo in a town cleanliness report.</span>
            </label>
            <p id="report-public-privacy" className="report-review-terms">
              The approximate issue location, photo, and any description will be public. Common keeps your account and contact information private. Leave out names, faces, license plates, and anything else that could identify you or anyone else.
            </p>
            <p className="report-review-terms">
              <Link to="/terms" target="_blank" rel="noopener noreferrer">Terms of Service</Link>
              <span aria-hidden="true"> · </span>
              <Link to="/privacy" target="_blank" rel="noopener noreferrer">Privacy notice</Link>
            </p>
          </div>
        </>
      )}
      <details className="report-draft-tools">
        <summary>Draft options</summary>
        <p>Saved on this device.</p>
        <button type="button" className="inline-button" disabled={busy} onClick={() => navigate("/")}>Save draft and leave</button>
        <button
          type="button"
          className="inline-button"
          disabled={busy}
          onClick={() => {
            ++locationRequest.current;
            locationAsked.current = false;
            setLocating(false);
            setDevicePoint(null);
            setLocationAccuracy(null);
            setEditingReview(false);
            setNoteOpen(false);
            A("");
            F([]);
            H(null);
            D(newDraft());
            goToStep(session ? 1 : 0);
          }}
        >
          Discard draft
        </button>
      </details>
      {(step > 1 || emergency === false) && (
        <div className="report-actions">
          {step > 1 && <button className="secondary" disabled={busy} onClick={() => goToStep(step - 1)}>Back</button>}
          <button
            className="button report-next"
            disabled={busy || (step === 1 && !selected) || (step === 2 && !draft.file) || (step === 3 && !acceptedTerms)}
            onClick={step === 3 ? submit : finishStep}
          >
            {step === 3 ? (busy ? "Publishing…" : "Publish report")
              : editingReview ? "Save and return to publish"
              : step === 1 ? "Continue to photo" : "Continue to publish"}
          </button>
        </div>
      )}
    </section>
  );
}
function AuthPage({ session }: { session: Session | null }) {
  const [email, E] = useState("");
  const [name, setName] = useState("");
  const [password, P] = useState("");
  const [params] = useSearchParams();
  const requestedReturn = params.get("return");
  const returnPath = requestedReturn && /^\/(?:issues\/[\da-f-]+(?:\?action=(?:fixed|still-there|follow))?|my-reports|challenges)$/i.test(requestedReturn)
    ? requestedReturn : null;
  const referral = params.get("ref");
  const [mode, M] = useState<"signin" | "signup" | "forgot">(referral ? "signup" : "signin");
  const [message, N] = useState("");
  const [error, X] = useState("");
  const [busy, B] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    if (!session) return;
    let live = true;
    (async () => {
      try {
        const claim = sessionStorage.getItem("common-claim");
        if (claim) {
          await api("claim", JSON.parse(claim));
          sessionStorage.removeItem("common-claim");
        }
        const draft = await get("common-draft");
        if (live)
          navigate(claim ? "/my-reports" : returnPath ?? (draft ? "/report" : "/"), {
            replace: true,
          });
      } catch (e) {
        if (live) X((e as Error).message);
      }
    })();
    return () => {
      live = false;
    };
  }, [session, returnPath]);
  return <section className="page narrow">
    <h1>{mode === "signup" ? "Create your Common account" : mode === "forgot" ? "Reset your password" : "Sign in to Common"}</h1>
    <ErrorNotice error={error} />
    {message && <p role="status">{message}</p>}
    {!session && <form onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      B(true);
      X("");
      N("");
      try {
        const address = email.trim();
        const redirectTo = new URL("/", location.origin).href;
        if (mode === "forgot") {
          const { error } = await supabase.auth.resetPasswordForEmail(address, { redirectTo });
          if (error) X("Could not send password reset instructions. Try again.");
          else N("If that address has an account, check your email for reset instructions.");
        } else if (mode === "signup") {
          if (!name.trim()) {
            X("Enter the name you want Common to show.");
            return;
          }
          const { data, error } = await supabase.auth.signUp({
            email: address, password, options: { emailRedirectTo: redirectTo, data: { display_name: name.trim(), ...(referral ? { common_referral: referral } : {}) } },
          });
          if (error) X("Could not create the account. Check your email and password or try signing in.");
          else if (!data.session) N("Check your email to confirm your account, then sign in.");
        } else {
          const { error } = await supabase.auth.signInWithPassword({ email: address, password });
          if (error) X("Could not sign in. Check your email and password, or reset your password.");
        }
      } finally { B(false); }
    }}>
      {mode === "signup" && <label>Display name<input autoComplete="name" value={name} onChange={event => setName(event.currentTarget.value)} maxLength={60} required /></label>}
      <label>Email address<input type="email" autoComplete="email" value={email} onChange={event => E(event.currentTarget.value)} required /></label>
      {mode !== "forgot" && <label>Password<input type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={event => P(event.currentTarget.value)} minLength={mode === "signup" ? 12 : undefined} required /></label>}
      <button type="submit" disabled={busy}>{mode === "signup" ? "Create account" : mode === "forgot" ? "Send reset instructions" : "Sign in"}</button>
    </form>}
    {!session && <div className="filters">
      {mode !== "signin" && <button type="button" className="secondary" onClick={() => { M("signin"); X(""); N(""); P(""); }}>Back to sign in</button>}
      {mode === "signin" && <>
        <button type="button" className="secondary" onClick={() => { M("signup"); X(""); N(""); P(""); }}>Create an account</button>
        <button type="button" className="secondary" onClick={() => { M("forgot"); X(""); N(""); P(""); }}>Forgot password?</button>
      </>}
    </div>}
    <Link to="/report">Continue to Quick Report</Link>
  </section>;
}

function UpdatePassword({ session }: { session: Session | null }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  return <section className="page narrow">
    <h1>Choose a new password</h1>
    <ErrorNotice error={error} />
    {session ? <form onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      setBusy(true);
      setError("");
      try {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) setError("Could not update your password. Request a new reset link and try again.");
        else navigate("/auth/member", { replace: true });
      } finally { setBusy(false); }
    }}>
      <label>New password<input type="password" autoComplete="new-password" minLength={12} required value={password} onChange={event => setPassword(event.currentTarget.value)} /></label>
      <button type="submit" disabled={busy}>Save password</button>
    </form> : <p>Use the reset link in your email to choose a new password. <Link to="/auth/member">Return to sign in</Link></p>}
  </section>;
}
function MyReports({ session }: { session: Session | null }) {
  const [reports, R] = useState<Report[]>([]),
    [error, E] = useState(""),
    [query, Q] = useState(""),
    [filter, F] = useState("all"),
    [loading, B] = useState(true);
  useEffect(() => {
    if (!session) {
      B(false);
      return;
    }
    let live = true;
    api<Report[]>("my-reports")
      .then((r) => {
        if (live) R(r);
      })
      .catch((e) => { if (live) E(e.message); })
      .finally(() => { if (live) B(false); });
    return () => {
      live = false;
    };
  }, [session]);
  if (!session)
    return (
      <section className="page narrow">
        <h1>Your reports.</h1>
        <p>Sign in to see reports you submitted or securely claimed.</p>
        <Link className="button" to="/auth">
          Sign in →
        </Link>
      </section>
    );
  return (
    <section className="page">
      <div className="eyebrow">YOUR PRIVATE VIEW</div>
      <h1>My reports.</h1>
      <PersonalFootprint key={session.user.id} />

      <div className="filters">
        <label>
          Search your reports
          <input value={query} onChange={(e) => Q(e.target.value)} />
        </label>
        <label>
          Status
          <select value={filter} onChange={(e) => F(e.target.value)}>
            <option value="all">All</option>
            <option value="under_review">Under review</option>
            <option value="accepted">Published</option>
            <option value="rejected">Rejected</option>
          </select>
        </label>
      </div>
      <ErrorNotice error={error} />
      {loading ? (
        <p>Loading reports…</p>
      ) : reports.length === 0 ? (
        <div className="empty">
          <h3>No saved reports yet</h3>
          <Link to="/report">Start a Quick Report →</Link>
        </div>
      ) : (
        reports
          .filter(
            (r) =>
              (filter === "all" || filter === r.status) &&
              `${r.category} ${r.place_label}`
                .toLowerCase()
                .includes(query.toLowerCase()),
          )
          .map((r) => (
            <div className="issue-card" key={r.id}>
              <div>
                <h3><ReportIcon id={r.category} /> {reportType(r.category).label}</h3>
                <p>{r.place_label}</p>
                <small>{new Date(r.created_at).toLocaleString()}</small>
              </div>
              <div>
                <span className="badge">{r.status === "accepted" ? "Published" : r.status.replaceAll("_", " ")}</span>
                <p>Agency routing not confirmed</p>
                <Link to={`/my-reports/${r.id}`}>View private receipt →</Link>
              </div>
            </div>
          ))
      )}
      <FollowedIssues key={"issues"+session.user.id} />
      <FollowedPlaces key={"places"+session.user.id} />
      <Watchlist uid={session.user.id}/>
      <CivicAlerts uid={session.user.id}/>
      <details className="city-coverage-details">
        <summary>Community activity</summary>
        <MemberReferral key={session.user.id} />
      </details>
    </section>
  );
}
function TrackPage({ owner = false }: { owner?: boolean }) {
  const { id, token } = useParams();
  const [report, R] = useState<Report | null>(null),
    [error, E] = useState(""),
    [loading, B] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [shareRequested, setShareRequested] = useState(false);
  useEffect(() => {
    api<Report>(owner ? "owner-receipt" : "track", { id, token })
      .then(R)
      .catch((e) => E(e.message))
      .finally(() => B(false));
  }, [id, token, owner]);
  async function shareDetails() {
    setSharing(true);
    E("");
    try {
      const { public_case, review_requested } = await api<Pick<Report, "public_case"> & {review_requested?:boolean}>("share-details", { id, token, photo_use_acknowledged: true });
      R(current => current && { ...current, public_case });
      if(review_requested)setShareRequested(true);
    } catch (error) {
      E((error as Error).message);
    } finally {
      setSharing(false);
    }
  }
  return (
    <section className="page narrow">
      <div className="eyebrow">PRIVATE REPORT STATUS</div>
      <h1>{report ? "Your observation." : "Receipt tracking."}</h1>
      <ErrorNotice error={error} />
      {loading ? (
        <p>Loading private receipt…</p>
      ) : (
        report && (
          <>
            <span className="badge">{report.status === "accepted" ? "Published" : report.status.replaceAll("_", " ")}</span>
            <h3><ReportIcon id={report.category} /> {reportType(report.category).label}</h3>
            <p>{report.place_label}</p>
            <p>Received {new Date(report.created_at).toLocaleString()}</p>
            <div className="notice">
              A submission receipt is not evidence of publication, agency
              delivery or independent verification.
            </div>
            {report.public_case && (
              <Link className="secondary wide" to={`/issues/${report.public_case.public_id}`}>View public report</Link>
            )}
            {shareRequested&&<p role="status">Your photo and description are awaiting review.</p>}
            {report.public_case?.geo_status === "reported_unverified" && !report.public_case.public_details && !shareRequested && (
              <details className="notice">
                <summary>Share this report’s photo and description</summary>
                <p>Common reviews your photo and description before publishing them. Check that they contain no identifying information.</p>
                <button className="button" type="button" disabled={sharing} onClick={shareDetails}>
                  {sharing ? "Submitting…" : "Request photo and description review"}
                </button>
              </details>
            )}
            {owner && id && <ReportCorrection submissionId={id} />}
            {!owner && (
              <>
                <Link
                  className="button wide"
                  to="/auth"
                  onClick={() =>
                    sessionStorage.setItem(
                      "common-claim",
                      JSON.stringify({ id, token }),
                    )
                  }
                >
                  Save this report to an account →
                </Link>
                <p>Claiming the report revokes this guest link.</p>
              </>
            )}
            <Link className="secondary wide" to="/">
              Finish →
            </Link>
          </>
        )
      )}
    </section>
  );
}
function IssuePage({ signedIn }: { signedIn: boolean }) {
  const { publicId } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const action = params.get("action");
  const [checkBusy, setCheckBusy] = useState(false);
  const [checkNote, setCheckNote] = useState("");
  const [checkPhoto, setCheckPhoto] = useState<File | null>(null);
  const [data, D] = useState<{
      issue: Issue & { town?: { slug: string; name: string } | null };
      events: {
        id: string;
        created_at: string;
        public_summary: string;
        evidence_type: string;
      }[];
      photos: string[];
      warning?: { observed_at: string } | null;
      needs_followup?: boolean;
    } | null>(null),
    [error, E] = useState(""),
    [notice, N] = useState("");
  useEffect(() => {
    let active = true;
    api<typeof data>("issue", { public_id: publicId })
      .then(result => { if (active) D(result); })
      .catch(async (error: Error) => {
        const { data } = await supabase.rpc("public_issue_merge_target", { p_source: publicId });
        if (!active) return;
        if (data && data !== publicId) navigate(`/issues/${data}`, { replace: true });
        else E(error.message);
      });
    return () => { active = false; };
  }, [publicId]);
  return (
    <section className="page narrow">
      <ErrorNotice error={error} />
      {data ? (
        <>
          <div className="eyebrow">THE PUBLIC RECORD</div>
          <h1>{data.issue.title}</h1>
          <p>{data.issue.public_location}</p>
          {data.warning && <p className="notice"><strong>Reviewed safety concern.</strong> Last documented {new Date(data.warning.observed_at).toLocaleDateString()}. Stay clear of the hazard. Call 911 if there is immediate danger.</p>}
          {data.needs_followup && <p className="notice"><strong>Needs follow-up.</strong> If you are nearby and can check from a safe public spot, submit an independent observation below.</p>}
          {data.photos.map((url, i) => (
            <img
              className="photo-preview"
              src={url}
              alt={`Report photo ${i + 1}`}
              key={url}
            />
          ))}
          {data.issue.public_note && (
            <section aria-label="Report note">
              <h2>Report note</h2>
              <p style={{whiteSpace: "pre-wrap", overflowWrap: "anywhere"}}>{data.issue.public_note}</p>
            </section>
          )}
          <h2>
            {ageLabel(
              data.issue.first_reported_at,
              data.issue.maintenance_status === "verified_fixed"
                ? data.issue.verified_fixed_at
                : null,
            )}
          </h2>
          <p>
            Maintenance: {data.issue.maintenance_status.replaceAll("_", " ")} ·
            Agency:{" "}
            {data.issue.agency_status === "closed"
              ? "Agency closed — not yet verified"
              : data.issue.agency_status}{" "}
            · Verification: {data.issue.verification_status} · Delivery:{" "}
            {data.issue.routing_delivery_status}
          </p>
          {data.issue.reopened_at && (
            <p>
              Reopened {new Date(data.issue.reopened_at).toLocaleString()}.
              Original first report retained.
            </p>
          )}
          <h2>Case history</h2>
          <ol className="timeline">
            {data.events.map((e) => (
              <li key={e.id}>
                <time>{new Date(e.created_at).toLocaleString()}</time>
                <p>{e.public_summary}</p>
                <small>Evidence: {e.evidence_type}</small>
              </li>
            ))}
          </ol>
          {publicId && <IssueAuthorityContacts key={publicId} publicId={publicId} />}
          {publicId && <IssueFollow key={publicId} publicId={publicId} signedIn={signedIn} />}
          {publicId && data.issue.town && <p><Link to={`/town-commons/${data.issue.town.slug}/assess?town=${encodeURIComponent(data.issue.town.name)}&issue=${encodeURIComponent(publicId)}`}>Add a linked assessment</Link></p>}
          <h2>{action === "fixed" ? "Mark as fixed" : action === "still-there" ? "Confirm this issue is still there" : "Check this report"}</h2>
          <p>
            Common reviews independent checks before it updates the report’s maintenance status.
          </p>
          {!signedIn ? <p><Link to={`/auth/member?${new URLSearchParams({ return: `/issues/${publicId}${action === "fixed" || action === "still-there" ? `?action=${action}` : ""}` })}`}>Sign in to submit a check</Link> or submit your observation as a guest below.</p> : null}
          <label>Observation note for the reviewer (optional)<textarea value={checkNote} onChange={event => setCheckNote(event.target.value)} maxLength={500} disabled={checkBusy || Boolean(notice)} /></label>
          <label>Recent photo for the reviewer (optional)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => setCheckPhoto(event.target.files?.[0] ?? null)} disabled={checkBusy || Boolean(notice)} /></label>
          <p>Only add a photo if you can take it safely. Avoid faces, license plates, and private property.</p>
          <div className="actions">
            {[true, false].map((answer) => (
              <button
                className="secondary"
                key={String(answer)}
                disabled={checkBusy || Boolean(notice)}
                onClick={async () => {
                  if (checkBusy) return;
                  setCheckBusy(true);
                  E("");
                  try {
                    const check = { public_id: publicId, answer, note: checkNote.trim() };
                    if (checkPhoto && publicId) {
                      await validatePhoto(checkPhoto);
                      const form = new FormData();
                      form.set("action", "community-check");
                      form.set("public_id", publicId);
                      form.set("answer", String(answer));
                      form.set("note", check.note);
                      form.set("photo", checkPhoto);
                      await api("community-check", form);
                    } else await api("community-check", check);
                    N(
                      "Your check is pending evidence review. The case status has not changed.",
                    );
                  } catch (e) {
                    E((e as Error).message);
                  } finally { setCheckBusy(false); }
                }}
              >
                {answer ? "Mark as fixed" : "Still there"}
              </button>
            ))}
          </div>
          <p role="status">{notice}</p>
          <p className="notice">
            Stay safe. Do not enter roads or approach electrical hazards to
            collect evidence.
          </p>
        </>
      ) : (
        !error && <p>Loading published issue…</p>
      )}
    </section>
  );
}
const policies: Record<string, { title: string; paragraphs: string[] }> = {
  ...trust,
  methodology: {
    title: "Evidence before conclusions.",
    paragraphs: [
      "Common maps reports about shared public infrastructure. Directory boundaries establish a municipality. Maintenance responsibility requires separate verification.",
      "New reports can publish an approximate issue location and a category. With your consent, Common can publish your photo and description after review. Account details stay private.",
      "Agency delivery, acknowledgment, closure and independent verification are separate events. A single community answer is evidence for review, not a resolution.",
      t("method"),
      msg("The proposed overall score gives equal weight to Streets and Follow-through. Both must be available. No missing document counts as a failure."),
      msg("Follow-through uses decisions and delivery (30%), timeliness (20%), transparency (20%), fiscal stewardship (20%) and responsiveness (10%). Missing optional measures are left out and the other weights are scaled up."),
      msg("We need 30 mature items, three bodies, a year of records and 70% meeting coverage. A rank needs 60 items, all measures and approved methods. Peers share a government form and population band. Boston and Cambridge have no peer rank."),
      msg("December 17, 2026 · Proposed first version. Council items mature at 365 days. Town Meeting items have 548 days to allow for less frequent sessions. A completed or rejected item counts immediately."),
      "Streets uses published issues from the past 365 days and older open issues. It weights issues fixed (45%), open issue age (25%), reported issue burden (20%), and spending context (10%). Missing population or comparable spending uses a neutral score of 50 for the affected component.",
      "Early means 1–9 reports, preliminary means 10–29, and developing coverage means 30 or more. These labels describe reporting coverage. The Index grades observed maintenance and cannot assess safety or overall government performance.",
      "Municipality boundaries: MassGIS, Massachusetts Municipalities with Generalized Coast, official hosted layer. Original CRS EPSG:26986; imported in EPSG:4326. Invalid source polygons are repaired only with recorded reasons and operations. New Jersey and North Carolina boundaries come from the U.S. Census Bureau’s TIGERweb service. Alias results appear only after a source-supported import.",
    ],
  },
  privacy: {
    title: "What Common makes public.",
    paragraphs: [
      "Common can publish the approximate issue location and category. With your consent, Common can publish your photo and description after review. Common removes embedded personal metadata from public photo copies. Leave identifying information out of photos and descriptions. Your account details and private tracking link stay private.",
      "With your acknowledgement, Common may use a copy of the photo in a report to the town about its cleanliness or in a public forum. Public use must protect the identity of the submitter and anyone else. Leave out faces, license plates, names, and other identifying details.",
      "Photos and notes from reports submitted under the previous privacy notice become public only if the submitter chooses to share them.",
      "Unsent drafts, including photos, are stored on your device using IndexedDB so sign-in does not lose your work. Use Discard draft on the report page to remove them. Shared devices may retain drafts until discarded.",
      "Guest receipt links are bearer credentials. Keep them private; claiming a report with an authenticated account revokes guest access. There is no third-party analytics or advertising in this application. Google Maps receives map requests and the displayed map location when the Quick Report map is loaded. OpenStreetMap receives tile requests on city issue maps.",
      "Private/rejected submissions are scheduled for retention review at 90 days. Automated deletion and a staffed privacy contact must be configured before public launch; expiration alone is not deletion. Do not submit sensitive personal data.",
    ],
  },
  terms: {
    title: "A constructive public record.",
    paragraphs: [
      "Common is for shared public assets, not allegations about neighbors or individual public employees. Submit only photos you have the right to provide, taken safely.",
      "Do not submit identifying allegations, private household imagery, abusive content or emergencies.",
      "Common is not an emergency service, an official municipal reporting system, or a guarantee of agency delivery. This is a prelaunch beta; service availability varies by jurisdiction.",
      "These draft operational terms require owner review before public launch.",
    ],
  },
  safety: {
    title: "Your safety comes first.",
    paragraphs: [
      "For immediate danger, fire, injury or downed power lines, move to safety and call 911 or the appropriate emergency utility. Common does not dispatch help.",
      "Never enter a road, trespass, approach live wires or confront anyone to document a problem. A photo is never worth taking a risk.",
      "Avoid faces, license plates and identifying private details. Photograph only the public condition from a safe place.",
    ],
  },
  accessibility: {
    title: "A public record for everyone.",
    paragraphs: [
      "Common targets WCAG 2.2 AA. Location search supports keyboard navigation; issue coordinates can be edited without dragging the map, and photo selection supports camera or library.",
      "Geolocation is optional. Quick Report requests device location after you choose No immediate emergency, or when you choose Use my location. Manual address search and coordinate entry remain available.",
      "Automated checks do not replace testing with assistive technology. iOS VoiceOver, Android TalkBack and full WCAG 2.2 AA review remain required before launch.",
    ],
  },
};
function PolicyPage({ kind }: { kind: string }) {
  const p = policies[kind];
  return (
    <section className="page narrow prose">
      <div className="eyebrow">COMMON / {kind.toUpperCase()}</div>
      <h1>{msg(p.title)}</h1>
      {p.paragraphs.map((t) => (
        <p key={t}>{msg(t)}</p>
      ))}
      {kind in trust && <div className="filters"><Link to="/support">{msg("Contact Common")}</Link><Link to="/corrections">{msg("Corrections log")}</Link><Link to="/methodology">{msg("Methodology")}</Link></div>}
      {kind === "methodology" && (
        <p>
          <a href="https://www.mass.gov/info-details/massgis-data-municipalities">
            MassGIS municipal boundary metadata ↗
          </a>
        </p>
      )}
    </section>
  );
}
export default function App() {
  const [session, S] = useState<Session | null>(null),
    [authReady, A] = useState(false),
    [authError, E] = useState("");
  const [town,selectTown] = useState(()=>{try{return localStorage.getItem("common.town")||""}catch{return ""}});
  useEffect(()=>{if(town) try{localStorage.setItem("common.town",town)}catch{}},[town]);
  const route = useLocation();
  useEffect(()=>{
    if(town||!session?.user.id)return;
    const abort=new AbortController();
    void supabase.from("civic_follows").select("municipality_id,municipalities(slug)").eq("member_id",session.user.id)
    .eq("kind","town").order("label").limit(1).abortSignal(abort.signal).maybeSingle().then(({data})=>{
      const followed=data?.municipalities as unknown as {slug?:string}|null;
      if(!abort.signal.aborted&&followed?.slug)selectTown(followed.slug);
    });
    return ()=>abort.abort();
  },[town,session?.user.id]);
  const pageScreen = useScreenTransition<HTMLElement>(route.pathname, authReady && route.pathname !== "/report");
  const navigate = useNavigate();
  useEffect(() => {
    let live = true;
    let isRecovery = false;
    const init = async () => {
      const code = new URLSearchParams(location.search).get("code");
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) E(error.message);
        history.replaceState(null, "", location.pathname);
        navigate(isRecovery ? "/auth/reset-password" : "/auth/callback", { replace: true });
      }
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (live) {
        S(session);
        A(true);
      }
    };
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") isRecovery = true;
      if (live) S(session);
    });
    const initialize = window.setTimeout(() => { void init(); }, 0);
    return () => {
      live = false;
      window.clearTimeout(initialize);
      subscription.unsubscribe();
    };
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    const privateRoute = /^\/(track|assessment-receipt|my-reports|report|auth|account|admin)/.test(
      route.pathname,
    );
    let meta = document.querySelector('meta[name="robots"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "robots");
      document.head.appendChild(meta);
    }
    meta.setAttribute(
      "content",
      privateRoute ? "noindex,nofollow,noarchive" : "index,follow",
    );
    document.title = route.pathname.startsWith("/town-commons")
      ? "Town directory | Common"
      : "common — Public spaces. Public record.";
  }, [route.pathname]);
  return (
    <div className={route.pathname === "/report" ? "report-shell" : undefined}>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <header className="shared-header">
        <div className="header-left"><Link className="wordmark" to="/" aria-label="Common home"><img src={import.meta.env.BASE_URL + "brand/common-mark.png"} alt=""/>common.</Link></div>
        <Link className="switch-town" to="/search">{town ? town.split(/-(?:ma|nc|nj)-/)[0].replaceAll("-"," ") : msg("Find town")} ▾</Link>
        <TownNav slug={town}/>
        {session ? <AccountMenu key={session.user.id + route.pathname} user={session.user} /> :
          authReady && <Link className="header-account header-login" to="/auth">Log in</Link>}
      </header>
      <main id="main" ref={pageScreen}>
        <ErrorNotice error={authError} />
        {authReady ? (
          <Routes>
            <Route path="/" element={route.search.includes("section=")?<ApprovedHome/>:town && !route.search ? <Navigate replace to={"/town-commons/"+town}/> : <Home session={session} />} />
            {(["threads","numbers","streets","stalled","year"] as const).map(view=><Route key={view} path={"/town-commons/:slug/"+view} element={<PlacePage selectTown={selectTown} view={view}/>}/>)}
            {(["threads","numbers"] as const).map(view=><Route key={view} path={"/"+view} element={<section className="page"><h1>{t(view)}</h1><p>{t("choose")}</p><Search /><Directory view={view}/></section>}/>)}
            <Route path="/streets-guide" element={<ApprovedHome/>}/>
            <Route path="/search" element={<SearchPage />} />
            <Route path="/bot" element={<section className="page narrow"><h1>{t("bot")}</h1>
              <p>CommonBot/0.1 (+https://ourcommon.co/bot)</p><p>{t("botRules")}</p><p>{t("botPrivacy")}</p>
              <Link to="/support">{t("botContact")}</Link></section>}/>
            <Route path="/civic/items/:id" element={<CivicRecord/>}/>
            <Route path="/civic/threads/:slug" element={<CivicRecord/>}/>
            <Route path="/corrections" element={<Corrections/>}/>
            <Route path="/civic/index/:id" element={<FollowThrough/>}/>
            <Route path="/civic/recap/:id" element={<PublicationPage/>}/>
            <Route path="/civic/explain/:id" element={<PublicationPage/>}/>
            <Route path="/support" element={<Support />} />
            <Route path="/town-commons" element={<TownCommonsPage />} />
            <Route path="/leaderboard" element={<Navigate to="/town-commons" replace />} />
            <Route path="/challenges" element={<Navigate to="/my-reports" replace />} />
            <Route path="/town-commons/:slug" element={<PlacePage selectTown={selectTown} />} />
            <Route path="/town-commons/:slug/assess" element={<SpaceAssessment key={route.pathname} signedIn={!!session} />} />
            <Route path="/places/:slug" element={<PlacePage selectTown={selectTown} />} />
            <Route path="/public-places/:id" element={<PublicPlaceProfile key={route.pathname + session?.user.id} signedIn={!!session} />} />
            <Route path="/report" element={<ReportPage key={route.key} session={session} />} />
            <Route path="/auth" element={session ? <Navigate to="/" replace /> : <AccountEntry />} />
            <Route path="/account" element={session ? <MemberAccount key={session.user.id} user={session.user} /> : <Navigate to="/auth" replace />} />
            <Route path="/auth/member" element={<AuthPage session={session} />} />
            <Route path="/auth/reset-password" element={<UpdatePassword session={session} />} />
            <Route
              path="/auth/callback"
              element={<AuthPage session={session} />}
            />
            <Route
              path="/my-reports"
              element={session ? <MyReports key={session.user.id} session={session} /> : <Navigate to="/auth" replace />}
            />
            <Route path="/my-reports/:id" element={<TrackPage owner />} />
            <Route path="/track/:id/:token" element={<TrackPage />} />
            <Route path="/assessment-receipt/:id/:token" element={<AssessmentReceipt key={route.pathname} signedIn={!!session} />} />
            <Route path="/issues/:publicId" element={<IssuePage key={route.pathname} signedIn={!!session} />} />
            {Object.keys(policies).map((k) => (
              <Route key={k} path={`/${k}`} element={<PolicyPage kind={k} />} />
            ))}
            <Route
              path="/admin/*"
              element={<a className="button" href="/admin/">Open Common admin</a>}
            />
            <Route
              path="*"
              element={
                <section className="page">
                  <h1>Page not found.</h1>
                  <Link to="/">Return home →</Link>
                </section>
              }
            />
          </Routes>
        ) : (
          <section className="page" role="status">
            Loading Common…
          </section>
        )}
      </main>
      {route.pathname !== "/report" && <div className="guide-links">
        <Link to="/streets-guide?section=how">How it works</Link>
        <Link to="/streets-guide?section=issues">Public reports</Link>
        {!session && <Link to="/my-reports">My Reports</Link>}
      </div>}
      {route.pathname !== "/report" && (
      <footer>
        <div className="footer-top">
          <Link className="wordmark" to="/">
            <img src={`${import.meta.env.BASE_URL}brand/common-mark.png`} alt="" />common.
          </Link>
          <p>
            Public spaces.
            <br />
            Public record.
          </p>
          <Link className="textlink" to="/report">
            Notice something? ↗
          </Link>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Common · openbeta.net</span>
          <div>
            <Link to="/town-commons">{msg("See how your town ranks")}</Link><Link to={session?"/my-reports":"/auth/member?return=%2Fmy-reports"}>{msg("My footprint")}</Link>
            <Link to="/how-we-work">{msg("How we work")}</Link><Link to="/about">{msg("About")}</Link><Link to="/contact">{msg("Town clerks")}</Link><Link to="/corrections">{msg("Corrections")}</Link>
            <Link to="/bot">{t("bot")}</Link>
            {["methodology", "privacy", "terms", "accessibility", "safety", "support"].map(
              (k) => (
                <Link key={k} to={`/${k}`}>
                  {k[0].toUpperCase() + k.slice(1)}
                </Link>
              ),
            )}
          </div>
        </div>
        <small>
          Not an emergency service. Coverage and agency routing vary by
          jurisdiction.
        </small>
      </footer>
      )}
      {route.pathname !== "/" && !route.pathname.startsWith("/report") && !route.pathname.startsWith("/auth") && (
        <Link className="mobile-report button" to="/report">
          Quick Report ↗
        </Link>
      )}
    </div>
  );
}
