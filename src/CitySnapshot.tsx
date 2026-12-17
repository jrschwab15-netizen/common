import {msg} from "./i18n";
import type { ReactNode } from "react";

export default function CitySnapshot({ name, state = "Massachusetts", reports, fixed, profile = false, children }: {
  name: string;
  state?: string;
  reports: number;
  fixed: number;
  profile?: boolean;
  children?: ReactNode;
}) {
  const Heading = "h3";
  const rating = reports ? `${Math.round(100 * fixed / reports)}%` : "—";
  return (
    <aside className="city-snapshot" aria-label={`${name} report summary`}>
      <div className="city-snapshot-logo">
        <img src={`${import.meta.env.BASE_URL}brand/common-map-pin.png`} alt="" />
      </div>
      <div className="city-snapshot-details">
        <p className="city-snapshot-label">{profile ? "Streets" : "City snapshot"}</p>
        <Heading>{name}, {state}</Heading>
        <dl className="city-snapshot-totals">
          <div><dt>Total reports</dt><dd>{reports}</dd></div>
          <div><dt>Open cases</dt><dd>{reports - fixed}</dd></div>
        </dl>
        {profile && children}
      </div>
      <div className="city-snapshot-rating" aria-label={reports ? `${rating} verified-fix rate` : "No published cases to rate yet"}>
        <strong>{rating}</strong>
        <span>{msg("Fixed and confirmed")}</span>
      </div>
      {!profile && children && <div className="city-snapshot-actions">{children}</div>}
    </aside>
  );
}
