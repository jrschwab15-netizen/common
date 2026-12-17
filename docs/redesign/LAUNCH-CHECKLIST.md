# Common · Phase 13 release review

**Hold production.** Baseline 8737db7 already contains the earlier civic backend. This branch is a draft for review. Keep year_enabled, paid tiers and source-dependent services off. Do not promote auto-approved staging rows.

## Evidence from the integration branch

- 65 unit cases, TypeScript, production build, 70 Chrome browser cases (four duplicate device cases skipped) and a Deno check of common-api. 39 scenarios passed locally in disposable PostGIS. GitHub CI runs the SQL suite with disposable PostGIS. The end-to-end SQL scenario creates a sourced test item, checks a vote notification, rejects a second response from the same address, and checks hidden results at 49 and visible totals at 50. All fixture transactions roll back.
- Axe checks target the main reading area on thread, recap, explainer and index routes at 1440, 768, 390 and 320 pixels. These tests do not cover native devices, assistive technology or all admin states.
- Local Node 24 and Chrome with four browser workers, 41 town routes and 984 repeated meeting fixture parses. The final run took 1.16 seconds including browser work. Route p95 was 278 ms. A separate 390px Chrome check reached the town heading and Streets link in 1.13 seconds at 4x CPU slowdown with 60 ms browser network latency and a fixture API. It checks shell readiness, not remote data latency. No live municipal systems or hosted databases were loaded.
- Lighthouse 12.8.2, local fixtures after heading and target-size fixes. Scores vary by machine. Town layout shift and first render remain performance priorities.

| Route | Performance | Accessibility | Best practices | SEO |
|---|---:|---:|---:|---:|
| Cambridge town | 87 | 100 | 100 | 100 |
| Example thread | 88 | 100 | 100 | 100 |
| How we work | 80 | 100 | 100 | 100 |

Reproduce with Node 24, Chrome, the committed lockfile and Python with pypdf 6.10.0 and reportlab. Run `npm ci --ignore-scripts`, `npm test`, `npx tsc --noEmit`, `npm run build`, then set COMMON_E2E_CHROME_CHANNEL=chrome and COMMON_E2E_PREVIEW=1 and run `npm run test:e2e -- --workers=4`. Run `python scripts/test-civic-imports.py` for PDF and fiscal fixtures. Run `deno check --node-modules-dir=none supabase/functions/common-api/index.ts` for the Edge Function. Create an isolated output/quality npm project and install lighthouse@12.8.2 there, then run `node scripts/audit-civic-fixtures.mjs`. That command needs free local ports 4298 and 9383. Keep output private.

## Owner approvals before beta

- [ ] Complete [OWNER-TODO.md](OWNER-TODO.md), including First Due policy, entity, insurance, legal review, disclosure, clerk copy, provider accounts, current beta list, source decisions and budget approval.
- [ ] Confirm no private speaker or staff names, party labels or sensitive metadata reach public content. The automated filter is a heuristic. Check transcripts, speaker attribution and direct quotes manually. Do not send resident names to external models. Review all responses, source links, share cards and corrections for abuse and privacy.
- [ ] Review coverage, timing, significance, peer bands and proposed 50/50 overall weights in [the methodology](../governance-index-methodology.md). Withhold scores until evidence and method gates pass.
- [ ] Verify billable account eligibility, no sponsor conflicts, subscription cancellation, address retention, accessibility and correction response capacity. No clerk emails have been sent.

## Staging sequence

1. Create an isolated Supabase staging project with PostGIS. Set STAGING_SUPABASE_URL and STAGING_SUPABASE_PUBLISHABLE_KEY in ignored .env.staging.local. Put STAGING_SUPABASE_SERVICE_ROLE_KEY only in the server environment and GitHub staging environment. Never copy user rows, authentication secrets or private submissions into staging.
2. Apply migrations in timestamp order through civic_flags. Load the official Massachusetts directory using the existing MassGIS import. Apply pilot_sources next. It must match 41 towns exactly. Then apply the 20261218 and 20261219 migrations in order. Install scripts/staging-sources.sql only on this disposable project. For an existing project compare the migration history by name and contents first. Hosted timestamps may differ. Never blindly replay the existing migration chain.
3. Configure the staging Auth redirects and MFA, then deploy common-api to **staging** with its shared files. Run `npm run dev -- --mode staging`. Verify that the browser calls only staging. Check that anon cannot read drafts, address data, archive objects, queued email or responses to polls.
4. Use the saved archive in output/common-private. Run `node scripts/discover-municipal-sources.mjs --replay --stage` with staging credentials. Check the auto_approved marker and review directory conflicts. Never copy staging approvals or archived test rows into production. Verify the government form and primary source for each town.
5. With Python available as python, pypdf and curl supporting header write-out, run `node scripts/ingest-meetings/run.mjs` twice against staging. Compare output/ingestion.json, private object hashes, earliest observations and URL validators. Check the 24-month span, duplicates, cancellations, image-only PDFs and corrected minutes for each platform. The supplied parsers cover static HTML rows and structured feeds. Dynamic sites, nonstandard pages and vendor pagination need individual validation. No OCR. First observation is not proof of official posting or approval.
6. Import reviewed DLS exports per [the import guide](../data-sources/dls.md). Verify counts, units, fiscal years, source and peer medians. For scoring, supply reviewed data_sources metadata containing municipality_id, retrieved_at, review (monthsOfSources, meetingCoverageShare, methodologyApproved, peerGroupApproved), transparency (including knownAgendaDates and knownApprovalDates) and fiscal measures. Use `node scripts/stage-civic-score.mjs TOWN_SLUG SOURCE_UUID`. This writes only unpublished staging snapshots. Confirm inputs against the cited reports. Never infer missing government forms or fiscal data.
7. With test credentials only, configure server-side secrets listed in [OWNER-TODO.md](OWNER-TODO.md). Confirm the provider model, page and transcript resolution, redaction, review edits, rejection and approval logs. Verify recap updates when minutes are approved. Confirm corrections are entered in the log. No real ingestion, provider round trip or approved-publication test has occurred here.
8. For mail tests use a sandbox inbox. A trusted scheduler calls common-api with a POST body containing action deliver-alerts and x-worker-token set from CIVIC_WORKER_TOKEN. Verify follows, unfollows and unsubscribe before any real sends. Use Stripe test mode with subscription created, updated and deleted events delivered to common-api. Verify server-side prices and billing eligibility. Test duplicate events and cancellation before enabling billing.
9. Load test all 41 routes at four concurrent sessions on staging and compare first and second ingest runs. Record failures, p95, database and storage growth. No load testing of town websites. Test the five navigation tabs, guest receipts, admin MFA and audit, native mobile devices, keyboard and screen reader access. Run recovery and account deletion tests. Have the owner sign off on any remaining risks.

