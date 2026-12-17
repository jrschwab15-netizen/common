import {it,expect} from "vitest";
// @ts-expect-error Node discovery runner has no TypeScript declarations.
import {policy,classify,platform,reports} from "../scripts/discover-municipal-sources.mjs";
it("combines robots rules and respects specific user agents and crawl delays",()=>{
  const rules=policy("User-agent: *\nDisallow: /\nUser-agent: CommonBot\nDisallow: /docs/*\nAllow: /docs/open$\nCrawl-delay: 4");
  expect(rules.delay).toBe(4000);
  expect(rules.allowed("/docs/open")).toBe(true);
  expect(rules.allowed("/docs/open/secret")).toBe(false);
  expect(policy("User-agent: *\nDisallow: /").allowed("/")).toBe(false);
});
it("extracts public records and ignores logins and script links",()=>{
  const text='<a href="/AgendaCenter">Agendas and minutes</a><a href="/login">Budget</a><a href="javascript:void(0)">Video archive</a>';
  const sources=classify({url:"https://example.invalid/",text});
  expect(sources.map((s:{kind:string})=>s.kind)).toEqual(["agendas","minutes"]);
  expect(sources[0].platform).toBe("civicplus_agendacenter");
  expect(platform("https://example.legistar.com")).toBe("legistar");
  expect(reports([{town:"Example",sources,gaps:["budget"]}])).toContain("https://example.invalid/AgendaCenter");
});

// @ts-expect-error Node staging helper
import {stagingTarget} from "../scripts/staging-target.mjs";
it("refuses production and ambiguous staging destinations",()=>{
 for(const url of [undefined,"https://mtllkwmmuqmipavnxqpd.supabase.co","https://abcdefghijklmnopqrst.supabase.co@other.test"])expect(()=>stagingTarget(url)).toThrow();
 expect(stagingTarget("https://abcdefghijklmnopqrst.supabase.co")).toBeTruthy();
});
