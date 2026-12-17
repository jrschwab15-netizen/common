# Master prompt: Common redesign, 0 to 100

Put this whole `common-redesign` folder in the repo at `docs/redesign/`, then paste everything below the line into Claude Code at the repo root.

---

You're taking Common (ourcommon.co) from a street-issue reporting app to a civic platform: it keeps street reporting and adds plain-English tracking of what local government does, statuses on items that stall, meeting recaps, ballot explainers, town numbers, resident polls and a Follow-through score. This is a big, multi-session job. Work through the phases below in order, keep going on your own between phases, and only stop where a phase says **STOP**.

## Read first, in this order

1. `docs/redesign/decisions.md`: locked decisions. These override everything else, including the spec and the mockups.
2. `docs/redesign/civic-spec.md`: the module spec and data model.
3. `docs/redesign/mockups/*.html`: the five target screens (town home, thread, recap, explainer, governance index). Open them; match layout, hierarchy, status chips and tone. Brackets like `[rate]` are placeholders for real data. The 72 score is fake.
4. `docs/redesign/index-code/`: governance scoring module, its tests and public methodology.
5. `docs/redesign/inside-95-towns.csv`: the 41-town test group.
6. The repo itself: `README.md`, `docs/build-spec.md`, `docs/implementation-status.md`, `docs/APPROVED_REBUILD.md`, `src/App.tsx`, `src/common-index-scoring.ts`, `supabase/migrations/`, `scripts/` (especially `import-census-demographics.mjs`, `import-ma-schedule-a.py`, `build-municipality-pages.mjs`).

## House rules (apply to every phase)

