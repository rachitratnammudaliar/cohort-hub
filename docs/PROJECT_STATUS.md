# Project status

_Last updated: 7 Nov 2026_

## Phases

| Phase | Goal | Target | State |
|---|---|---|---|
| 0 | Repo, plan, docs, empty deploy | 7 to 8 Nov | In progress |
| 1 | Working demo for the course | by about 11 to 15 Nov | Not started |
| 2 | Real integrations, PWA, notifications | late Nov to Dec | Not started |
| 3 | Hardening, write-up, public release | Dec to Jan | Not started |

## Phase 0 checklist

- [x] Private repository `cohort-hub`
- [x] Integration strategy written
- [ ] Neon database created (EU region)
- [ ] Render service created, deploys from `main`
- [ ] Express "hello" server with a `/health` check, tests and CI
- [ ] First live URL

## Phase 1 scope (the demo)

Maps to AS2 requirements: FR1.4, FR1.5 (sign-in and roles); FR2.1, FR2.3, FR2.6 (timetable); FR3.1 to FR3.4 (deadlines); FR4.1, FR4.3 (announcements); FR5.3 (Moodle calendar link); FR6.1 (dashboard); FR7.2 (audit log).

Not in the demo: e-mail parsing, timetable scraping, PWA install, real-time notifications.

## Decisions

| Date | Decision | Why |
|---|---|---|
| 4 Nov | Keep the Data Management Technology project separate (MySQL, PHP) | Different course, different stack and rubric |
| 7 Nov | No school passwords, no Gmail API | Safety, GDPR, and no school IT help |
| 7 Nov | Class rep maintains the shared timetable | Works for the whole group with zero per-student setup |

## Next actions

1. Create Neon and Render accounts and connect them.
2. Scaffold the Express server, tests and CI.
3. Collect real examples of timetable pages and e-mails (see the open questions).
