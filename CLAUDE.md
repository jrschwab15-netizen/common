# Common redesign
Read docs/redesign/PROGRESS.md and docs/redesign/decisions.md first. Decisions override the spec and mockups. Resume at the recorded phase. Update PROGRESS and OWNER-TODO before pausing. Current baseline 8737db7. This follow-up is staging only.

## House rules

- **No fabricated data.** Every stored fact traces to a `data_sources` row with URL, retrieval date and checksum, like the existing imports. Placeholders in UI are visibly labeled as examples.
- Match existing patterns: migrations in `supabase/migrations`, RLS on every new table (public reads only what's approved or published; writes are admin or service role), privileged work in the existing Edge Function, never a service role key in any `VITE_` variable.
- Keep everything that works today working: street reports, guest tokens, admin MFA and audit log, Common Index for streets, town pages, existing tests.
- Use redesign/all with a commit per phase. Open one draft PR. Never deploy or change main.
- Tests with every phase: unit tests (vitest), Playwright for UI, SQL security tests for new RLS. Network-dependent code is tested with saved fixtures, never live sites.
- Before closing each phase: `npm test`, `npx tsc --noEmit`, `npm run build` and the relevant e2e checks all pass.
- Plain-language UI copy, no em dashes in user-facing text, all strings through an i18n helper.
- New secrets go in `.env.example` as names only, plus a line in `docs/redesign/OWNER-TODO.md`.


Run npm run test:e2e with Playwright Chromium. With pnpm use pnpm test, pnpm exec tsc --noEmit, pnpm build, pnpm test:e2e. SQL scenarios run against disposable PostGIS in deploy-pages.yml.
