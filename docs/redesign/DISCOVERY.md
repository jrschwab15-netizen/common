# Inside-95 source review · December 17, 2026

[Open the town report](pilot-sources.csv). The [MMA directory](https://www.mma.org/members/member-communities/city-and-town-websites/) provided official links for all 41 towns. The directory lists two addresses each for Marblehead, Milton and Wakefield. Both are queued. Check the current canonical domain before approving either.

The first pass identified 213 candidates, including 44 directory entries. CommonBot retrieved 30 town homepages. It found agenda, minutes or meeting portal candidates for 29 towns and budget candidates for 22. These counts describe links found on public pages. They do not establish coverage, timeliness or document quality.

| Proposed beta | Meeting records | Budget |
| --- | --- | --- |
| Lexington | AgendaCenter and public calendar | Budget page |
| Waltham | AgendaCenter | Budgetary reports |
| Stoneham | Agendas and minutes | Operating budgets |
| Arlington | Robots request denied | Unconfirmed |

Arlington, Brookline, Dedham, Lynn, Lynnfield, Marblehead, Medford, Nahant, Newton, Westwood and Winthrop need manual access checks. A missing category means no candidate was identified. Codes 35 and 60 refer to TLS connection or certificate errors. Do not bypass access controls.

## Review

In [admin](https://ourcommon.co/admin/) sign in with email and authenticator, open Town sources, filter by town and verify each link, body and kind. Record a reason, then approve or reject. A website approval does not approve child URLs. Individual document links have not been fetched. No real ingestion starts in this phase.

## Reproduction

Apply through civic_flags, import the MA municipality directory, then apply pilot_sources. Missing or ambiguous names abort the migration. CI supplies 351 disposable municipalities immediately before this migration.

Run `node scripts/discover-municipal-sources.mjs` from the root with Node 24 and curl. Use `--resume` for interrupted work. The private output/common-private directory contains raw responses by SHA-256, retrieval metadata, town JSON reports and pending.json. Keep this directory out of source control. The December run used a saved MMA response (output/mma-directory.html) after checking its robots policy. Use `--saved-directory --replay` with that archive to reclassify offline. Use a fresh archive for a new crawl.

For staging, set STAGING_SUPABASE_URL and STAGING_SUPABASE_SERVICE_ROLE_KEY in the server environment and append `--stage`. The command rejects Common production. The owner requested production for this release, so the reviewed import mechanism is a direct call to stage_municipal_sources with the private JSON array. The import only inserts pending rows and leaves previous decisions intact.
