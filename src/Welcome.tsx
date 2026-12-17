import {Link} from "react-router-dom";
import {msg} from "./i18n";
import {beta,cohort} from "./findTown";
import {useRows} from "./useRows";
export function Directory({view}:{view:string}){
 const coverage=useRows<{slug:string;meetings:number}>("civic_coverage","","");
 return <div className="pilot-list">{cohort.map(town=>{
 const row=coverage?.rows.find(x=>x.slug===town.slug);
 return <Link key={town.slug} to={"/town-commons/"+town.slug+"/"+view}>{town.name}, MA <small>{row?row.meetings+" "+msg("meetings this past year"):msg("Coverage pending")}</small></Link>
 })}</div>
}
export function Welcome({children}:{children:React.ReactNode}){
 return <div className="welcome">
 <section aria-label={msg("Find your town")}>
 <div className="kicker">{msg("FREE · NONPARTISAN · 41 PILOT TOWNS")}</div>
 <h1>{msg("See what your town is actually doing.")}</h1>
 <p>{msg("Meeting votes, stalled projects and town spending, in plain English.")}</p>
 {children}
 <div className="beta">{beta.map(t=><Link key={t.slug} to={"/town-commons/"+t.slug}>{t.name}</Link>)}</div>
 </section>
 <aside><strong>{msg("Your town, without reading 200 pages of minutes.")}</strong><Link to="/town-commons">{msg("Explore public reports")} →</Link></aside>
 <small>{msg("Examples from Elmford, a fictional town")}</small>
 <div className="preview-grid">{[
 ["What was decided","A short recap of the last meeting.","Library roof bid","4 to 1"],
 ["What’s stuck","Projects with no action for 180 days.","Downtown sidewalk plan","Stalled"],
 ["Where the money goes","Taxes and budgets with sources.","Average single-family bill","$12,840"]
 ].map(([title,copy,item,value])=><article key={title}><h2>{msg(title)}</h2><p>{msg(copy)}</p><b>{msg(item)} <span>{msg(value)}</span></b></article>)}</div>
 <section className="trust-box"><h2>{msg("No spin. No sides. Just the record.")}</h2>
 <p>{msg("Every line links to its source. The same rules apply to every town. Officials can respond, and every correction is public.")}</p>
 <Link to="/how-we-work">{msg("How we work")} →</Link></section>
 <Link className="street-call" to="/report">{msg("Spot a problem on your street?")} <strong>{msg("Report it")} →</strong></Link>
 </div>
}