- **No fabricated data.** Every stored fact traces to a `data_sources` row with URL, retrieval date and checksum, like the existing imports. Placeholders in UI are visibly labeled as examples.
- Match existing patterns: migrations in `supabase/migrations`, RLS on every new table (public reads only what's approved or published; writes are admin or service role), privileged work in the existing Edge Function, never a service role key in any `VITE_` variable.
- Keep everything that works today working: street reports, guest tokens, admin MFA and audit log, Common Index for streets, town pages, existing tests.
- Branch per phase (`redesign/p0-audit`, `redesign/p1-ia`, ...), small commits, one PR per phase with a summary, merged into a `redesign/main` integration branch. Don't touch `main` or deploy to production.
- Tests with every phase: unit tests (vitest), Playwright for UI, SQL security tests for new RLS. Network-dependent code is tested with saved fixtures, never live sites.
- Before closing each phase: `npm test`, `npx tsc --noEmit`, `npm run build` and the relevant e2e checks all pass.
- Plain-language UI copy, no em dashes in user-facing text, all strings through an i18n helper.
- New secrets go in `.env.example` as names only, plus a line in `docs/redesign/OWNER-TODO.md`.

## Memory across sessions

This won't fit in one session. Maintain:
- `CLAUDE.md` at the repo root: the house rules above, a pointer to `docs/redesign/decisions.md`, and how to run checks. Create it in Phase 0.
- `docs/redesign/PROGRESS.md`: phase checklist, what's done, what's next, open problems. Update it at the end of every phase and before any long pause.
- `docs/redesign/OWNER-TODO.md`: everything only the owner can do (accounts, secrets, approvals, legal, copy). Add to it as you go; never block on it unless a phase says STOP.

On a fresh session, read `CLAUDE.md` and `PROGRESS.md` first and resume where it left off.

---

## Phase 0: Audit and setup

- Run the full current test suite and build; record results.
- Write `docs/redesign/AUDIT.md`: current routes, tables, Edge Function actions, scoring, imports, admin tools, known gaps (from `implementation-status.md`), and a gap list against the target in `civic-spec.md` + `decisions.md`.
- Create `CLAUDE.md`, `PROGRESS.md`, `OWNER-TODO.md`.
- Seed `OWNER-TODO.md` with: confirm First Due outside-activity and IP policy allows this project; form LLC; one-hour media lawyer review before recaps go public; media liability insurance; write founder disclosure text; create Stripe account; create email provider account; set staging and production secrets; approve discovered sources; approve beta towns; production deploys.
- Set up a staging Supabase target in config (separate env names) if none exists; document it.

**Done when:** audit written, checks green, memory files exist.

## Phase 1: Information architecture and naming

- New nav: Town, Threads, Report, Numbers, You (mobile bottom bar, desktop top nav). Report keeps today's flow unchanged.
- Town page becomes the home for a selected town (keep existing town lookup and `town-commons` slugs).
- Rename per decisions: Common Index = overall; Streets = existing street index; Follow-through = governance score. Update UI copy, methodology pages and code names without breaking stored data.
- Add i18n helper and move new strings into it.
- Feature flag system (per town and global, stored in Supabase, admin-editable): `civic_enabled`, `recaps_enabled`, `polls_enabled`, `plus_enabled`, `pro_enabled`.
- Existing users: reports and follows stay first on You; civic alerts opt-in.

**Done when:** new nav and town home shell render with real existing data and empty states for civic sections; all old routes still work or redirect.

## Phase 2: Test group and source discovery

- Tables `pilot_cohorts`, `pilot_cohort_members`; seed cohort `inside-95` from the CSV. Migration fails if any town doesn't match exactly one municipality.
- Store form of government per municipality (`mayor_council`, `manager_council`, `mayor_manager_council`, `rep_town_meeting`, `open_town_meeting`) with source.
- Table `municipal_sources`: municipality, kind (`official_site`, `meeting_portal`, `agendas`, `minutes`, `video`, `budget`, `warrant_or_docket`, `annual_report`, `records_portal`, `bylaws_or_code`), body (`select_board`, `city_council`, `town_meeting`, `planning_board`, `school_committee`, `finance_committee`, `zba`, `other` + label), url, platform (`civicplus_agendacenter`, `legistar`, `granicus`, `civicclerk`, `boarddocs`, `primegov`, `escribe`, `novus`, `laserfiche_weblink`, `municode_meetings`, `ecode360`, `custom`, `unknown`), review_status (`pending`/`approved`/`rejected`), reviewer, robots_allowed, last_http_status, last_checked_at, data_source_id. Public reads approved only.
- `scripts/discover-municipal-sources.mjs`: official sites from an authoritative directory (mass.gov or the Massachusetts Municipal Association), never guessed; then robots.txt, homepage, sitemap; find agenda/minutes/video/budget/warrant/records/bylaw links; fingerprint platform. Everything lands `pending`. Writes a per-town report and `docs/redesign/pilot-sources.csv` (`Town, Website, Agendas & minutes, Budget docs, Platform, Gaps`).
- Crawler rules per decision 31; create the public `/bot` page.
- Admin page to approve or reject sources (MFA, audit log).

**STOP:** after discovery runs against staging, post the report, add "approve sources" to OWNER-TODO and continue to Phase 3 using fixtures. Real ingestion only reads approved sources.

## Phase 3: Meeting records and archive

- Tables: `civic_bodies`, `civic_meetings` (scheduled_at, status, agenda_posted_at, minutes_posted_at, minutes_approved_at, video_url), `civic_documents` (kind, url, storage_path, sha256, bytes, mime, page_count, text_extracted, needs_ocr, first_seen_at, last_seen_at).
- `scripts/ingest-meetings/`: shared runner plus one adapter per platform, ordered by how many towns each covers. Bodies: select board or city council, town meeting, planning board, finance or appropriation committee, school committee.
- 24-month backfill, then incremental (ETag, Last-Modified, sha256 dedupe). PDFs to private bucket `civic-docs`; text extraction; `needs_ocr` flag for image-only PDFs (no OCR yet).
- Record when agendas and minutes first appeared (needed for timeliness scoring).
- `civic_coverage` view per town: approved sources, bodies tracked, meetings in last 12 months, share with agendas, share with minutes, median days meeting-to-minutes, latest fiscal year loaded, last successful run. Admin coverage page plus a one-line "data coverage" on each town page.
- `.github/workflows/civic-ingest.yml`: nightly against staging only plus manual trigger, failure alerts, run report uploaded as an artifact.

**Done when:** adapters pass fixture tests and the top adapters pull real meetings into staging for approved towns.

## Phase 4: Town numbers

- `scripts/import-ma-dls-databank.py` for all 351 municipalities, cohort first: tax rates by class, average single-family tax bill, levy and levy limit, free cash, stabilization balances, outstanding debt, bond rating where published, general fund expenditures by category. Table `municipal_fiscal_snapshots` keyed by fiscal year, with source.
- If a report needs manual export, document it in `docs/data-sources/dls.md` and read the saved file with a checksum.
- Numbers tab: these figures with fiscal year, source link, and comparison to the town's peer group median.

## Phase 5: Civic core

Build the civic-spec data model (`civic_items`, threads, item events, links to meetings and documents, officials, responses), adapted to the decisions:
- Status engine: statuses (Boarding, On track, Delayed, Stalled, Landed, Cancelled) computed by explicit, versioned rules in code, not set by hand. Each status shows its rule in the UI. Stalled = no recorded action in 180 days.
- Admin tools: create item from a document or agenda line, link events to sources, merge duplicates (reuse the street-report merge approach), mark external holds.
- Official and board responses: verified accounts for boards/officials, posted unedited next to items.
- Public corrections log table and page.
- Featured demo thread: neutral item, per decision 14. The Lexington storefront item may exist only as an ordinary item built from sources, never featured.

## Phase 6: Follow-through score

- Move `index-code/governance-index-scoring.ts` and its test into `src/`, and `governance-index-methodology.md` into `docs/`.
- Add peer groups: same form of government and size band; Boston and Cambridge excluded from peer rank (decision 19). Add separate timeliness and follow-through rules for town meeting towns (decision 20). Coverage never lowers a score (decision 21). Update tests and methodology.
- Wire inputs from Phases 3 to 5 and the coverage view. Respect all publish gates (INSUFFICIENT_DATA, PARTIAL_DATA, PROVISIONAL, RANKED).
- Overall Common Index = Streets + Follow-through. Document the combination and add it to the methodology with a dated changelog.
- Governance index screen per the mockup.

## Phase 7: AI drafting with citations

- Pipeline that drafts meeting recaps and ballot/warrant explainers from stored documents and transcripts, using the Anthropic API from a server-side function only. Key in server env only.
- Output format is structured: each sentence carries one or more source refs (document id + page, or video URL + timestamp). An automated validator rejects any draft with an uncited sentence or a citation that doesn't resolve.
- Privacy filter before review: replace private public-comment speakers with "a resident," strip town staff names, keep elected officials and boards.
- Review queue in admin: side-by-side draft and sources, edit, approve, reject. Nothing publishes without approval. Log reviewer and time.
- Recaps get "Unofficial until minutes are approved" until minutes are approved, then update.
- Only towns with `recaps_enabled` publish.
- Explainers follow the mockup: what it does, if it passes, if it fails, cost and per-home impact (only when sourced), who proposed it, for and against quotes with equal space.

## Phase 8: Screens

Build the five mockup screens for real, plus Numbers and You, mobile-first with desktop layouts:
- Town home, Thread, Recap, Explainer, Follow-through, Numbers, You.
- Real data with honest empty states ("No minutes posted for this meeting yet").
- Status chips: color plus words, tap for the rule.
- Share cards for threads and recaps.
- Playwright coverage at the viewports already used in the repo (1440, 768, 390, 320), plus axe accessibility checks.

## Phase 9: Resident polls (Pulse)

- One response per verified address in the town. Use the existing auth; address verification method documented (start with a mailed or emailed code flow, admin-reviewable).
- Results hidden until 50 responses, count always shown, no margin of error, "Not a scientific poll" on page and share images.
- Behind `polls_enabled`.

## Phase 10: Follows, alerts, Plus and Pro

- Follows on towns, threads, items and boards. Email alerts for: meeting scheduled on a followed thread, vote happened, status changed, recap published, followed street report closed.
- Email provider integration (env names only; add account setup to OWNER-TODO).
- Stripe for Common Plus ($100/yr) and Common Pro (multi-town zoning, permit and agenda alerts, CSV export). Price IDs from env. Recaps, threads, numbers and scores stay free.
- Both tiers behind flags, off by default.

## Phase 11: Search visibility

- Extend `scripts/build-municipality-pages.mjs` to prerender static, indexable pages for town civic home, threads, recaps and explainers with real titles, descriptions, canonical URLs and the key content in the HTML, linking into the app.
- `sitemap.xml` covering those pages; update `robots.txt`.
- Structured data where it fits (event data for meetings).

## Phase 12: Trust pages and outreach

- Pages: How we work (sources, status rules, review process), Methodology (Follow-through and Streets), Corrections log, About with founder disclosure placeholder, Bot, Contact for town clerks and officials.
- `docs/redesign/clerk-outreach.md`: short email template for town clerks explaining what Common pulls and how to send corrections. Owner sends it.

## Phase 13: Launch readiness

- Full regression: unit, e2e, accessibility, SQL security tests, Lighthouse on key pages.
- Load test ingestion and town pages at 41-town scale on staging.
- Spend alerts documented for Supabase, AI and email.
- `docs/redesign/LAUNCH-CHECKLIST.md`: every OWNER-TODO item, flags to flip per beta town, rollback steps.
- Update `docs/implementation-status.md` and `README.md`.

**STOP:** final report to the owner: what's built, what's verified, what's behind flags, OWNER-TODO list, and the exact steps for the owner to deploy. Do not deploy.

## Out of scope

Endorsements, candidate ratings, predictions, comments sections, news articles, OCR (flag only), any scoring of public safety departments, and any production deploy.
