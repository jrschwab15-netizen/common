import {Link} from "react-router-dom";
import {msg} from "./i18n";
import {beta,cohort} from "./findTown";
import {useRows} from "./useRows";
import {Icon} from "./icons";
import {rules} from "./CivicRecord";
import "./civic-ui.css";

export function Directory({view}:{view:string}){
 const coverage=useRows<{slug:string;meetings:number}>("civic_coverage","","");
 return <div className="pilot-list">{cohort.map(town=>{
 const row=coverage?.rows.find(x=>x.slug===town.slug);
 return <Link key={town.slug} to={"/town-commons/"+town.slug+"/"+view}>{town.name}, MA <small>{row?row.meetings+" "+msg("meetings this past year"):msg("Coverage pending")}</small></Link>
 })}</div>
}

const KIND:Record<string,string>={boarding:"bd",onTrack:"ot",delayed:"dl",stalled:"st",landed:"ld",cancelled:"cn"};
const STATUSES=Object.entries(rules).map(([code,[label,why]])=>[KIND[code],label,why] as const);

function Chip({kind,children}:{kind:string;children:React.ReactNode}){return <span className={"cv-chip "+kind}>{children}</span>}

function SampleRecap(){
 return <div className="cv-card cv-stack" style={{gap:8}}>
  <div className="cv-row cv-xs"><span className="cv-muted">{msg("Select Board · Mon")}</span><span className="cv-b" style={{color:"#254fff"}}>{msg("Recap")}</span></div>
  <div className="cv-b">{msg("4 votes, $1.2M approved, 1 item newly stalled")}</div>
  <div className="cv-row cv-sm"><span>{msg("Paving contract, Oak St")}</span><b>5–0</b></div>
  <div className="cv-row cv-sm"><span>{msg("Library roof bid")}</span><b>4–1</b></div>
 </div>;
}

