# Owner checklist
- [ ] Confirm First Due outside-activity and IP policies allow Common.
- [ ] Form an LLC and obtain media liability insurance.
- [ ] Arrange an hour with a media lawyer before public recaps.
- [ ] Write the founder disclosure.
- [ ] Create Stripe and email provider accounts.
- [ ] Configure separate staging and production secrets. STAGING_SUPABASE_URL and STAGING_SUPABASE_PUBLISHABLE_KEY identify the preview. Keep STAGING_SUPABASE_SERVICE_ROLE_KEY server-only.
- [ ] Review 213 candidates under Town sources in admin before ingestion. Resolve duplicate directory entries for Marblehead, Milton and Wakefield. See DISCOVERY.md for access gaps.
- [ ] Confirm beta towns (Lexington, Waltham, Stoneham and Arlington proposed).
- [ ] Approve each future production deployment. The existing baseline is 8737db7. No release is authorized for redesign/all.

- [ ] Configure staging secrets and GitHub failure notifications. Confirm approved meeting feeds and validate platform-specific parsing before enabling nightly jobs.
- [ ] Provide and validate DLS exports per docs/data-sources/dls.md before publishing fiscal snapshots.
- [ ] Review proposed 50/50 overall weighting, population bands and Town Meeting schedule before approving scores.
- [ ] Set server-only ANTHROPIC_API_KEY and ANTHROPIC_MODEL, review privacy and citation accuracy, and get legal review before enabling recaps.
- [ ] Store a stable server-only CIVIC_ADDRESS_PEPPER and validate postal normalization. Mail each code manually after address review. Codes expire after 21 days. Approve retention and mailing controls before enabling Pulse.
- [ ] Set server-only STRIPE_SECRET_KEY, STRIPE_PLUS_PRICE, STRIPE_PRO_PRICE, STRIPE_WEBHOOK_SECRET, RESEND_API_KEY, CIVIC_FROM and CIVIC_WORKER_TOKEN. Configure signed subscription webhooks, authenticated delivery schedule and opt-out tests. Review each customer for conflicts and record permission in civic_billing_eligibility before accepting payment.
- [ ] Enable CIVIC_PRERENDER=1 only after database release and privacy review. Rebuild on corrections, withdrawals and flag changes to clear static copies.
- [ ] Review trust copy, replace founder placeholder, and send clerk-outreach.md only when ready.
- [ ] Configure budget alerts and caps before enabling external services. Run the isolated staging load test and rollback exercise in LAUNCH-CHECKLIST.md.

- [ ] **Blocking the beta**. Provision isolated staging with the cohort, apply scripts/staging-sources.sql there only. Set STAGING_SUPABASE_URL and STAGING_SUPABASE_SERVICE_ROLE_KEY. Run node scripts/discover-municipal-sources.mjs --replay --stage from the archive, then node scripts/ingest-meetings/run.mjs. Verify forms of government, all four beta feeds and DLS snapshots. Production review stays manual.

- [ ] Configure RESEND_WEBHOOK_SECRET server-side for signed open and click events after consent review. Run the authenticated alert worker daily, including Sunday. Test provider retry behavior and referrals with sandbox accounts. Keep year_enabled off until a year is reviewed.
