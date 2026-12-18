# Redesign progress

- [x] 0 Audit and setup
- [x] 1 Information architecture and naming
- [x] 2 Test group and source discovery
- [x] 3 Meeting records and archive
- [x] 4 Town numbers
- [x] 5 Civic core
- [x] 6 Follow-through score
- [x] 7 AI drafting with citations
- [x] 8 Screens
- [x] 9 Resident polls (Pulse)
- [x] 10 Follows, alerts, Plus and Pro
- [x] 10.5 Return visits and digest implementation
- [x] 11 Search visibility
- [x] 12 Trust pages and outreach
- [x] 13 Launch readiness review (release blocked)

## Historical run before 8737db7
The following notes predate the release. Current status appears under Second pass below.

Phase 0 passed. Phase 1 passed 29 unit and 52 preview browser tests, TypeScript and build. Discovery completed for 41 towns. Local checks passed (31 unit, 54 browser, TypeScript and build). See DISCOVERY.md. Confirm GitHub CI and deployed release before resuming. Source approvals remain owner-controlled. Owner requested live site and backend after verification.

Phase 3 · Added a private PDF archive, staging runner, coverage and fixture checks. Real backfill, vendor pagination and staging validation remain outstanding. No production deployment.

Phase 4 · Local export importer covers 351 towns. DLS exports and actual staging import remain pending.

Phase 5 · Added versioned rules, official verification, event creation, merging, holds and corrections. Neutral capital example stays in test fixtures.

Phase 6 · Added gated snapshots and a pure projection from reviewed inputs. Proposed timing and weighting await review. No live scores computed.

Phase 7 · Private editorial queue and server-only drafting with resolvable page references. Validate vendor, transcripts and privacy on staging before use. Human review is required.

Phase 8 · Cited reading views, balanced quotes, rule chips and share cards. Eight responsive Chrome cases with axe across four widths passed. Full design parity needs owner review.

Phase 9 · One response per canonical address, mailed codes, thresholded aggregate view and share disclosure. No real codes issued or votes collected.

Phase 10 · Opt-in follows, event queue, paid alert delivery, approved payer checkout, webhook verification and CSV exports. Provider round trips and scheduled delivery remain unverified.

Phase 11 · Rendered 351 directory pages offline. Civic content is opt-in at release build time, from public reads only. Real content awaits publication.

Phase 12 · Added trust pages and an unsent clerk outreach template. Founder disclosure remains an explicit placeholder.

Phase 13 · Reviewed accessibility, fixture performance, security and external gates. Keep all new services off until staging passes and owner approval is recorded.

## Second pass · redesign/all
Phase 0. Imported all supplied files, restored the later scoring rules and tests from the released branch. Baseline 50 tests and 64 browser cases, TypeScript and build passed via pnpm (npm unavailable). Use a disposable local database in place of hosted staging.

Phase 1. Replaced the home, ranked town suggestions, moved map and reports to Streets and financial detail to Numbers. Retained the street guide on a separate route. 56 unit and 32 desktop tests passed after updating route expectations. Mobile, accessibility and visual checks repeat with Phase 8.

Phase 2. Added a staging-only batch RPC with auto_approved markers. Production has no such endpoint. Discovery uses the saved 41-town archive because staging is unavailable.

Phase 3. Extend meeting feed formats and verify cancellation fixtures. Unit, type, build and focused browser checks passed.

Phase 4. Select the latest available fiscal year independently per tile. Unit, type, build and focused browser checks passed.

Phase 5. Use dated evidence for stalls and exclude future events. Unit, type, build and focused browser checks passed.

Phase 6. Verify the longer town meeting maturity window. Unit, type, build and focused browser checks passed.

Phase 7. Check transcript citations against exact timestamp evidence. Unit, type, build and focused browser checks passed.

Phase 8. Test seeded first visits, screenshots, accessibility and town height. Unit, type, build and focused browser checks passed.

Phase 9. Offer a town follow only after a successful poll response. Unit, type, build and focused browser checks passed.

Phase 10. Offer follows on recaps and link guests to sign-in. Unit, type, build and focused browser checks passed.

