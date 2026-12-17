## Common Civic: build spec

Extends the existing Common app (ourcommon.co, repo `jrschwab15-netizen/common`). Same stack, same rules: Vite/React/TypeScript on GitHub Pages, Supabase Postgres/PostGIS/RLS/Edge Functions, hash routing, admin console, manual production deploy, no fabricated data.

### The idea in one line

Common already tracks whether a pothole gets fixed. Common Civic tracks whether local government does what it said it would, and explains it so any resident can follow along without a background in local government.

### Who it's for

- **Residents** who want to know what's happening in town, what's stuck, and how to weigh in.
- **Engaged residents and groups** who show up at meetings and want the full history in one place.
- **Local reporters** who need a fast, sourced timeline.
- **Officials** who want to show their record, and can respond on any item.

### Ground rules (carry over from Common)

1. **Every claim links to a source.** Minutes, warrant, vote record, budget line, report or article. No source, no claim.
2. **No grades without enough data.** Reuse the Common Index publish gates: `INSUFFICIENT_DATA`, `PARTIAL_DATA`, `PROVISIONAL`, `RANKED`.
3. **Nonpartisan by design.** Same format for every official and position. No endorsements. No AI opinions. Pro and con arguments come only from named proponents and opponents, in their own words, linked.
4. **Right of reply.** Any named official or board can post a response on any item. Shown next to the item, not buried.
5. **AI drafts, humans publish.** AI extraction and summaries go into a review queue in the admin console. Nothing auto-publishes.
6. **Corrections are public.** Every edit to a published item keeps history and shows "Updated" with what changed.

### Modules

#### 1. Issue threads (the core)

A thread is one civic problem followed across years, boards, votes and money. Example: "Banks and realtors in Lexington Center storefronts" from 2015 to today.

Each thread shows:
- **Plain-English summary**: what the problem is and why it matters (3 to 5 sentences).
- **Timeline**: dated events, each with a status and source link.
- **What's done, what's stuck**: items with status and days since last action.
- **Who owns it now**: board(s) and officials.
- **What you can do**: next meeting where it could come up, who to contact, how public comment works, links to file a records request.
- **Follow button**: notify me when this thread moves or goes stale (reuse existing notification and follow infrastructure).

#### 2. Civic items (follow-through tracker)

The atomic unit inside threads. An item is anything proposed, promised, recommended, funded or voted on.

Item types: warrant article, board motion, committee recommendation, consultant report recommendation, budget appropriation, capital project, campaign statement, records request, public commitment ("staff will report back").

Statuses: `proposed`, `referred`, `under_study`, `scheduled`, `adopted`, `funded`, `in_progress`, `completed`, `rejected`, `withdrawn`, `stalled`, `unknown`.

**Stalled detector:** an item with no recorded action for 180 days (configurable per type) that is not in a closed status gets flagged `stalled`. Phrases like "refer to committee," "table," "revisit," "staff will look into" get tagged at extraction so they can be watched.

#### 3. Explainers (plain-English translation)

For every warrant article, ballot question and special town election item:
- What it does, in one sentence
- What changes if it passes / fails
- Cost and funding source
- Who proposed it
- Official text (linked)
- Statements for and against, quoted from named sources only
- Related threads

Model: the Massachusetts ballot question information booklet.

#### 4. Pulse (resident opinion)

Quick polls attached to items and explainers.
- One response per verified resident account (address geocoded inside the town boundary using existing PostGIS).
- Always show sample size and "Not a scientific poll."
- Later: optional weighting by Census demographics (already imported).
- Polls never close an item or claim a mandate.

#### 5. Officials and promises

Per official: role, term, boards, campaign statements (quoted, dated, linked), and related votes and items side by side. No scores on positions. Only factual follow-through on stated commitments.

#### 6. Influence and disclosure

Who shaped a decision, from public sources only: working group and committee membership, public comment speakers on record, recusals, Massachusetts campaign finance (OCPF) contributions for local candidates. Shown as facts, never as accusations.

#### 7. Money

Budget appropriations linked to items. Funded vs spent vs delivered. Reuses the existing Schedule A import and Lexington adopted budget tables. Capital projects: approved date, budget, current status.

#### 8. Digest

Weekly per-town digest: what got decided, what's coming up, what went stale, new explainers. Built from minutes, agendas and local news. Delivered in-app and by email to followers.

#### 9. Records request helper

Templates for Massachusetts Public Records Law requests, a log of requests (user-entered), and response timing (10 business day rule). Aggregate stats feed the governance index. Never submits on the user's behalf.

#### 10. Common Index: governance

A separate index from street conditions. Same publish gates. Components (initial):
- Follow-through rate: completed / (completed + stalled) over a window
- Time to decision: median days from proposed to adopted or rejected
- Stale share: share of open items stalled
- Minutes timeliness: median days from meeting to posted minutes
- Records responsiveness: share of logged requests answered within 10 business days
- Budget delivery: share of funded capital items completed on time

Methodology page required before any number publishes.

#### 11. Town comparisons

Side by side for any two towns: governance index components, Schedule A spending, demographics, and (where loaded) storefront mix. Example: Lexington vs Winchester.

#### 12. Get involved

Per town: board list, meeting calendar, how to speak at public comment, how to run for Town Meeting, how to file a citizen petition (10 signatures for Annual Town Meeting), Records Access Officer contact.

### Data sources (Lexington first)

| Source | What | How |
|---|---|---|
| Town Laserfiche archive (records.lexingtonma.gov) | Minutes, reports | Scheduled fetch + PDF text extraction |
| Town Meeting warrants and results | Articles, motions, votes | Manual import per meeting at first |
| Town Clerk ballot info | Special election items | Manual import |
| eCode360 | Current bylaw text | Link only |
| MA DLS Schedule A (already imported) | Spending | Existing tables |
| Town budget book | Appropriations | Manual import per year |
| OCPF | Local campaign finance | Public data import (later phase) |
| Local news (Lexington Observer, etc.) | Context | Link and one-line summary only, no copying |

