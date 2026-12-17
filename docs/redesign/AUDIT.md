# Common baseline · 2026-12-17 · f51b431

## Entry points
The React hash router serves / (approved home and search), /search, /support, /town-commons, /town-commons/:slug, its /assess child, /places/:slug, /public-places/:id, /issues/:publicId and /report. Private paths include /track/:id/:token, /assessment-receipt/:id/:token, /my-reports and /my-reports/:id, /account, /auth and member, reset-password and callback children. Leaderboard and challenges redirect. Policy pages include methodology and privacy. /admin/* points to the separate /admin/ build with email sign-in and MFA.

## Migration inventory
admin_audit_log, approved_authority_contacts, assessment_points_ledger, cleanup_points_ledger, cleanup_submissions, common_launch_events, common_support_requests, community_achievement_awards, community_achievement_definitions, community_achievement_events, community_challenge_memberships, community_challenge_points, community_challenge_templates, community_challenge_weeks, community_checks, coverage, coverage_requests, data_sources, expired_upload_objects, founding_contributor_windows, geo_decisions, index_condition_snapshots, index_issue_events, index_method_versions, index_response_targets, index_sampling_frames, index_sampling_units, issue_duplicate_merges, issue_events, issues, media, member_community_preferences, member_issue_follows, member_notifications, member_place_follows, member_referral_codes, member_referral_points, member_referrals, municipal_demographics, municipal_public_works_finance, municipalities, place_aliases, public_issue_merges, public_space_assessments, rate_limits, report_correction_requests, report_index_refresh_retry, report_index_snapshots, report_moderator_access, report_points_ledger, report_reward_denials, report_reward_invalidations, report_reward_reviews, report_reward_revisions, report_taxonomy_legacy, report_taxonomy_types, routing_attempts, submissions, verification_points_ledger, verified_public_places.

## common-api actions
usage-event, support-request, delete-account, cleanup-prepare, cleanup-finalize, cleanup-review-photos, claim-assessment, assessment-status, submit-assessment, intake, pending-photo, pending-decision, finalize, track, share-details, claim, my-reports, owner-receipt, coverage-request, geocode, issue-list-photos, issue, community-check, verification-review-photo.

Admin tabs cover rewards, private intake, assessments, verifications, cleanups, corrections, authority updates, places, report index, support, community metrics and audit history. Preserve server-side permissions and immutable audit records.

## Scores and imports
The published report snapshot uses fixes 45%, age 25%, burden 20% and spending 10%. The separate condition model uses condition 40%, resolution 25%, severity 15%, recurrence 10% and accessibility 10%, gated by sampling and evidence. Neither measures governance. Keep stored keys and rename street-facing scores Streets.
MassGIS, TIGERweb testing markets and reviewed place aliases support search. Census demographics and Massachusetts Schedule A spending use checksummed imports. build-municipality-pages reads data/municipality-pages.json for static directory output.

## Gaps
The November status report flags visual parity (later approved rebuild integrated), production email and redirect verification, licensed geocoding, jurisdiction GIS, image controls, appeals, agency delivery and independent verification, notifications, abuse protection, retention, recovery, legal and real-device checks. Moderation, photo processing and follow-up tools now exist. Recheck operational coverage before claiming completion.
The civic plan needs town navigation and scoped flags, reviewed directories and government forms, archived meetings, DLS figures, threads and item history, response verification, public corrections, coverage-aware peer scoring and publication gates. Later work includes sentence citations, privacy and review, explainers, verified-address polls, alerts, billing, civic search pages and launch checks. The supplied governance module is a draft. No example score or advocacy thread is publishable.

## Staging
No hosted staging branch was present. Set the two public STAGING variables in ignored .env.staging.local and run pnpm dev --mode staging. The config rejects the production project. Keep server credentials outside the client. Apply migrations and import municipalities before seeding the pilot.

## Checks
npm and npx were absent. Equivalent pnpm scripts passed 28 Vitest cases, TypeScript and production build. Baseline Playwright on Chrome passed 46/50. Boston and Cambridge search depended on live services on both devices. Saved directory responses now exercise both paths.
Rerun passed all 50 Playwright checks, 28 unit tests, tsc and build.

## December follow-up at 8737db7
The released Phase 0–13 branch covers the core routes, moderation and storage. Missing from the new specification are the compact town home, Schedule A fallback, ranked aliases, staging auto-review, and Phase 10.5. No isolated hosted database is connected. Use local disposable fixtures.
