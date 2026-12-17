import { describe, expect, it } from "vitest";
import {
  type CivicItem, evaluateGovernanceSnapshot, fiscalScore, followThroughScore, isStalled,
  timelinessScore, transparencyScore, weightedGovernanceScore,
} from "./governance-index-scoring";

const asOf = "2026-12-16";
const item = (overrides: Partial<CivicItem>): CivicItem => ({
  status: "proposed", raisedOn: "2025-06-01", lastActionOn: "2026-11-01",
  significance: 1, hasPrimarySource: true, ...overrides,
});

describe("Governance index draft", () => {
  it("flags open items with no action for 180 days as stalled, never decided ones", () => {
    expect(isStalled(item({ lastActionOn: "2026-06-19" }), asOf)).toBe(true);
    expect(isStalled(item({ lastActionOn: "2026-06-20" }), asOf)).toBe(false);
    expect(isStalled(item({ status: "rejected", lastActionOn: "2020-01-01" }), asOf)).toBe(false);
  });

  it("counts a rejection vote as a decision, not a failure", () => {
    const items = [
      item({ status: "rejected", decidedOn: "2026-03-01", lastActionOn: "2026-03-01" }),
      item({ status: "under_study", lastActionOn: "2026-01-01" }),
    ];
    expect(followThroughScore(items, asOf)).toBe(50);
  });

  it("ignores unsourced, disputed and outside-hold items", () => {
    const items = [
      item({ status: "completed", decidedOn: "2026-02-01", completedOn: "2026-09-01", lastActionOn: "2026-09-01" }),
      item({ status: "under_study", lastActionOn: "2025-12-01", hasPrimarySource: false }),
      item({ status: "external_hold", lastActionOn: "2025-12-01" }),
      item({ status: "disputed", lastActionOn: "2025-12-01" }),
    ];
    expect(followThroughScore(items, asOf)).toBe(100);
  });

  it("weights big items more than routine ones", () => {
    const items = [
      item({ status: "completed", significance: 3, decidedOn: "2026-01-01", lastActionOn: "2026-10-01" }),
      item({ status: "referred", significance: 1, lastActionOn: "2026-01-01" }),
    ];
    expect(followThroughScore(items, asOf)).toBe(75);
  });

  it("needs ten decisions before scoring timeliness", () => {
    const decided = Array.from({ length: 9 }, () =>
      item({ status: "completed", raisedOn: "2026-01-01", decidedOn: "2026-07-01", lastActionOn: "2026-07-01" }));
    const open = item({ status: "scheduled", lastActionOn: "2026-12-01" });
    expect(timelinessScore([...decided, open], asOf)).toBeNull();
    expect(timelinessScore([...decided, decided[0], open], asOf)).toBeCloseTo(0.5 * (100 * (730 - 181) / 640) + 50, 5);
  });

  it("requires two transparency measures with enough data", () => {
    expect(transparencyScore({ meetingsTracked: 11, minutesApprovedOnTime: 11, agendasPosted48h: 11, recordsRequestsLogged: 0, recordsAnsweredIn10Days: 0 })).toBeNull();
    expect(transparencyScore({ meetingsTracked: 20, minutesApprovedOnTime: 15, agendasPosted48h: 20, recordsRequestsLogged: 10, recordsAnsweredIn10Days: 5 })).toBeCloseTo(75, 5);
  });

  it("scores reserves against the peer range instead of rewarding hoarding", () => {
    const base = {
      freeCashPctOfBudget: 6, stabilizationPctOfBudget: 4, peerFreeCashRange: [3, 9] as [number, number],
      peerStabilizationRange: [2, 6] as [number, number], budgetVariancePct: 2, capitalProjectsDue: 0,
      capitalProjectsOnTime: 0, bondRating: "AAA",
    };
    expect(fiscalScore(base)).toBe(100);
    expect(fiscalScore({ ...base, freeCashPctOfBudget: 14 })).toBe(87.5);
  });

  it("keeps thin or unapproved snapshots out of the rankings", () => {
    const c = { followThrough: 80, timeliness: 70, transparency: 90, fiscal: 85, responsiveness: 60 };
    const e = { matureItems: 60, bodiesCovered: 3, monthsOfSources: 12, meetingCoverageShare: 0.7, methodologyApproved: true, peerGroupApproved: true };
    expect(weightedGovernanceScore(c)).toBe(79);
    expect(evaluateGovernanceSnapshot(c, e)).toEqual({ status: "RANKED", score: 79 });
    expect(evaluateGovernanceSnapshot(c, { ...e, matureItems: 29 })).toEqual({ status: "INSUFFICIENT_DATA", score: null });
    expect(evaluateGovernanceSnapshot({ ...c, transparency: null }, e)).toEqual({ status: "PARTIAL_DATA", score: null });
    expect(evaluateGovernanceSnapshot({ ...c, fiscal: null }, e).status).toBe("PROVISIONAL");
    expect(evaluateGovernanceSnapshot(c, { ...e, methodologyApproved: false })).toEqual({ status: "PROVISIONAL", score: null });
  });
});

it("allows a longer decision cycle for town meeting",()=>{const pool=[item({raisedOn:"2025-10-01",lastActionOn:"2025-10-01"})];expect(followThroughScore(pool,asOf,true)).toBeNull();expect(followThroughScore(pool,asOf,false)).toBe(0)});

it("excludes missing posting and approval dates from denominators",()=>{
 expect(transparencyScore({meetingsTracked:30,knownAgendaDates:12,knownApprovalDates:15,minutesApprovedOnTime:15,agendasPosted48h:12,recordsRequestsLogged:0,recordsAnsweredIn10Days:0})).toBe(100);
});