### Data model (new tables)

- `civic_bodies`: id, municipality_id, name, type (select_board, town_meeting, committee, department, chamber, other), is_government, url
- `civic_officials`: id, municipality_id, name, role, body_id, term_start, term_end, public_contact_url
- `civic_sources`: id, municipality_id, kind (minutes, warrant, vote_record, report, budget, news, bylaw, statement), title, url, published_on, retrieved_at, checksum, text_extracted (private)
- `civic_threads`: id, municipality_id, slug, title, summary, status (open, resolved, dormant), first_raised_on, last_activity_on, published, published_at
- `civic_items`: id, thread_id (nullable), municipality_id, body_id, type, title, plain_summary, status, proposed_on, last_action_on, stalled (generated/derived), amount_dollars, source_ids[], published
- `civic_events`: id, item_id, thread_id, occurred_on, kind (raised, referred, studied, voted, funded, completed, rejected, mentioned), summary, vote_yes, vote_no, vote_abstain, source_id
- `civic_explainers`: id, item_id, one_liner, if_passes, if_fails, cost_summary, proposed_by, official_text_source_id, published
- `civic_statements`: id, explainer_id or official_id, speaker_name, speaker_role, side (for, against, neutral, promise), quote (short), source_id, stated_on
- `civic_responses`: id, item_id or thread_id, responder_official_id, body, verified, created_at
- `civic_polls` / `civic_poll_responses`: poll per item; one response per verified resident; aggregate-only public view
- `civic_follows`: user_id, thread_id or item_id
- `civic_drafts`: AI-extracted proposals awaiting review (target table, payload, source_id, confidence, reviewer, decision)
- `civic_index_snapshots`: governance index, same shape and gates as existing index snapshots

RLS: public read only on published rows through views. Drafts, extracted text and poll responses are backend-only. Admin writes through the existing admin auth and audit log.

### Routes

- `/#/town-commons/:slug/civic`: town civic home (threads, stale items, upcoming, digest)
- `/#/civic/threads/:slug`
- `/#/civic/items/:id`
- `/#/civic/explain/:id`
- `/#/civic/officials/:id`
- `/#/civic/compare/:a/:b`
- `/#/civic/methodology`
- Admin: `/#/admin/civic` (sources, review queue, threads, items, explainers, responses)

### AI pipeline

1. Fetch new source (scheduled Edge Function or manual upload in admin).
2. Extract text. Store privately.
3. Claude API call with strict JSON output: candidate items, events (with dates and votes), status changes for existing items, watch phrases, and proposed plain-English summaries. Every output field must cite the source page or passage.
4. Write to `civic_drafts`. Never directly to published tables.
5. Admin reviews, edits, approves. Approval writes to real tables and the audit log.
6. Nightly job recomputes `last_action_on` and stalled flags.

### Phases

**Phase 1: Civic foundation (Lexington)**
Tables, RLS, admin CRUD and review queue, threads, items, events, sources, explainers, stalled detector, civic tab on town page, thread and item pages, methodology stub. Seed by hand: the Lexington Center storefront thread (2015 to 2026).

**Phase 2: AI intake**
Source fetch from Laserfiche, text extraction, Claude extraction into drafts, review flow, follow notifications for thread changes and stale flags.

**Phase 3: Explainers at scale + Pulse**
Explainers for every article at the next Lexington Town Meeting and any special election. Verified-resident polls.

**Phase 4: Officials, promises, influence, money**
Official pages, campaign statements, OCPF import, budget linking.

**Phase 5: Governance index + comparisons + digest**
Index with publish gates, compare pages, weekly digest, records request helper.

### Seed thread for Phase 1

**Title:** Banks and real estate offices in Lexington Center storefronts

| Date | Event | Status | Source |
|---|---|---|---|
| Jan 2015 | Center Committee raises growth of banks (4 in 1965 to 12 in 2015) | raised | Planning Board minutes Jan 12, 2015 |
| Mar 2015 | Town Meeting adopts bank moratorium (Art. 53) | adopted | Zoning bylaw history |
| 2015 | Working group on banks convened by Economic Development | under_study, no published findings | Planning Board minutes July 2015 |
| Apr 2016 | Special permit rule for banks and real estate in CB District (Art. 43) | completed | Zoning bylaw § 135-3.1.6 |
| Nov 2020 | Storefront ATM special permit (STM Art. 12) | completed | Zoning bylaw history |
| Dec 2019 | FinePoint Center report: 9 goals incl. vacant storefront registry, small business incentives, rent help | recommendation | Center Retail Strategy Report 2019 |
| Jan 2020 | Center Committee picks first steps from report | under_study | Center Committee minutes Jan 2020 |
| 2020 to now | Vacant storefront registry, incentives, rent help: no public record of action | stalled (pending records request) | Records request filed Dec 2026 |
| 2023 | MBTA rezoning includes Center (more housing, ground floor retail) | adopted | Town Meeting Art. 34 |
| Mar 2025 | Center removed from multifamily overlay (STM Art. 2) | reversed | Lexington Observer |
| 2025 to 2026 | Via Lago, Abbott's close; Giroux Building space available | open problem | Lexington Observer Aug 2026 |

Mark anything not yet confirmed by a primary source as `unknown` until the records request comes back.

### Out of scope (for now)

- Endorsements, candidate ratings, or predictions
- Auto-submitting records requests or contacting officials for users
- Scraping or republishing paywalled news
- States other than Massachusetts for civic features (reporting already covers NJ and NC)
