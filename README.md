# Cohort Hub

One secure place for a study group's week: timetable, deadlines, course updates and class links, pulled together from the systems the school already runs.

> **Status:** planning and documentation. Private until the first demo and a secrets audit.

Built for the **PSe-6** group at Kauno Kolegija as the project for Software Systems Engineering, and designed to keep running after the course.

## The problem

A student's week is spread over a timetable site, Moodle, e-mail and a student portal. None of them talk to each other, and a room change or a new deadline is easy to miss.

## The approach

The school's IT department is **not** involved, so Cohort Hub never asks for a school password and never needs access the student doesn't already have. It works from things students can legitimately produce themselves: calendar export links, forwarded e-mail, and data a class representative keeps for the whole group. See [docs/integration-strategy.md](docs/integration-strategy.md).

## Planned stack

| Layer | Choice |
|---|---|
| Front end | HTML, CSS and JavaScript, installable as a PWA |
| Back end | Node.js (Express added when the API grows) |
| Database | PostgreSQL on the same server |
| Hosting | Oracle Cloud Always Free (Frankfurt), Caddy for HTTPS, live at cohorthub.rachitmudaliar.dev. See [docs/hosting.md](docs/hosting.md) |
| Quality | Automated tests, GitHub Actions, CodeQL, Dependabot |

## Documents

| Document | What it covers |
|---|---|
| [docs/integration-strategy.md](docs/integration-strategy.md) | How each school system is connected with no help from school IT |
| [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md) | Phases, checklist and decisions |
| [docs/hosting.md](docs/hosting.md) | Where it runs and how it stays fast |
| [docs/showcase-plan.md](docs/showcase-plan.md) | What makes this portfolio-grade, and how it will be presented |

Requirements, data flow diagrams and UML behaviour diagrams are in the course submissions AS1 to AS3. Requirement codes such as FR5.3 are used the same way here.

## Author

Rachit Ratnam Mudaliar, Software Systems, Kauno Kolegija.

## Security

The security plan, the attack tests and the checklist for new code are in [docs/security.md](docs/security.md). To turn on the commit check against leaked secrets: `git config core.hooksPath .githooks`.
