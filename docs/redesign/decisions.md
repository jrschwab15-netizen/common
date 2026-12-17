## Common redesign: locked decisions

These come from the owner's review. They override anything in `civic-spec.md` or the mockups that conflicts with them.

### Product
1. One app. Home is the user's town page: recap, threads, near your street, numbers. Street reporting stays as a tab and stays fully working.
2. Bottom nav: Town, Threads, Report, Numbers, You.
3. Naming: **Common Index** is the overall town score, made of two parts, **Streets** (the existing street-conditions index) and **Follow-through** (the new governance index). Never show two different things both called "Common Index."
4. Not a news site. No opinion pieces, no editorials, no comments section at launch, no quizzes, no streaks.
5. Existing users who came to report issues keep their reports and follows front and center. Civic alerts are opt-in.

### Neutrality
6. Every status label is a rule anyone can check. Stalled = no recorded action in 180 days. Each label shows its rule when tapped.
7. Every sentence in a recap or explainer links to a source: minutes page, agenda item, document page or video timestamp. No source, no sentence. Enforce this in code.
8. For/against sections use quotes from named people in public records, with equal space. If one side has no public statement, say "No public statement against this was found."
9. Any board or official can post a response next to an item. Shown unedited, labeled as a response.
10. Public corrections log. Every fix is dated and visible.
11. Index weights change only with a dated, public changelog.
12. No party labels anywhere.
13. Score bodies and towns, never individual people. No grades for officials.

### Founder and advocacy
14. The Lexington Center storefront issue is tracked like any other item, under the same rules, with no special framing. It is NOT the featured or seed thread in demos, onboarding, screenshots or marketing. Use a neutral example (a capital project or bylaw change) as the featured demo thread.
15. About page includes a founder disclosure section. Leave the text as a clearly marked placeholder for the owner to write.
16. Do not track or score fire departments or public safety budgets as a category at launch.

### Data and fairness
17. Test group: the 41 towns in `inside-95-towns.csv`. Scrape all 41.
18. Written recaps publish only in beta towns (per-town feature flag). Default beta set: Lexington, Waltham, Stoneham, Arlington. Everything else gets data, statuses, numbers and coverage only.
19. Peer ranking only within the same form of government and a similar size band. Boston and Cambridge get scores but no peer rank.
20. Town meeting and council towns get separate timeliness and follow-through rules (town meeting decides in a few sessions a year).
21. Missing or hard-to-get records are shown as data coverage, separately. They never lower a score.
22. Recaps written before minutes are approved carry an "Unofficial until minutes are approved" tag.

### Residents and safety
23. Resident polls: one response per verified address in that town, results hidden until 50 responses, always show the count, never show a margin of error, "Not a scientific poll" on the page AND on every share image.
24. Private residents named in minutes (public comment speakers) are never named in recaps or search. Use "a resident."
25. Name boards and elected officials only, not town staff.
26. Plain language, about an 8th grade reading level. All UI strings go through an i18n layer so Spanish can be added later.
27. Accessibility: every status chip pairs color with words; real text, not images of text; screen reader labels; WCAG AA contrast.

### Money
28. Recaps, threads, numbers and scores are free forever.
29. Paid: **Common Plus** ($100/yr: alerts, watchlists, archive search, early recap email) and **Common Pro** (multi-town zoning, permit and agenda alerts, exports). Build behind feature flags, off by default.
30. Never take money from a town, candidate, campaign or anyone Common scores. Sponsors never appear next to an item they're involved in.

### Operations
31. Scrapers: public pages only, obey robots.txt, 1 request per second per host max, identify as `CommonBot/0.1 (+https://ourcommon.co/bot)`, no logins, no CAPTCHA workarounds, no paywalls.
32. Keep a private archive of every scraped document with sha256 and retrieval date.
33. Corrections target: confirmed errors fixed within 48 hours.
34. Production deploys stay manual and owner-approved, as they are today.

### Coming back (from the engagement research)
35. Alerts are the core product. At most one alert per person per day unless they opt in to more. Never send the same wording twice in a row. Every subject line and push says what changed ("Article 12 passed 112–64"), never a teaser.
36. Every follower can switch to a Sunday weekly summary instead of per-meeting emails.
37. Ask for a follow right after someone reads a recap, answers a poll or submits a street report.
38. Town pages show "N updates since your last visit" for returning users.
39. Vote-night live mode: on Town Meeting and council vote nights, the town page leads with a live card (tonight's articles, decided so far, happening now, still to come), marked unofficial until minutes are approved.
40. A Stalled feed per town: everything quiet for 180+ days, longest first, each with "See the history," "Ask the board" and Share.
41. Share cards: every thread, recap, vote result and stalled item gets an auto-generated square image and Open Graph image with the status, one number, the source and the link.
42. "Your town in [year]" every December. Town numbers are public; the personal panel is private unless the user shares it.
43. A personal referral link in every email with a count of neighbors who joined. No prizes.
44. No streaks, badges, points, leaderboards, quizzes or infinite feeds. Never set time on site as a goal.
45. Town pages load in under 2 seconds on a mid-range phone.
46. North star metric: weekly active followers per town. Also track follows per user, recap open and click-to-open rates, day 7 and day 30 return, shares and referral signups, unsubscribes per alert type, corrections per 10 recaps.
