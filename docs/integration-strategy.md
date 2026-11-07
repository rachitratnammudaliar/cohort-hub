# Integration strategy

**Constraint:** zero help from the school's IT department. No API keys, no admin access, no special permissions.

**Rule 0: students do nothing.** Anything that needs setup is done once by the class rep.
**Rule 1: never handle a school password.** Cohort Hub does not ask for, store or forward credentials for Moodle, e-mail, the timetable site or the student portal.
**Rule 2: only use data a student is already entitled to,** obtained through things the student can create themselves.
**Rule 3: course-level data only.** Dates, rooms, links and deadlines. Never grades or personal academic records.
**Rule 4: every source can fail.** The hub keeps the last good data and says so (FR5.9, FR5.10).

## Operating model (updated 7 Nov)

Most classmates will not set anything up themselves, so **the class rep does the data work once and everyone else just reads.** A student's whole job is to open the site (ideally from the home screen) and look.

| Role | What they do |
|---|---|
| Class rep (Rachit) | Keeps the timetable current, connects the Moodle calendar, pastes in lecturer updates, approves new accounts |
| Student | Opens the hub, sees the week and deadlines, marks things done. Nothing to connect |

## Sources at a glance

| System | What we want | Method (no IT help, no student setup) | Level | Requirement | Main risk | Fallback |
|---|---|---|---|---|---|---|
| Timetable (weekly calendar view) | Classes, rooms, changes | The rep enters the semester pattern once as a recurring template, then records exceptions. Phase 2: upload the weekly screenshot and have the hub suggest entries by text recognition; the rep confirms | L0 to L1 | FR2.1, FR2.3, FR2.6 | Typing errors; screenshot recognition is imperfect | Rep edits by hand |
| Moodle | Deadlines, by course | The rep pastes **one** Moodle calendar export URL. Because the group shares its courses, that one feed covers everyone | L2 | FR5.1, FR5.3 | Private token in the URL; export may be disabled | Upload an `.ics` file or add deadlines by hand (FR3.1) |
| Lecturer calendar invites | Extra sessions, moved or cancelled lessons, online links | The rep drops the `invite.ics` attached to the lecturer's Google Calendar e-mail. The hub reads time, title and online link only (never the guest list), matches the course, and proposes a change; the rep confirms. A later "Updated invitation" has the same UID and a higher sequence number, so it replaces the first | L1 | FR5.4 to FR5.8 | Invite title that matches no course | Rep records the change by hand (FR2.3) |
| Lecturer e-mail updates | Room changes, cancellations, new times | The rep **pastes the text** of an update. The hub proposes the change and the rep confirms it. No mailbox access | L0 plus assist | FR5.4 to FR5.8 | Misreading an update | Rep records the change by hand (FR2.3) |
| Student portal | Nothing automated | Not integrated. The weekly calendar screenshot is the only use, and only as an input to the timetable | L0 | FR1.7 | None | Manual |

Real example (Nov 2026): the Java invite for Thursday 5 Nov 17:05 to 19:35 was an online session, while the regular timetable has Java on Wednesday. Two sources disagree and both are right, so the hub shows the invite as an extra event rather than overwriting the lesson.

Online-class links matter less now that classes are moving on campus. FR2.5 and FR5.5 stay in scope but are low priority.

### Why not the "obvious" routes

- **Gmail API.** `gmail.readonly` is a *restricted* scope. Apps that use it need Google's restricted-scope verification, and apps that store the data on a server also need a security assessment ([Google, Gmail API scopes](https://developers.google.com/workspace/gmail/api/auth/scopes)). A school mail domain can also block third-party apps. Forwarding avoids all of that.
- **Moodle web-service tokens.** They depend on the school enabling the mobile web service, and on handling a token that can do more than read a calendar. The calendar export is narrower and always the student's own.
- **Logging in as the student.** Storing a password for a school system is unsafe and probably breaks the school's rules. Out of scope, permanently.

## How the data flows

```mermaid
flowchart LR
  subgraph Rep[Class rep]
    MC[Moodle calendar export URL]
    PS[Pasted lecturer update]
    UP[.ics upload / timetable screenshot]
    TT[Timetable template and exceptions]
  end
  subgraph Hub[Cohort Hub]
    IN[Import adapters]
    VAL[Validate and de-duplicate]
    DB[(PostgreSQL)]
    API[Express API]
    UI[Dashboard and PWA]
    ICS[Own .ics feed]
  end
  MC --> IN
  PS --> IN
  UP --> IN
  TT --> API
  IN --> VAL --> DB
  API <--> DB
  DB --> UI
  DB --> ICS
```

The class rep model matters: one person keeps the timetable current and everyone else reads it, so most students never connect anything. Adding a Moodle link is optional and personal.

## Design rules for the import code

1. **Adapter per source.** Each source has its own parser behind one interface: `fetch -> parse -> normalise -> upsert`. A broken adapter cannot break the others.
2. **Normalised model.** Whatever the source, events and deadlines land in the same tables with `source`, `source_id` and `last_seen_at`.
3. **Idempotent.** Re-running an import never creates duplicates. Items that disappear from a source are marked, not deleted blindly (FR5.6).
4. **Last good snapshot.** A failed or suspicious import keeps the previous data and raises a flag in the sync status (FR5.9, FR5.10).
5. **Exceptions are reviewed by a person.** Anything the parser can't classify goes to a review queue (FR5.7, FR5.8).
6. **Fixtures and tests.** Each adapter has saved sample inputs and tests, so a layout change shows up as a failing test.

## Security rules specific to integration

- **Outbound fetches (SSRF).** The hub fetches user-supplied URLs, so it must: allow only `https`, resolve the host and refuse private, loopback and link-local addresses, follow no redirects to such addresses, cap the response size and time, and prefer an allow-list of the school's known hosts.
- **Stored feed URLs are secrets.** A Moodle export URL carries a private token. Encrypt it at rest (AES-256-GCM, key from environment variables), never log it, never show it back in full, and let the student delete it at any time.
- **Inbound e-mail webhook.** Accept only requests signed with a shared secret (HMAC), with a timestamp to stop replays. Treat all e-mail content as untrusted input: strip HTML, escape on output, limit size.
- **Least data.** Keep only what the dashboard needs. No grades, no message bodies beyond what's needed to extract a link or a change, with a short retention period.
- **Everything is audited** (FR7.2): imports, source changes, role changes.

## Privacy and rules

- Students' data is personal data under GDPR. Host in the EU, collect the minimum, give every user export and delete, and say plainly what is stored.
- Check the school's IT and acceptable-use rules, and tell the lecturer how the data is obtained. Nothing here bypasses a login or an access control.

## Open questions (need real information, not guesses)

1. What is the timetable site's address, and does it offer a calendar or export link? Does the page need a login?
2. Is Moodle's calendar export enabled for students? (Calendar, then Import or export calendars, then Export calendar.)
3. Do all students in the group share the same Moodle courses, so one calendar feed covers everyone?
4. What do real lecturer updates look like? Collect 10 to 20 examples, with personal details removed, as test fixtures.
5. What does the weekly calendar view look like (one example screenshot, with personal details removed)?

## Build order

1. **Phase 1 (demo):** sign-in and roles, timetable and deadlines by hand, dashboard, `.ics` upload, Moodle URL import, own `.ics` feed.
2. **Phase 2:** timetable adapter, inbound e-mail, change detection and the exceptions queue, PWA and notifications.
3. **Phase 3:** hardening, documentation and the public write-up.
