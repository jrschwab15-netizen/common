// Common Index: Governance (v0 draft). See docs/governance-index-methodology.md.
// Same publication rules as the conditions index: no score without enough evidence.

export type ItemStatus =
  | "proposed" | "referred" | "under_study" | "scheduled" | "adopted" | "funded" | "in_progress"
  | "completed" | "rejected" | "withdrawn" | "external_hold" | "disputed" | "unknown";

export type CivicItem = {
  status: ItemStatus;
  raisedOn: string;            // ISO date first raised
  lastActionOn: string;        // ISO date of last recorded event
  decidedOn?: string | null;   // ISO date of adoption, rejection or withdrawal vote
  fundedOn?: string | null;    // ISO date money was approved
  completedOn?: string | null; // ISO date delivered
  dueOn?: string | null;       // promised or planned completion date, if any
  significance: 1 | 2 | 3;     // 1 routine, 2 bylaw change or >= $100k, 3 Town Meeting article, >= $1M or adopted plan
  hasPrimarySource: boolean;
};

const DAY = 86_400_000;
const days = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY;
const clamp = (value: number) => Math.min(100, Math.max(0, value));
const linear = (value: number, best: number, worst: number) =>
  clamp(100 * (worst - value) / (worst - best));

export const STALL_DAYS = 180;
export const MATURE_DAYS = 365;

const OPEN: ItemStatus[] = ["proposed", "referred", "under_study", "scheduled", "adopted", "funded", "in_progress"];
const DECIDED: ItemStatus[] = ["completed", "rejected", "withdrawn"];

/** Items that count: sourced, not on an outside hold, not under dispute. */
export function countable(item: CivicItem) {
  return item.hasPrimarySource && !["external_hold", "disputed", "unknown"].includes(item.status);
}

export function isStalled(item: CivicItem, asOf: string, stallDays = STALL_DAYS) {
  return OPEN.includes(item.status) && days(item.lastActionOn, asOf) >= stallDays;
}

export function isMature(item: CivicItem, asOf: string, townMeeting=false) {
  return DECIDED.includes(item.status) || days(item.raisedOn, asOf) >= (townMeeting?548:MATURE_DAYS);
}

/** Recent years count more: last 12 months 1.0, prior year 0.75, the year before 0.5, older 0. */
export function recencyWeight(item: CivicItem, asOf: string) {
  const age = days(item.lastActionOn, asOf);
  return age < 365 ? 1 : age < 730 ? 0.75 : age < 1095 ? 0.5 : 0;
}

const weight = (item: CivicItem, asOf: string) => item.significance * recencyWeight(item, asOf);

/**
 * Follow-through, 0-100.
 * Decision rate (60%): of mature items, how many reached a decision (a "no" vote counts) instead of stalling.
 * Delivery rate (40%): of adopted or funded items, how many were actually completed instead of stalling.
 */
export function followThroughScore(items: CivicItem[], asOf: string, townMeeting=false) {
  const mature = items.filter(item => countable(item) && isMature(item, asOf,townMeeting));
  let decided = 0, notDecided = 0, delivered = 0, notDelivered = 0;
  for (const item of mature) {
    const w = weight(item, asOf);
    if (DECIDED.includes(item.status)) decided += w;
    else if (isStalled(item, asOf)) notDecided += w;
    if (item.fundedOn || item.status === "adopted" || item.status === "funded" || item.status === "in_progress" || item.completedOn) {
      if (item.status === "completed") delivered += w;
      else if (isStalled(item, asOf) || (item.dueOn && Date.parse(item.dueOn) < Date.parse(asOf))) notDelivered += w;
    }
  }
  const decisionRate = decided + notDecided > 0 ? 100 * decided / (decided + notDecided) : null;
  const deliveryRate = delivered + notDelivered > 0 ? 100 * delivered / (delivered + notDelivered) : null;
  if (decisionRate === null) return null;
  return deliveryRate === null ? decisionRate : 0.6 * decisionRate + 0.4 * deliveryRate;
}

const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/**
 * Timeliness, 0-100.
 * Speed (50%): median days from raised to decision; 100 at 90 days or less, 0 at 730 or more.
 * Not stuck (50%): share of open items that are not stalled.
 */
export function timelinessScore(items: CivicItem[], asOf: string,townMeeting=false) {
  const pool = items.filter(countable);
  const decisionDays = pool.filter(item => item.decidedOn).map(item => days(item.raisedOn, item.decidedOn!));
  const med = median(decisionDays);
  let open = 0, stalled = 0;
  for (const item of pool.filter(item => OPEN.includes(item.status))) {
    const w = weight(item, asOf);
    open += w;
    if (isStalled(item, asOf)) stalled += w;
  }
  if (med === null || decisionDays.length < 10 || open === 0) return null;
  return 0.5 * linear(med, townMeeting?365:90, townMeeting?1095:730) + 0.5 * clamp(100 * (1 - stalled / open));
}

export type TransparencyInputs = {
  meetingsTracked: number;
  knownAgendaDates?: number;
  knownApprovalDates?: number;
  minutesApprovedOnTime: number;   // within the next 3 meetings or 30 days, whichever is later (940 CMR 29.11)
  agendasPosted48h: number;        // notice posted at least 48 hours ahead, excluding weekends and holidays
  recordsRequestsLogged: number;
  recordsAnsweredIn10Days: number; // G.L. c. 66, § 10 initial response window
};

