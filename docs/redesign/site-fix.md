The live site at ourcommon.co is hard to use and still reads as a street-reporting app. The main product is now the town audit: what the town decided, what's stuck, where the money goes and how well it follows through. Street reporting is a secondary feature. Fix the site so a first-time visitor understands that in five seconds and can get to their town in one step.

Read `CLAUDE.md`, `docs/redesign/decisions.md`, `docs/redesign/PROGRESS.md` and the screens in `docs/redesign/screens.html` first. Decisions there still win. This is Phase 1 of the master build: follow the master prompt's branch, run rules and no-stop instructions.

### What's wrong today (from a review of the live site on Dec 17, 2026)

1. **Homepage is 100% street reporting.** Every section, from the hero ("A public record for public spaces") down to the footer CTA, is about potholes and trash. Nothing mentions meetings, votes, threads, budgets or follow-through. It's also a separate static page in a shadow root with its own fonts and colors, so it doesn't match the rest of the app.
2. **Header pushes reporting.** The biggest button on every page is "Quick Report."
3. **The homepage uses fictional data under a real town name** ("Example town profile · Fictional data · Arlington, Massachusetts"). Remove it. Never put fake numbers next to a real town.
4. **Town page is about 10 screens long on a phone (8,373px at 375px wide)** and mostly street stats full of zeros: the issue map, "Verified report outcomes," "Median unresolved age after delivery," "Eligible contributors," "Verified public places," the report list. The Streets score shows up three times. Population and public works spending appear on both the town page and Numbers.
5. **Everything civic is empty.** Lexington shows "No meeting archive yet," "Meeting recaps are not available here yet," "Civic tracking has not started here yet," "No reviewed fiscal figures yet" and Follow-through "Not yet rated." A visitor sees a page of "not yet."
6. **Threads and Numbers tabs open on a blank "Choose a town" page**, even though the visitor just picked a town.
7. **Search returns junk.** Typing "Lexington" shows Abington, Arlington, Westwood and Belchertown (matched through village aliases like Islington and Washington) mixed in with Lexington.
8. **Layout bugs.** On Numbers, the stat tiles' text is too big for the tiles and gets cut off ("2,087 residents/m"). Headings are oversized throughout.
9. **Jargon.** "Town Commons," "Data coverage," "Verified-fix rate," "90th percentile resolution," "Eligible contributors," "Median acknowledgment." Timestamps like "Updated 12/17/2026, 5:10:00 AM."

### What to build

#### 1. New homepage (replace the shadow-root page)
Match the `#home-desktop` and `#home-mobile` sections of `docs/redesign/screens.html`. Every other tab has its own section in that file: threads, thread-detail, recap, explainer, follow-through-score, numbers, streets, you. Elmford in the mockups is a sample town; use real data or honest empty states in the build.
Build it in React with the app's own design system (DM Sans and Manrope, `--blue #254fff`, `--ink #142033`), retire `public/approved-home.html` and the shadow-root wrapper.

Top to bottom:
- **Hero:** headline along the lines of "See what your town is actually doing." One line under it: "Meeting votes, stalled projects and town spending, in plain English." The primary action is a big town search box. Under it, chips for the beta towns (Lexington, Waltham, Stoneham, Arlington) so one tap gets you in.
- **What you get, three cards:** "What was decided" (meeting recaps), "What's stuck" (threads with status chips), "Where the money goes" (numbers). Each card shows a small real example from a beta town when data exists. If it doesn't, show the UI with clearly labeled sample content that names no real town.
- **How we stay neutral:** sources on every line, same rules for every town, officials can respond, corrections log. Link to How we work.
- **Streets, as a secondary section:** "Spot a problem on your street?" with one button to Report. Keep it to one short section.
- **Footer:** How we work, Methodology, Corrections, About, Contact, Bot.

Returning visitors who follow or last viewed a town go straight to that town (keep this behavior, it already exists).

#### 2. Header and nav
- Replace the "Quick Report" button with a town switcher showing the current town.
- Nav: Town, Threads, Report, Numbers, You, on both desktop and the mobile bottom bar. Report is a normal tab, not a highlighted button.
- Drop "Town Commons" as a name anywhere users see it. A town page is just "Lexington."

