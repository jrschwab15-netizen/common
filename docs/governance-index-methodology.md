# Follow-through

How well does a town government do what it says it will do? This index answers that with public records only, scored the same way for every town, and never published without enough evidence.

The overall Common Index weights Streets and Follow-through equally. Both scores must exist.

## The score at a glance

| Pillar | Weight | What it asks | Main sources |
|---|---|---|---|
| Follow-through | 30% | Do items reach a decision, and do approved items get delivered? | Minutes, warrants, votes, Common item tracker |
| Timeliness | 20% | How long do decisions take, and how much is stuck? | Same |
| Transparency | 20% | Are agendas posted, minutes approved on time, records requests answered? | Town posting dates, Common records request log |
| Fiscal stewardship | 20% | Are reserves, budget execution, capital projects and credit in good shape? | MA DLS Municipal Databank, Schedule A, budget books |
| Responsiveness | 10% | Do reported street issues get fixed? | Streets "Issues fixed" component |

Score = weighted average, 0 to 100. Follow-through, Timeliness and Transparency are required. If Fiscal or Responsiveness is missing, the others are re-weighted and the score can only be Provisional.

## What counts as an item

An item is anything a public body proposed, promised, recommended, funded or voted on: warrant articles, motions, committee and consultant recommendations, appropriations, capital projects, and recorded commitments like "staff will report back."

Every item needs a primary source (minutes, warrant, vote record, budget or official report). Items without one are shown as "unknown" and are never scored.

**Excluded from scoring:**
- **External hold:** waiting on the state, a court or another agency, with a source showing it.
- **Disputed:** an official has contested the record. Excluded until reviewed (target: 30 days).

**Weights per item:**
- Significance: 1 = routine; 2 = bylaw change or $100k or more; 3 = Town Meeting article, $1M or more, or an adopted plan.
- Recency: action in the last 12 months counts 1.0, the year before 0.75, the year before that 0.5, older 0.

## Pillar formulas

### Follow-through (30%)

Mature items are decided or at least 365 days old for councils, 548 for Town Meeting.

- **Decision rate (60%)** = weighted decided ÷ (weighted decided + weighted stalled). Decided means completed, rejected by vote or withdrawn on the record. **A "no" vote counts as a decision.** The index measures whether government decides, not whether it agrees with anyone.
- **Delivery rate (40%)** = weighted completed ÷ (weighted completed + weighted adopted or funded items that are stalled or past their due date).

If there are no approved items yet, follow-through = decision rate.

### Timeliness (20%)

- **Speed (50%):** median days from first raised to decision. 100 points at 90 days or less for councils and 365 for Town Meeting, 0 at 730 or 1,095 days respectively, straight line between. Needs at least 10 decisions.
- **Not stuck (50%):** 100 × (1 − weighted stalled open items ÷ weighted open items).

**Stalled** = an open item with no recorded action for 180 days or more.

### Transparency (20%)

Average at least two measures with enough evidence. Unknown dates are excluded from each denominator.

- **Minutes on time:** share of meetings whose minutes were approved within the next three meetings or 30 days, whichever is later. This is a proposed benchmark, not a finding of legal compliance. Needs 12+ meetings.
- **Agendas posted:** share of meetings with notice posted at least 48 hours ahead, excluding weekends and holidays. Needs 12+ meetings.
- **Records requests:** share of logged requests answered within 10 business days (G.L. c. 66, § 10). Needs 10+ logged requests.

### Fiscal stewardship (20%)

Average of whichever of these are available (at least three required):

- **Free cash** as % of budget, and **stabilization funds** as % of budget: 100 inside the peer group's middle range (25th to 75th percentile), minus 10 points per percentage point outside it. Too much in reserve is not rewarded, and neither is too little.
- **Budget execution:** gap between actual and adopted general fund spending. 100 at 2% or less, 0 at 15% or more.
- **Capital delivery:** share of funded capital projects finished on their planned date. Needs 5+ projects.
- **Bond rating:** AAA/Aaa = 100, AA+ = 92, AA = 85, AA− = 78, A+ = 70, A = 62, A− = 55, lower = 40.

### Responsiveness (10%)

The Streets "Issues fixed" component, unchanged.

## When a score is published

| Status | Rule |
|---|---|
| Insufficient data | Fewer than 30 mature items, fewer than 3 bodies covered, under 12 months of sources, or under 70% of covered bodies' meetings loaded |
| Partial data | A required pillar can't be scored |
| Provisional | Methodology not yet approved, an optional pillar missing, fewer than 60 mature items, or peer groups not approved |
| Ranked | Everything above passes |

Rank only within a government form and population band. Boston and Cambridge receive no peer rank and are excluded from peer comparisons.

## Fairness rules

1. A rejection by vote is a decision, not a failure.
2. Items waiting on someone else are excluded.
3. Nothing is scored without a primary source.
4. Officials can dispute any item; disputed items are pulled from scoring until reviewed.
5. Big items count more than routine ones, but recency limits how long old failures follow a town.
6. Every number on a town page links to the items and sources behind it.
7. All changes to items are logged and visible.

## Known limits (v0)

- The index measures process and follow-through, not whether decisions were good.
- Towns that post more records will have more items, so coverage gates matter.
- Reviewers confirm significance. Public status follows versioned rules; mistakes are possible and correctable.
- Weights and thresholds are a starting point. Test them on 5 to 10 real towns before any public ranking.

## 2026-12-17 · Proposed methodology, pending approval

The overall weights are 50% each. Council decisions mature at 365 days and score for speed between 90 and 730 days. Town Meeting decisions mature at 548 days and score between 365 and 1,095 days. A closed decision matures immediately. The public stall rule remains 180 days everywhere. Population boundaries are 10,000, 25,000, 50,000 and 100,000. Coverage gates publication only. Use only explicitly documented posting and approval dates for transparency, never missing records or crawler first sightings.
