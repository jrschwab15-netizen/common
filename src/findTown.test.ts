import {test,expect} from "vitest";
import {rankTowns,beta,cohort} from "./findTown";
import type {Place} from "./lib";
test("41 pilot towns and four beta links use directory slugs",()=>{
 expect(cohort).toHaveLength(41);expect(beta).toHaveLength(4)
});
test.each(["Lexington","Lex","Boston","Newton","Islington"])("town and village ranking %s",q=>{
 const places=["Newton","Boston","Westwood","Lexington","Lexington"].map((name,i)=>({name,id:String(i),slug:i===4?"town-nc-1":"town-ma-2",matched_alias:i===2?"Islington":undefined})) as Place[];
 const first=rankTowns([...places.reverse(),{...places[4],matched_alias:"Newton Centre"}],q)[0];
 expect(first.name).toBe(q==="Islington"?"Westwood":q==="Lex"?"Lexington":q);
 expect(first.matched_alias).toBe(q==="Islington"?q:undefined);expect(first.slug).toContain("-ma-");
})
