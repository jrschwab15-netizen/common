import {evaluateGovernanceSnapshot,followThroughScore,timelinessScore,transparencyScore,fiscalScore,isMature,countable} from "../src/governance-index-scoring.ts";
// Pure projection from reviewed source rows. Coverage gates never multiply a score.
export function snapshot({items,coverage,form,transparency,fiscal,streets,review,asOf}){
 const meeting=form?.endsWith("_town_meeting")??false;
 const records=items.map(i=>{
   const events=i.civic_events.filter(e=>e.occurred_on<=asOf).sort((a,b)=>a.occurred_on.localeCompare(b.occurred_on));
   const date=(...kinds)=>events.find(e=>kinds.includes(e.kind))?.occurred_on;
   const last=events.at(-1);
   return {status:i.external_hold?"external_hold":last?.kind==="raised"?"proposed":last?.kind==="studied"?"under_study":last?.kind==="resume"?"in_progress":last?.kind??"unknown",
     raisedOn:i.proposed_on,lastActionOn:last?.occurred_on??i.proposed_on,dueOn:i.due_on,decidedOn:date("adopted","rejected","completed","withdrawn"),
     fundedOn:date("funded"),completedOn:date("completed"),significance:i.significance,hasPrimarySource:!!(i.data_source_id&&last?.document_id)};
 });
 const components={followThrough:followThroughScore(records,asOf,meeting),timeliness:timelinessScore(records,asOf,meeting),
   transparency:transparency?transparencyScore(transparency):null,fiscal:fiscal?fiscalScore(fiscal):null,responsiveness:streets?.resolution??null};
 const evidence={...review,matureItems:records.filter(i=>countable(i)&&isMature(i,asOf,meeting)).length,bodiesCovered:coverage.bodies,
   meetingCoverageShare:coverage.meetings?review.meetingCoverageShare??0:0,monthsOfSources:review.monthsOfSources??0};
 return {...evaluateGovernanceSnapshot(components,evidence),components,evidence,streets:streets?.score??null};
}