#### 3. Town page: three screens max on a phone
Match the `#town-mobile` and `#town-desktop` sections of `docs/redesign/screens.html`; for towns without civic data yet, match the `#town-before-data` section. Order:
1. Town name, form of government ("Representative Town Meeting · Select Board"), Follow button.
2. One Common Index card, with Follow-through and Streets as its two parts. Show the Streets score once on the whole page.
3. Last meeting recap card.
4. Threads to watch, top three.
5. Town numbers: four tiles max (tax rate, average single-family bill, operating budget, bond rating), each with fiscal year and source, linking to Numbers.
6. Near your street: a compact card with counts of open and fixed reports and one link to the town's Streets page.

Move everything else street-related (the full map, verified report outcomes, report rates, public places, the report list, coverage request) to a new sub-page `#/town-commons/<slug>/streets`. Keep all of it working there. Move population, land area and public works spending to Numbers only.

Add a Playwright check that fails if the town page is taller than 3 × 812px at 375px wide with seeded data.

#### 4. Empty states that make sense
Never stack "not yet" messages. For a town without civic data:
- One honest card near the top: "We're still collecting Lexington's meeting records. Follow the town and we'll tell you when recaps start." with a Follow button.
- Hide the empty sections instead of showing each one with "not available."
- Show whatever real data exists, like fiscal numbers and the Streets score.

#### 5. Get real data on the beta towns
The site will look empty until Phase 2 to 4 data is live. In this PR:
- Check `PROGRESS.md` for where ingestion stands. Finish the parts that block the beta towns: source discovery for Lexington, Waltham, Stoneham and Arlington, adapters for their meeting platforms, and the DLS fiscal import.
- Lexington already has MA DLS Schedule A data loaded but the town page says "No reviewed fiscal figures yet." Find out why the fiscal figures aren't connected to the Town finances section and fix it.
- Anything that needs the owner (approving sources, secrets, running imports against production) goes in `OWNER-TODO.md` with exact commands, marked **blocking the beta**.

#### 6. Threads and Numbers tabs
Open on the current town (followed, last viewed or chosen in the switcher). Only show "Choose a town" when there's no town at all, and then list the 41 test towns with their data coverage so the page is never blank.

#### 7. Search
- Rank exact name and prefix matches on the municipality's own name first.
- Show alias matches only when the alias itself starts with the query, and label them clearly: "Islington (a village in Westwood)."
- Massachusetts towns before other states; show the state on every result.
- Unit tests for "Lexington," "Lex," "Boston," "Newton" (with its villages) and "Islington."

#### 8. Visual cleanup
- Fix the overflowing stat tiles. Numbers scale down or wrap and never get cut off, from 320px to 1440px.
- One type scale for the whole app; headings no bigger than the mockups.
- Status chips always show color plus a word.
- Spacing and card styles match the mockups.

#### 9. Plain language
Rewrite user-facing copy at about an 8th grade level, with no em dashes. Examples:
- "Verified-fix rate" → "Fixed and confirmed"
- "Median acknowledgment" → "Typical time until the town responds"
- "Data coverage · No meeting archive yet" → "We don't have this town's meeting records yet"
- "Updated 12/17/2026, 5:10:00 AM" → "Updated today" (exact time on hover or tap)

Put the copy in the i18n strings file.

#### 10. Return-loop basics
From decisions 35 to 46, do these now and leave the rest for Phase 10.5 of the master prompt:
- "N updates since your last visit" on town pages.
- A follow prompt after reading a recap or submitting a report.
- Open Graph images and titles for town, thread and recap pages so links look good when shared.
- A link to the Stalled feed from Threads (the `#stalled-feed` section).

#### 11. Check it like a new user
Before opening the PR:
- Playwright screenshots of the homepage, town page, a thread, a recap, Numbers, Streets and Report at 390 and 1440 wide, saved to `test-results/site-fix/`. Review them yourself against the mockups and fix what doesn't match.
- Script these first-visit tasks in Playwright and make each one pass in three clicks or fewer from the homepage: find Lexington; see what the last Select Board meeting decided; find a stalled item; find the tax rate; report a pothole.
- Run axe accessibility checks on those pages, plus `npm test`, `npx tsc --noEmit` and `npm run build`.
- Update `PROGRESS.md` and add a before/after section with screenshots to the PR description.
