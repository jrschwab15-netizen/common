import { useState } from "react";
import { Link } from "react-router-dom";

export default function CommonIndex() {
  const [view, setView] = useState<"condition" | "participation">("condition");

  return <section className="city-statistics" aria-labelledby="common-index-title">
    <div className="city-statistics-heading">
      <div>
        <h2 id="common-index-title">Common Index</h2>
        <p>Compare public-space conditions and community participation across Massachusetts.</p>
      </div>
      <label>
        View
        <select value={view} onChange={event => setView(event.currentTarget.value === "participation" ? "participation" : "condition")}>
          <option value="condition">Condition</option>
          <option value="participation">Participation</option>
        </select>
      </label>
    </div>
    <div role="status">
      {view === "condition"
        ? <p>Not enough verified observations to rank towns yet. Help build a clearer picture of your community.</p>
        : <p>Participation rankings are unavailable. Rankings use distinct accepted contributions over 90 days and require at least 10 eligible contributors per town.</p>}
    </div>
    <Link to="/methodology">Read the methodology</Link>
  </section>;
}

export function TownIndexStatus() {
  return <section className="city-statistics" aria-labelledby="town-index-title">
    <h2 id="town-index-title">Common Index</h2>
    <dl className="city-statistics-totals">
      <div><dt>Condition</dt><dd>Insufficient data</dd></div>
      <div><dt>Participation rank</dt><dd>Unavailable</dd></div>
    </dl>
    <p>Condition scores require reviewed public-space observations and verified follow-up records.</p>
    <Link to="/methodology">Read the methodology</Link>
  </section>;
}