## Controls and cost alerts

Leave year_enabled off everywhere until the dated coverage and private panel are reviewed. Leave global defaults off. Set overrides through Admin → Civic settings. A local setting overrides its global default except recaps, which require explicit town approval and also respect a global off switch. Leave the global recap setting at Use default to permit individually approved towns.

| Proposed town | civic_enabled | recaps_enabled | polls_enabled | plus_enabled | pro_enabled |
|---|---|---|---|---|---|
| Lexington | After source QA | After legal and editorial review | Off | Off | Off |
| Waltham | After source QA | After legal and editorial review | Off | Off | Off |
| Stoneham | After source QA | After legal and editorial review | Off | Off | Off |
| Arlington | After resolving access gaps | After legal and editorial review | Off | Off | Off |
| Others | Only after review | Off | Off | Off | Off |

- [ ] Set owner-approved monthly caps before enabling collection or vendors. Configure 50%, 80% and 100% budget notifications where available. Include Supabase storage, egress, functions and database growth, Anthropic spend and tokens, and email volume, bounce and complaint alerts. If a provider lacks thresholds, monitor daily and use a manual shutoff. Stop nonessential jobs at the cap. These thresholds are recommendations.
- [ ] Subscribe the maintainer to Actions failures. The nightly workflow is staging-only and does not run from this integration branch on the default schedule. Enable it only when staging is ready. Check the artifact for partial failures.

## Owner release and rollback

1. Require a separate production approval. Back up the database, active Edge Function bundle, secrets configuration and current flags. Record the current Pages deployment and commit. Test restoration in staging.
2. After approval, mark the redesign/all draft ready for review. Run the full checks. Resolve any migration history differences and review the SQL diff. Apply only the two new files `20261219100500_return_visits.sql` and `20261219101500_town_search.sql` in that order to the verified production project with all new features off. Exclude scripts/staging-sources.sql. Deploy common-api with its existing JWT handling, verify anonymous denial and run authenticated MFA smoke tests.
3. Merge the approved PR after CI passes. Run the **Build, test and deploy Common** GitHub Actions workflow manually on main. Keep CIVIC_PRERENDER unset until content and privacy approval. Verify public routes, static pages and the admin login. Enable only the approved local flags above, one town at a time. Rebuild after withdrawal or correction of static content.
4. On any incident stop ingestion, drafts and mail first. Disable both global and town flags, remove static copies by rebuilding with CIVIC_PRERENDER=0 and restore the last approved Pages and Edge Function versions. Verify street intake, guest receipts, MFA and private storage. Preserve evidence and audit logs. Prefer additive database fixes, restore from the tested backup only under owner approval. Reconcile billing before reactivation.

### Commands for a later approved release

1. Verify the project ID in Supabase, the tested backup and the baseline migrations through civic_release_gates. Stop on a mismatch. Apply the two reviewed files listed above from supabase/migrations in the project migration runner, recording each migration name. Never install the staging script on production.
2. From the approved checkout run `supabase functions deploy common-api --project-ref <verified-project-ref> --no-verify-jwt` only if preserving the existing application-level authorization from release 8737db7. Confirm anonymous requests for return-dashboard, vote-night and pending-sources receive 401. Verify a signed-in user without MFA cannot moderate. Smoke-test report submission, guest receipts, authenticated admin access and private storage.
3. Merge only after approval, CI and smoke checks. In Actions select **Build, test and deploy Common**, choose **Run workflow**, select **main** and run. Verify Pages serves the expected assets. Check the town, Streets, report, admin and trust routes.
4. Production source approval does not start a collection schedule. The staging crawler deliberately rejects production. Establish a separately reviewed production import path before activating a town. Verify provenance and visibility. Never promote staging approvals. Keep the worker schedule off until vendor testing passes.
