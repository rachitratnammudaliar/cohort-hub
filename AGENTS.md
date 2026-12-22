# AGENTS.md — Cohort Hub

Instructions for any AI coding agent (Codex, Claude Code, Copilot, Cursor and others) working in this repository.

## What this is
PSe-6 Academic Information Integration and Cohort Hub: a web app for Rachit's study group at Kauno Kolegija (timetable, deadlines, course updates, class links). It is his Software Systems Engineering course project and portfolio piece. Live at https://cohorthub.rachitmudaliar.dev (story page at `/`, the app at `/app`). The Data Management Technology project (PHP and MySQL) is served under `/dmt/`.

## Stack and hosting
- Dependency-free Node.js server (`server/`), SQLite store, front end in `web/`. Tests: `npm test` (Node's built-in test runner).
- Hosted on his Oracle Cloud Always Free ARM server (Frankfurt), behind Caddy (HTTPS) with a systemd service. Deploy files are in `deploy/`; see `docs/hosting.md`. Zero cost is a hard rule: stay on Always Free.
- `.github/workflows/ci.yml` runs the tests on every push and pull request; CodeQL scans weekly.

## Rules for this project
- Security first: follow `SECURITY.md` and `docs/security.md`. Check every change against the common attacks on AI-built apps (admin routes, changing IDs in URLs, exposed keys, XSS in names, file uploads, `.env` in Git, rate limits). `scripts/scan-secrets.js` must stay clean.
- Only the class rep (Rachit) edits data; students read. Accounts are approved by the rep. Keep the English and Lithuanian text and light/dark themes working.
- Collect the minimum personal data; no grades are stored for other students.
- phpMyAdmin at `/dmt-admin/` stays off by default (`sudo dmt-admin on` / `off` on the server).
- Make changes on a branch and open a pull request; check the live site after deploying (the main paths must return 200, and look at it on a phone width).

## Working with Rachit (applies to every task in this repo)

- **Owner:** Rachit Ratnam Mudaliar, Software Systems student at Kauno Kolegija (Kaunas, Lithuania) and freelance developer. Works on a MacBook Air (macOS, Safari, Terminal) and a Samsung Galaxy A36 (Android).
- **Commits:** every commit is credited only to him: `git -c user.name="Rachit Ratnam Mudaliar" -c user.email="rachitratnam@gmail.com" commit ...`. Never add AI co-author lines, "Generated with" lines or bot committers. AI showing up in Contributors looks unprofessional to him.
- **Secrets:** never read, print, commit or ask for keystores, signing keys, passwords, tokens or `.env` files. If one is pasted, tell him to rotate it.
- **Costs:** zero. No paid services, plans or upgrades without his explicit yes.
- **Talking to him:** short, direct, step by step. Commands and drafts in copyable code blocks, one per step. Actionable advice over explanation.
- **Done means checked:** run the tests and look at the result before saying anything works. Report what changed, what was tested, issues found and suggestions.
- **Ask first** before anything irreversible, anything that sends messages or spends money, or anything outside this repo.