/** Transparency, 0-100: average of the measures with enough data. Needs at least two. */
export function transparencyScore(t: TransparencyInputs) {
  const parts: number[] = [];
  const approvals=t.knownApprovalDates??t.meetingsTracked;
  const agendas=t.knownAgendaDates??t.meetingsTracked;
  if(approvals>=12) parts.push(100*t.minutesApprovedOnTime/approvals);
  if(agendas>=12) parts.push(100*t.agendasPosted48h/agendas);
  if (t.recordsRequestsLogged >= 10) parts.push(100 * t.recordsAnsweredIn10Days / t.recordsRequestsLogged);
  return parts.length >= 2 ? parts.reduce((a, b) => a + b, 0) / parts.length : null;
}

export type FiscalInputs = {
  freeCashPctOfBudget: number | null;          // DLS Databank
  stabilizationPctOfBudget: number | null;     // DLS Databank
  peerFreeCashRange: [number, number] | null;  // peer group 25th-75th percentile
  peerStabilizationRange: [number, number] | null;
  budgetVariancePct: number | null;            // |actual - adopted| / adopted, general fund
  capitalProjectsDue: number;
  capitalProjectsOnTime: number;
  bondRating: string | null;                   // e.g. "AAA", "Aa1"
};

/** Inside the peer middle range scores 100; drops 10 points per point of distance outside it. */
function bandScore(value: number | null, range: [number, number] | null) {
  if (value === null || range === null) return null;
  const [low, high] = range;
  if (value >= low && value <= high) return 100;
  const distance = value < low ? low - value : value - high;
  return clamp(100 - 10 * distance);
}

const BOND_SCORES: Record<string, number> = {
  AAA: 100, Aaa: 100, "AA+": 92, Aa1: 92, AA: 85, Aa2: 85, "AA-": 78, Aa3: 78,
  "A+": 70, A1: 70, A: 62, A2: 62, "A-": 55, A3: 55,
};

/** Fiscal stewardship, 0-100: average of available measures. Needs at least three. */
export function fiscalScore(f: FiscalInputs) {
  const parts = [
    bandScore(f.freeCashPctOfBudget, f.peerFreeCashRange),
    bandScore(f.stabilizationPctOfBudget, f.peerStabilizationRange),
    f.budgetVariancePct === null ? null : linear(f.budgetVariancePct, 2, 15),
    f.capitalProjectsDue >= 5 ? 100 * f.capitalProjectsOnTime / f.capitalProjectsDue : null,
    f.bondRating ? BOND_SCORES[f.bondRating] ?? 40 : null,
  ].filter((value): value is number => value !== null);
  return parts.length >= 3 ? parts.reduce((a, b) => a + b, 0) / parts.length : null;
}

export type GovernanceComponents = {
  followThrough: number | null;
  timeliness: number | null;
  transparency: number | null;
  fiscal: number | null;
  responsiveness: number | null; // existing conditions-index "Issues fixed" component
};

export const GOVERNANCE_WEIGHTS = {
  followThrough: 30, timeliness: 20, transparency: 20, fiscal: 20, responsiveness: 10,
} as const;

const CORE: (keyof GovernanceComponents)[] = ["followThrough", "timeliness", "transparency"];

/** Weighted score. Core pillars are required; a missing optional pillar re-weights the rest. */
export function weightedGovernanceScore(c: GovernanceComponents) {
  if (CORE.some(key => c[key] === null)) return null;
  let sum = 0, total = 0;
  for (const [key, w] of Object.entries(GOVERNANCE_WEIGHTS) as [keyof GovernanceComponents, number][]) {
    const value = c[key];
    if (value === null) continue;
    if (!Number.isFinite(value) || value < 0 || value > 100) {
      throw new RangeError("Governance component scores must be between 0 and 100.");
    }
    sum += value * w;
    total += w;
  }
  return sum / total;
}

export type GovernanceEvidence = {
  matureItems: number;
  bodiesCovered: number;
  monthsOfSources: number;
  meetingCoverageShare: number; // share of covered bodies' meetings with sources loaded, 0-1
  methodologyApproved: boolean;
  peerGroupApproved: boolean;
};

export function evaluateGovernanceSnapshot(c: GovernanceComponents, e: GovernanceEvidence) {
  if (![e.matureItems,e.bodiesCovered,e.monthsOfSources,e.meetingCoverageShare].every(Number.isFinite) || e.meetingCoverageShare>1 || e.matureItems < 30 || e.bodiesCovered < 3 || e.monthsOfSources < 12 || e.meetingCoverageShare < 0.7) {
    return { status: "INSUFFICIENT_DATA", score: null } as const;
  }
  const score = weightedGovernanceScore(c);
  if (score === null) return { status: "PARTIAL_DATA", score: null } as const;
  if (!e.methodologyApproved) return { status: "PROVISIONAL", score: null } as const;
  const optionalMissing = c.fiscal === null || c.responsiveness === null;
  if (optionalMissing || e.matureItems < 60 || !e.peerGroupApproved) {
    return { status: "PROVISIONAL", score } as const;
  }
  return { status: "RANKED", score } as const;
}
