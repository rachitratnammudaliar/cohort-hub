# Showcase plan

The aim is a project that a hiring manager can judge in five minutes and a technical interviewer can probe for an hour.

## What "portfolio-grade" means here

| Signal | What proves it |
|---|---|
| It is real | A live URL, real classmates using it, a visible changelog |
| It is engineered | Tests, CI on every push, migrations, a reproducible local setup |
| It is secure | A written threat model, the security rules actually implemented, `npm audit` and CodeQL clean |
| It is documented | A clear README, an architecture diagram, short decision records |
| It is explained | A case study: the problem, the constraints, the decisions, what went wrong |

## Evidence to collect as we go

- Architecture diagram and data flow diagram (reuse the AS2 DFDs).
- Decision records for choices like "forwarding instead of the Gmail API".
- Screenshots and a short screen recording of the dashboard.
- A changelog and tagged releases (`v0.1-demo` and onward).
- Real numbers, recorded as they happen: number of active users, imports run, import success rate. **Only real figures go on the resume.**

## Where it will appear

1. **Resume:** two or three bullets built from the real numbers.
2. **Portfolio site:** a case study with the problem, the constraint (no help from school IT), the architecture and the lessons.
3. **Course presentation:** the same story, plus a live demo from the preview version.
4. **GitHub:** the repo made public after a secrets audit of the history, with a clean README.

## Definition of done for Phase 3

- [ ] Live, stable and used by the group
- [ ] CI green, tests covering the import adapters and the security rules
- [ ] Threat model and privacy notice written
- [ ] README and architecture diagram polished
- [ ] Case study published