Phase 10.5. Added live meeting moderation, town visits, board filters, private yearly follow counts, daily dispatch slots, Sunday summaries, referral links, rotating subjects and signed mail events. Metrics count signed-in activity, share days, referred followers and recent alert topics for opt-outs. They cannot determine which topic caused an unsubscribe. 63 unit and 68 browser checks passed. Four duplicate mobile-project cases skip explicit device runs. TypeScript, Deno, build and 38 disposable SQL scenarios passed. Local town ready at 1245 ms with 4x CPU slowdown, fixture API and 60 ms simulated latency. Card rendering connects to public reads in Phase 11. No hosted services contacted for delivery.

Phase 11. Prerender sourced item histories and square and Open Graph images. Unit, type, build and focused browser checks passed.

Phase 12. Explain unofficial votes and direct questions to the town board. Unit, type, build and focused browser checks passed.

Phase 13. No deployment. The final fixture run passed 65 Vitest cases, tsc, Vite production build and 70 Chromium cases, including the new 375px height and throttled phone checks. Four duplicate device runs were skipped by design. Deno checked the functions. The disposable PostGIS database passed 39 scenarios, including live gates, the delivery cap, search, permissions, vote privacy and account workflows. The staging-only RPC processed 213 archived links once and zero on repeat. Python checked PDF handling and 351 synthetic fiscal records. 41 town loads measured p95 278 ms locally. See LAUNCH-CHECKLIST.md and review/README.md.

Known limits. Static HTML and JSON adapters still require real vendor testing. Source approvals do not activate production jobs. The dated record, document privacy and proposed scoring gates still require review. The home examples remain labeled samples. The Stalled board link leads to instructions since verified per-board contact details are unavailable. Metrics use signed-in activity, return counts and message-level provider events. Historical votes use the item page and its action count for sharing. The private year panel shows current follows. Recap email sections appear only when there is sourced material. Hosted sign-in, payments, signed events and mail need sandbox testing. Do not enable services solely from fixture evidence.

Phase 13 review follow-up. Added the released overall value and single-item thread chip to town home, hid empty recap headings and checked the year and live screens on both device projects. A punctuation change needed a matching assertion. All 70 active browser checks passed after correction. The last throttled town run was 1127 ms.

## Approved production collection
Owner requested production deployment and automatic activation. Only an explicit approved decision with a reviewer and review time queues a link. Collect approved Common sources checks twice hourly on main, up to 25 due links per run. Successful sources refresh daily, transient failures retry after two hours. GitHub can delay scheduled starts. Unsupported formats and blocked links require review in Admin → Town sources. Collection uses the existing Actions secret, archives privately and respects robots rules. Staging approval never qualifies. Set CIVIC_STAGING_ENABLED=1 only once isolated staging is configured.

One non-cancelled meeting with a matching readable, checksummed PDF enables civic records. Dates must be within 24 months back and 90 days ahead. Two distinct meetings, including past minutes, unlock the recap gate for Lexington, Stoneham, Arlington and Waltham. Explicit manual off settings suppress automatic activation. Articles and recaps still require separate editorial review. Source links appear under Numbers after successful retrieval. No automatic extraction of financial figures from unstructured budgets. Scores, year review, polls, billing and email retain independent gates. Pause the production workflow in Actions to stop all collection. Set town flags off to hide civic records. Do not promote staging approvals.

## Design match pass (2026-12-17)
Homepage, town page, Threads, Numbers, header, bottom tab bar and footer rebuilt to match docs/redesign/screens.html using a shared stylesheet (src/civic-ui.css) and icon set (src/icons.tsx). Homepage samples use the made-up town Elmford and are labeled as examples; the pilot strip shows only fixed facts (41 towns, 4 recap towns, 100% sourced). Government forms show plain labels. Loading state is a skeleton. E2E tests updated for the new layout (nav "You" replaces the old "My Reports" strip link). Unit, typecheck, build and all e2e (desktop and mobile) pass. Town pages stay sparse in production until civic ingestion runs there.
