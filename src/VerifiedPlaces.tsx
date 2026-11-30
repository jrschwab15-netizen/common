import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { supabase } from "./lib";
import CleanupEvidence from "./CleanupEvidence";

type PlaceLink = { id: string; name: string; place_type: string };
type VerifiedPlace = PlaceLink & {
  town: string; town_slug: string; latitude: number; longitude: number;
  official_source: string; source_version: string; reviewed_at: string; last_observed: string | null; observations: number | null;
};

export function TownVerifiedPlaces({ slug }: { slug: string }) {
  const [places, setPlaces] = useState<PlaceLink[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void supabase.rpc("municipality_verified_places", { p_town: slug }).then(({ data, error }) => {
      if (!active) return;
      if (error) setError(true);
      else setPlaces(data);
    });
    return () => { active = false; };
  }, [slug]);
  return <section className="city-statistics">
    <h2>Verified public places</h2>
    {error ? <p role="alert">Verified public places could not be loaded.</p> : !places ? <p role="status">Loading public places…</p>
      : places.length === 0 ? <p>No official public place profiles have been approved for this town.</p>
      : <ul>{places.map(place => <li key={place.id}><Link to={`/public-places/${place.id}`}>{place.name}</Link> · {place.place_type}</li>)}</ul>}
  </section>;
}

export default function PublicPlaceProfile({ signedIn }: { signedIn: boolean }) {
  const { id } = useParams();
  const [place, setPlace] = useState<VerifiedPlace | null | undefined>(undefined);
  const [error, setError] = useState("");
  const [following, setFollowing] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void supabase.rpc("verified_place_profile", { p_id: id }).maybeSingle().then(({ data, error }) => {
      if (!active) return;
      if (error) setError("The public place profile could not be loaded.");
      else setPlace(data as VerifiedPlace | null);
    });
    if (signedIn) void supabase.rpc("is_following_place", { p_place: id }).then(({ data, error }) => {
      if (active && !error) setFollowing(data);
    });
    return () => { active = false; };
  }, [id, signedIn]);

  async function toggleFollow() {
    if (!signedIn || following === null || busy) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("set_place_follow", { p_place: id, p_follow: !following });
      if (error) setError("Could not update this follow.");
      else setFollowing(data);
    } finally { setBusy(false); }
  }

  return <section className="page narrow">
    {error && <p role="alert">{error}</p>}
    {place === undefined && !error && <p role="status">Loading verified place…</p>}
    {place === null && <h1>Public place profile unavailable</h1>}
    {place && <>
      <Link to={`/town-commons/${place.town_slug}`}>{place.town}</Link>
      <h1>{place.name}</h1>
      <p>{place.place_type} · {place.town}</p>
      <p>{place.observations === null ? "Fewer than five reviewed sampling observations." : `${place.observations} reviewed sampling observations.`} {place.last_observed
        ? `Last observed ${new Date(place.last_observed).toLocaleDateString("en-US", { timeZone: "America/New_York" })}.`
        : place.observations === 0 ? "No reviewed sampling observations yet." : ""}</p>
      <p><a href={place.official_source} rel="noreferrer">Official source · {place.source_version}</a></p>
      <div className="filters">
        <a href={`https://www.openstreetmap.org/?mlat=${place.latitude}&mlon=${place.longitude}#map=17/${place.latitude}/${place.longitude}`} rel="noreferrer">View location map</a>
        <Link to={`/town-commons/${place.town_slug}/assess?town=${encodeURIComponent(place.town)}`}>Assess a public space</Link>
        <Link to="/report">Quick Report</Link>
        {signedIn && following !== null && <button type="button" disabled={busy} onClick={() => void toggleFollow()}>{following ? "Unfollow place" : "Follow place"}</button>}
      </div>
      <CleanupEvidence placeId={place.id} signedIn={signedIn} />
    </>}
  </section>;
}

export function FollowedPlaces() {
  const [places, setPlaces] = useState<{ id: string; name: string; town: string }[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void supabase.rpc("my_followed_places").then(({ data, error }) => {
      if (!active) return;
      if (error) setError(true);
      else setPlaces(data);
    });
    return () => { active = false; };
  }, []);
  return <section className="city-statistics">
    <h2>Followed public places</h2>
    {error ? <p role="alert">Followed places could not be loaded.</p> : !places ? <p role="status">Loading followed places…</p>
      : places.length === 0 ? <p>You are not following any public places.</p>
      : <ul>{places.map(place => <li key={place.id}><Link to={`/public-places/${place.id}`}>{place.name}</Link> · {place.town}</li>)}</ul>}
  </section>;
}
