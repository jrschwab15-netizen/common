import {msg} from "./i18n";
import { useState } from "react";
import { Link } from "react-router-dom";
import { verifiedFixRate, type MapCity } from "./map-data";

type Sort = "fix-rate" | "reports" | "litter";
type RankedCity = MapCity & { openLitter: number };

const rankLabels: Record<Sort, string> = {
  "fix-rate": msg("Fixed and confirmed"),
  reports: "Most reports",
  litter: "Fewest open litter cases",
};

function compare(left: RankedCity, right: RankedCity, sort: Sort) {
  if (sort === "reports") return right.reports - left.reports;
  if (sort === "litter") return left.openLitter - right.openLitter;
  return right.verified_fixed * left.reports - left.verified_fixed * right.reports;
}

export default function CityStatistics({ cities, openLitterByCity, litterComplete }: {
  cities: MapCity[];
  openLitterByCity: ReadonlyMap<string, number>;
  litterComplete: boolean;
}) {
  const [sort, setSort] = useState<Sort>("fix-rate");
  const totals = cities.reduce((total, city) => ({
    reports: total.reports + city.reports,
    fixed: total.fixed + city.verified_fixed,
  }), { reports: 0, fixed: 0 });
  const rows = cities.map(city => ({ ...city, openLitter: openLitterByCity.get(city.slug) || 0 }))
    .sort((left, right) => compare(left, right, sort) || left.name.localeCompare(right.name));
  let rank = 1;

  return <section className="city-statistics" aria-labelledby="city-statistics-title">
    <div className="city-statistics-heading">
      <div>
        <h2 id="city-statistics-title">City statistics</h2>
        <p>Compare cities with published Common reports.</p>
      </div>
      <label>
        Rank by
        <select value={sort} onChange={event => setSort(event.currentTarget.value as Sort)}>
          <option value="fix-rate">{rankLabels["fix-rate"]}</option>
          <option value="reports">{rankLabels.reports}</option>
          <option value="litter" disabled={!litterComplete}>{rankLabels.litter}</option>
        </select>
      </label>
    </div>

    <dl className="city-statistics-totals">
      <div><dt>Cities reporting</dt><dd>{cities.length}</dd></div>
      <div><dt>Published reports</dt><dd>{totals.reports}</dd></div>
      <div><dt>Open cases</dt><dd>{totals.reports - totals.fixed}</dd></div>
      <div><dt>Verified fixed</dt><dd>{totals.fixed}</dd></div>
    </dl>

    {rows.length ? <div className="city-rankings-scroll" role="region" aria-label="City rankings table" tabIndex={0}>
      <table className="city-rankings">
        <caption className="visually-hidden">City rankings by {rankLabels[sort].toLowerCase()}</caption>
        <thead><tr>
          <th scope="col">Rank</th>
          <th scope="col">City</th>
          <th scope="col" aria-sort={sort === "fix-rate" ? "descending" : undefined}>{msg("Fixed and confirmed")}</th>
          <th scope="col" aria-sort={sort === "reports" ? "descending" : undefined}>Reports</th>
          <th scope="col" aria-sort={sort === "litter" ? "ascending" : undefined}>Open litter &amp; dumping</th>
        </tr></thead>
        <tbody>
          {rows.map((city, index) => {
            if (index > 0 && compare(rows[index - 1], city, sort) !== 0) rank = index + 1;
            return <tr key={city.slug}>
              <td>{rank}</td>
              <th scope="row"><Link to={`/town-commons/${city.slug}`}>{city.name}</Link></th>
              <td><strong className="common-index-score">{verifiedFixRate(city)}</strong><span className="common-index-scale">%</span></td>
              <td>{city.reports}</td>
              <td>{litterComplete ? city.openLitter : "—"}</td>
            </tr>;
          })}
        </tbody>
      </table>
    </div> : <p>No cities have published reports yet.</p>}

    <details className="city-statistics-method">
      <summary>How the rankings work</summary>
      <p>The verified-fix rate is the share of published cases independently verified fixed. Small report totals can make this percentage change quickly.</p>
      <p>Open litter and dumping counts reflect reports submitted to Common. A cleanest-city ranking requires comparable street observations across cities.</p>
    </details>
  </section>;
}