export function Welcome({children}:{children:React.ReactNode}){
 return <div className="cv cv-home">
 <div className="cv-wrap">
 <section className="cv-hero" aria-label={msg("Find your town")}>
  <div>
   <div className="cv-kicker">{msg("Free · Nonpartisan · 41 Greater Boston towns")}</div>
   <h1>{msg("See what your town is actually doing.")}</h1>
   <p className="cv-lede">{msg("Meeting votes, stalled projects and town spending, in plain English. Every line links to the public record.")}</p>
   <div className="cv-search welcome">{children}</div>
   <div className="cv-starts"><span className="cv-sm cv-muted">{msg("Start with:")}</span>
    {beta.map(t=><Link key={t.slug} to={"/town-commons/"+t.slug}>{t.name}</Link>)}
    <Link to="/threads">{msg("All 41 towns")}</Link></div>
  </div>
  <div className="cv-preview" aria-label={msg("Example from Elmford, a made-up sample town")}>
   <div className="p1">
    <div className="cv-dark cv-stack" style={{gap:6}}>
     <div className="cv-row"><span className="cv-xs cv-muted">{msg("Sample town · Elmford")}</span><Chip kind="pv">{msg("Provisional")}</Chip></div>
     <div className="cv-row" style={{alignItems:"flex-end"}}><div><div className="cv-xs cv-muted">{msg("Common Index")}</div><div className="cv-num" style={{fontSize:48,color:"#fff"}}>74</div></div>
     <div className="cv-xs cv-muted" style={{textAlign:"right"}}>{msg("Follow-through 68")}<br/>{msg("Streets B+")}</div></div>
    </div>
    <SampleRecap/>
   </div>
   <div className="p2 cv-card cv-stack" style={{gap:8}}>
    <div className="cv-row"><span className="cv-b cv-sm">{msg("Downtown sidewalk plan")}</span><Chip kind="st">{msg("Stalled")}</Chip></div>
    <div className="cv-xs cv-muted">{msg("No recorded action in 214 days")}</div>
    <div className="cv-bar"><i style={{width:"44%"}}/></div><div className="cv-xs cv-muted">{msg("4 of 9 steps done")}</div>
   </div>
  </div>
 </section>

 <section className="cv-strip" aria-label={msg("About the pilot")}>
  <div><div className="cv-xs cv-muted" style={{letterSpacing:1.4}}>{msg("THE PILOT")}</div><div style={{font:"700 20px Manrope,sans-serif",marginTop:6}}>{msg("Every town inside Route 95, tracked the same way.")}</div></div>
  <div><div className="cv-num">41</div><div className="cv-xs cv-muted">{msg("towns in the pilot")}</div></div>
  <div><div className="cv-num">4</div><div className="cv-xs cv-muted">{msg("towns getting recaps first")}</div></div>
  <div><div className="cv-num">100%</div><div className="cv-xs cv-muted">{msg("of lines linked to a source")}</div></div>
 </section>

 <section className="cv-section">
  <div className="cv-kicker">{msg("What you get")}</div>
  <h2 style={{marginTop:8}}>{msg("Your town, without reading 200 pages of minutes.")}</h2>
  <div className="cv-grid3" style={{marginTop:28}}>
   <div className="cv-card cv-feature"><span style={{color:"#254fff"}}><Icon name="doc" size={28}/></span><h3>{msg("What was decided")}</h3>
    <p className="cv-muted">{msg("A 60-second recap after every Select Board, Council and Town Meeting session. Votes, money and what changed.")}</p><SampleRecap/></div>
   <div className="cv-card cv-feature"><span style={{color:"#9a2f0c"}}><Icon name="clock" size={28}/></span><h3>{msg("What's stuck")}</h3>
    <p className="cv-muted">{msg("Promises and projects tracked like flights. When nothing happens for 180 days, it's marked stalled.")}</p>
    <div className="cv-card cv-stack">
     <div className="cv-row"><span className="cv-sm cv-b">{msg("School roof repair")}</span><Chip kind="ot">{msg("On track")}</Chip></div>
     <div className="cv-row"><span className="cv-sm cv-b">{msg("Downtown sidewalk plan")}</span><Chip kind="st">{msg("Stalled")}</Chip></div>
     <div className="cv-row"><span className="cv-sm cv-b">{msg("Article 12: zoning update")}</span><Chip kind="bd">{msg("Vote Apr 7")}</Chip></div>
     <div className="cv-row"><span className="cv-sm cv-b">{msg("Crosswalk, Elm St")}</span><Chip kind="ld">{msg("Landed")}</Chip></div>
    </div></div>
   <div className="cv-card cv-feature"><span style={{color:"#14532d"}}><Icon name="cash" size={28}/></span><h3>{msg("Where the money goes")}</h3>
    <p className="cv-muted">{msg("Tax rate, your average bill, the budget and reserves, from state records, compared to towns like yours.")}</p>
    <div className="cv-card cv-stack">
     <div className="cv-row cv-sm"><span>{msg("Avg. single-family tax bill")}</span><b>$12,840</b></div>
     <div className="cv-row cv-xs cv-muted"><span>Elmford</span><span>{msg("Similar towns")}</span></div>
     <div style={{display:"flex",gap:4}}><div className="cv-bar" style={{flex:1}}><i style={{width:"72%"}}/></div><div className="cv-bar" style={{flex:1}}><i style={{width:"61%",background:"#9aa8bd"}}/></div></div>
     <div className="cv-xs cv-muted">{msg("Source: MA Division of Local Services")}</div>
    </div></div>
  </div>
  <p className="cv-note" style={{marginTop:10}}>{msg("Examples use Elmford, a made-up sample town.")}</p>
 </section>

 <section className="cv-section">
  <div className="cv-shead"><div><div className="cv-kicker">{msg("How tracking works")}</div><h2 style={{marginTop:8}}>{msg("Every item has a status anyone can check.")}</h2></div>
   <p className="cv-muted" style={{maxWidth:380}}>{msg("Statuses come from fixed rules, not opinions. Each one says exactly what triggers it.")}</p></div>
  <div className="cv-status-grid">{STATUSES.map(([k,l,r])=><div key={k} className="cv-card cv-stack" style={{gap:8}}><Chip kind={k}>{msg(l)}</Chip><p className="cv-sm">{msg(r)}</p></div>)}</div>
 </section>

 <section className="cv-section cv-trust">
  <div className="cv-stack" style={{gap:12}}><div className="cv-kicker">{msg("How we stay neutral")}</div><h2 style={{fontSize:"clamp(28px,3.4vw,42px)",letterSpacing:"-.03em",lineHeight:1.1}}>{msg("No spin. No sides. Just the record.")}</h2>
   <p className="cv-muted" style={{fontSize:17}}>{msg("Common doesn't endorse, predict or editorialize. Same rules for every town, and officials can always respond.")}</p>
   <Link className="cv-b" to="/how-we-work">{msg("Read how we work")} →</Link></div>
  <div className="cv-grid2" style={{gap:16}}>{([["doc","Every line is sourced","Each sentence links to the minutes, agenda or video timestamp."],["shield","Same rules everywhere","Public method, fixed weights, dated changelog."],["reply","Officials can respond","Replies show next to the item, unedited."],["flag","Public corrections","Every fix is logged with a date."]] as const).map(([i,h,p])=>
   <div key={h} className="cv-card cv-stack" style={{padding:22,gap:8}}><span style={{color:"#254fff"}}><Icon name={i} size={24}/></span><h3 style={{fontSize:17}}>{msg(h)}</h3><p className="cv-sm cv-muted">{msg(p)}</p></div>)}</div>
 </section>

 <section className="cv-section">
  <div className="cv-follow">
   <div className="cv-stack" style={{gap:12}}><div className="cv-kicker">{msg("Stay in the loop")}</div>
    <h2 style={{fontSize:"clamp(26px,3vw,38px)",letterSpacing:"-.03em",lineHeight:1.1}}>{msg("Follow your town. We'll tell you when something moves.")}</h2>
    <p style={{fontSize:17,color:"#3d4655"}}>{msg("A short email after each meeting, plus alerts when a thread you follow gets a vote, a date or goes quiet.")}</p>
    <div className="cv-row" style={{justifyContent:"flex-start",flexWrap:"wrap"}}><Link className="cv-btn" to="/threads">{msg("Follow a town, free")}</Link></div></div>
   <div className="cv-card cv-stack" style={{padding:22,boxShadow:"0 20px 50px rgba(20,32,51,.12)"}}>
    <div className="cv-row cv-xs cv-muted"><span>{msg("Example email · Elmford")}</span><span>{msg("Tue 7:02 AM")}</span></div>
    <div className="cv-b" style={{fontSize:18}}>{msg("Oak St paving approved 5–0; sidewalk plan now stalled")}</div>
    <p className="cv-sm">{msg("Paving on Oak St approved 5–0. Library roof bid passed 4–1. The downtown sidewalk plan wasn't discussed and is now stalled.")}</p>
    <div className="cv-row" style={{justifyContent:"flex-start"}}><Chip kind="st">{msg("Stalled")}</Chip><Chip kind="ld">{msg("Landed")}</Chip></div>
   </div>
  </div>
 </section>

 <section className="cv-section">
  <div className="cv-card cv-street">
   <div className="cv-row" style={{justifyContent:"flex-start",gap:16}}><span className="cv-icon" style={{background:"#fff1ea",color:"#c2410c"}}><Icon name="pin" size={24}/></span>
   <div><h3 style={{fontSize:20}}>{msg("Spot a problem on your street?")}</h3><p className="cv-muted cv-sm">{msg("Report a pothole, broken light or overflowing bin with a photo. We'll track it until it's fixed.")}</p></div></div>
   <div className="cv-row" style={{gap:12}}><Link className="cv-link" to="/town-commons">{msg("Explore public reports")} →</Link><Link className="cv-btn2" to="/report">{msg("Report a street problem")}</Link></div>
  </div>
 </section>
 </div>
 </div>
}
