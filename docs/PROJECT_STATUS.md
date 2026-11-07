# Project status

_Last updated: 7 Nov 2026 (evening)_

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
| 7 Nov | Class rep maintains the timetable, the Moodle feed and pasted lecturer updates; students only read | Most classmates will not set anything up |
| 7 Nov | Lecturer e-mail updates are pasted in and confirmed, not read from a mailbox | Fewer permissions, no forwarding setup, still covers FR5.4 to FR5.8 |
| 7 Nov | Portable container plus static front end; host chosen separately (see hosting.md) | Fast loading and no lock-in |

## Next actions

1. Confirm Azure for Students eligibility and pick the host (see hosting.md).
2. Scaffold the Express server, tests and CI.
3. Collect an example weekly timetable view and a few real lecturer updates (see the open questions).
