# Project status

_Last updated: 30 Nov 2026 (evening)_

## Phases

| Phase | Goal | Target | State |
|---|---|---|---|
| 0 | Repo, plan, docs, empty deploy | 7 to 8 Nov | In progress |
| 1 | Working demo for the course | about 18 Nov (finish early, about 10 days of work) | Not started |
| 2 | Real integrations, PWA, notifications | late Nov to Dec | Not started |
| 3 | Hardening, write-up, public release | Dec to Jan | Not started |

## Phase 0 checklist

- [x] Private repository `cohort-hub`
- [x] Integration strategy written
- [x] Timetable engine (weekly template, exceptions, change history) seeded from the real PSe-6 week, with tests
- [x] Calendar-invite reader (`.ics`) with update and cancel handling, with tests
- [x] PostgreSQL database `cohorthub` created on the Oracle server (replaces Neon)
- [x] Host created: Oracle Cloud Always Free VM in Frankfurt (replaces Azure Container Apps, 25 Nov)
- [x] Subdomain `cohorthub.rachitmudaliar.dev` with automatic HTTPS certificate
- [x] Deploy by `git pull` and systemd restart (no container needed)
- [x] Node server with `/api/health`, tests and CI
- [x] First live URL: https://cohorthub.rachitmudaliar.dev

## Version 1 (30 Nov): student page, admin page, API

- [x] Student page: lesson happening now or next (room shown large), later today, deadlines, announcements, week view; English and Lithuanian button
- [x] Admin page `/admin` for the class rep: room change or cancellation (FR2.3), deadline (FR3.1), announcement (FR4.1), remove entries, recent activity
- [x] API: public reads (`/api/overview`, `/day`, `/week`, `/lessons`); admin sign-in with lockout, CSRF checks, strict validation, audit log
- [x] SQLite database in the service's private folder (no packages); tables: exceptions, assignments, announcements
- [x] Admin password set on the server (`scripts/make-admin-hash.js --generate`)
- [x] Front page redesigned: tiles with nothing to show are hidden, tiles open the week, today and tomorrow, deadlines and announcements; showcase section; sizes scale with the screen
- [ ] Moodle and calendar import, PostgreSQL if more than one editor is ever needed

## Version 1.1 (30 Nov): accounts, roles, auto-deploy

- [x] Account request with admin approval (FR1.1, FR1.2); no e-mail domain check, the class rep approves each person
- [x] Sign-in for students and lecturers with lockout, same message for unknown and known e-mails, audit log (FR1.4, FR1.5)
- [x] Lecturer panel limited to the lecturer's own courses: deadlines and announcements (FR3.1, FR4.1); other courses are refused and logged
- [x] Student "mark as done" for deadlines (FR3.4); done items leave the student's tiles
- [x] Account list in `/admin`: approve (with courses for lecturers), reject, disable, delete; disabling ends the session at once
- [x] Auto-deploy: the server checks GitHub every minute, deploys a `main` commit only when the tests passed, and goes back if the site does not start (`deploy/`)
- [x] Privacy notice page `/privacy` in English and Lithuanian
- [ ] Password reset (for now the class rep deletes and re-approves the account)
- [ ] Database and audit-log backups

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
| 8 Nov | Lecturer calendar invites (`invite.ics`) are a first-class source, next to pasted text | Lecturers already send Google Calendar invites and updates; they carry exact times and a UID, so an update replaces the original |
| 8 Nov | Sign-in with the school Google account, restricted to `@go.kauko.lt`; no passwords, no e-mail cost | Students already have it; the basic sign-in scopes need no Google verification. Fallback: one-time e-mail link on a free tier |
| 8 Nov | Moodle deadlines: same courses for the whole group, so one feed. Export availability still to be tested on the rep's Moodle | Falls back to `.ics` upload or manual entry |
| 8 Nov | Azure for Students is available (GitHub Student Developer Kit) | Hosting on Azure; database stays on Neon |
| 11 Nov | Host: Azure Container Apps (Express in a container), Germany West Central, not Static Web Apps | Static Web Apps regions are blocked by the student policy; AS1 specifies Express. See hosting.md |
| 30 Nov | Version 1 stores data in SQLite (built into Node), not PostgreSQL; one editor (the class rep) and about 25 readers | No packages to install or patch, nothing to attack over the network, one file to back up. PostgreSQL stays available for later |
| 30 Nov | Front-end design chosen: bento tiles (template shared by the owner), live class data, English and Lithuanian, light and dark | Final front-end template; other templates not needed |
| 30 Nov | Students read without an account; accounts are optional and only add "mark as done" and, for lecturers, editing their own courses | Timetable and deadlines are class information, not personal data |
| 30 Nov | Accounts are approved by the class rep, not checked against an e-mail domain; the `go.kauko.lt` domain is not used | Simple, no dependency on the school's mail system |
| 30 Nov | Auto-deploy works by the server asking GitHub, not by GitHub logging in to the server | No key or secret to leak; only tested commits are deployed |
| 8 Nov | Address `hub.rachitmudaliar.dev` | Short for classmates to type, product name stays Cohort Hub |
| 25 Nov | Host: Oracle Cloud Always Free VM, Caddy, PostgreSQL on the same server; address `cohorthub.rachitmudaliar.dev` | Azure custom domain failed and the credit expires; the Oracle server is free for good. See hosting.md |
| 8 Nov | Group is about 25 students, all students, plus the rep | Sizing and roles |

## Next actions

1. Rep tests the Moodle calendar export (Calendar, Import or export calendars, Export) and reports yes or no. Do not share the link.
2. Set up database backups on the server.
3. The timetable and exceptions API on top of `src/core`, tests and CI.
4. Add the real deadlines in `/admin`, invite the group, approve accounts.
5. Backups, password reset, Moodle calendar import.

## Security (29 Nov 2026)

- [x] Hardened web server (strict headers, safe file serving, rate limit, host check, request limits)
- [x] Tested security modules: passwords, sessions, CSRF, validation, escaping, lockout, audit chain, e-mail rule, safe outside requests
- [x] Secret scan in pre-commit hook and CI, CodeQL, Dependabot
- [ ] Run `deploy/harden-server.sh` on the server
- [ ] Wire each module into its endpoint as it is built (checklist in docs/security.md)
