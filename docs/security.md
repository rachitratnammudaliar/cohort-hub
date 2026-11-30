# Security plan

Cohort Hub holds names, university e-mail addresses, timetables and private integration links, so security is part of the design from the first line of code. This page says what can go wrong, what stops it, and where the proof is. Every row marked **tested** has an automatic test in `test/security.test.js`.

## 1. The 14 attacks on AI-built apps, and the answer to each

| # | Attack | What stops it | Where |
|---|---|---|---|
| 1 | Type `/admin` in the address bar | Every admin route checks the role on the server (FR1.5). Unknown paths and dot-files return nothing | `server.js`; **tested** |
| 2 | Change the ID in the URL to see another person's record | Every read and write checks that the record belongs to the user's cohort and role. Wrong owner gives 404, not 403, so IDs cannot be probed | endpoint checklist (section 4) |
| 3 | Find an API key in the browser code | Moodle, e-mail and database secrets exist only on the server, in `/etc/cohort-hub.env` (root only). The repo scanner blocks keys from being committed | `scan-secrets.js`; **tested** |
| 4 | Edit a value (price, status) in the browser | The server never trusts the browser: it validates every field again and recomputes everything | `validate.js`; **tested** |
| 5 | Send impossible values (-1, 1e21, NaN) | Strict types, minimum and maximum for every number, date and time | `validate.js`; **tested** |
| 6 | Fake a payment | The hub takes no payments. If this ever changes, payment status is only set by the payment provider's signed message | n/a |
| 7 | Use one action or code 100 times | Rate limits per address; reset links work once and expire after 60 minutes (FR1.10) | `ratelimit.js`; **tested** |
| 8 | Make yourself admin when signing up | Unknown fields are rejected, so `"role":"admin"` is an error. The role is set only by the server. New accounts are "pending" until the administrator approves (FR1.2) | `validate.js`; **tested** |
| 9 | Guess the login code or password | Passwords hashed with scrypt; 6-character minimum, most common passwords refused (no other composition rules, by the owner's choice); lockout that doubles each time; the same message for unknown and known accounts; rate limit per address | `passwords.js`, `ratelimit.js`; **tested** |
| 10 | Prompt injection into an AI feature | There is no AI feature. If one is added later, it gets read-only access and its output is treated as untrusted text | n/a |
| 11 | Put a `<script>` in a name or message | Output escaping, links limited to http(s), and a Content-Security-Policy that forbids inline scripts, so even a missed case cannot run | `escape.js`, `headers.js`; **tested** |
| 12 | Upload a file that is not a picture | No uploads exist. If added: check type by content, limit size, store outside `web/`, never run or serve as HTML | rule |
| 13 | Find `.env` or keys in Git or on the site | `.gitignore` blocks them; pre-commit hook and CI scan every commit; the web server refuses dot-files and unknown file types | `scan-secrets.js`, `server.js`; **tested** |
| 14 | Send SQL through a form | Only parameterized queries (`$1, $2`); a test fails the build if SQL is built from text; the database user has limited rights | test; **tested** |

## 2. More attacks that matter for this app

| Attack | What stops it | Where |
|---|---|---|
| Another website makes the browser change data (CSRF) | Origin check, JSON-only bodies, `SameSite=Strict` cookie | `csrf.js`; **tested** |
| Stolen or reused session | Random 256-bit token, only its hash is stored, `HttpOnly` + `Secure` + `__Host-` cookie, idle timeout 30 min, absolute 12 h, new token on every sign-in, all sessions closed on password change | `sessions.js`; **tested** |
| Make the server fetch an internal address (SSRF) through the "paste a Moodle link" feature | Only https, standard port, every resolved address must be public, redirects re-checked, size and time limits | `ssrf.js`; **tested** |
| Register with someone else's or a fake e-mail | Only listed university domains, ASCII only, one `@`, no look-alike letters; account stays pending until the administrator approves | `email.js`; **tested** |
| Clickjacking (hidden page frame) | `frame-ancestors 'none'` and `X-Frame-Options: DENY` | `headers.js`; **tested** |
| Path tricks to read server files (`..%2f`, symlinks, null bytes) | Normalised path, `realpath` check inside `web/`, only known file types | `server.js`; **tested** |
| Fake `Host` header | Only the real host name is answered | `server.js`; **tested** |
| Fake client address to dodge the rate limit | `X-Forwarded-For` is trusted only from the local proxy, which overwrites it | `server.js`; **tested** |
| Huge or slow requests | 8 KB headers, 15 s request time limit, 1 MB at the proxy, 100 KB for JSON bodies | `server.js`, `body.js`; **tested** |
| Prototype pollution in JSON | Keys like `__proto__` and `constructor` are refused at any depth | `body.js`; **tested** |
| Someone edits the audit history to hide a change | Each record contains the hash of the previous one; `verifyChain()` shows where it was cut | `audit.js`; **tested** |
| Passwords or tokens end up in logs | Logs keep the path only (no query string), and the audit log hides any field named like a secret | `server.js`, `audit.js`; **tested** |
| Spreadsheet formulas in exported data (`=HYPERLINK(...)`) | Cells starting with `= + - @` are neutralised | `escape.js`; **tested** |
| Error pages that reveal the server | Errors give a short fixed message; details go to the log only | `server.js`; **tested** |
| Break-in through the server (SSH guessing, old software) | SSH keys only, `fail2ban`, automatic security updates, firewall allows only 22, 80, 443 | `deploy/harden-server.sh` |
| The app is broken into | It runs with no privileges, a read-only file system and a small system-call list; PostgreSQL accepts only local connections | `deploy/cohort-hub.service` |
| Data lost | Nightly database backup kept 14 days; later also a copy off the server | `deploy/harden-server.sh` |
| Bad library (supply chain) | The server has **no dependencies**, so there is nothing to poison. If one is added later: Dependabot, `npm audit` in CI and CodeQL scanning | `.github/` |
| Admin account taken over | Strong password rules, lockout, audit log of every sign-in and denied access, optional two-step sign-in planned (phase 3) | plan |

## 3. What is in place today and what comes with the build

- **Live now:** strict headers, HTTPS only, safe static file serving, rate limit, host check, request limits, no data-changing routes at all (GET and HEAD only).
- **Built and tested, waiting for the endpoints:** passwords, sessions, CSRF, validation, escaping, lockout, audit chain, e-mail rule, safe outside requests, body reader.
- **Server script, run once:** `deploy/harden-server.sh` (updates, fail2ban, SSH keys only, kernel settings, secret file permissions, backups, hardened service, rollback if the site stops answering). `deploy/security-check.sh` prints a PASS/FAIL report any time.
- **Later (phase 3):** two-step sign-in for the administrator, off-server encrypted backups, a short penetration test with a free scanner (OWASP ZAP) before the public release.

## 4. Checklist for every new endpoint

Nothing is merged until every line is true:

1. The route says which roles may use it, and the server checks it (not only the menu).
2. Every record is looked up **with the user's cohort**, never by ID alone.
3. The body goes through `validate()` with a schema; no field is accepted that the form does not offer.
4. Data-changing routes call `checkCsrf()` and need a valid session.
5. Database access uses `$1, $2` parameters only.
6. User text shown on a page is placed with `textContent` (or `escapeHtml`), never `innerHTML`.
7. The action writes an audit record (who, what, which address); no secrets in it.
8. Wrong input, wrong owner and wrong role each have a test, in the same pull request.
9. Responses contain only the fields the screen needs (no password hash, no internal IDs of other cohorts).
10. Any outgoing request to a user-supplied address uses `safeFetch()`.

## 5. If something goes wrong

1. **Key or token leaked** (in Git, a screenshot, a chat): treat it as public. Replace it first (Moodle: reset the calendar export token; GitHub: delete and create the deploy key; database: `ALTER ROLE cohort PASSWORD ...` and update `~/.cohort_db_url`), then clean the history.
2. **Account taken over:** disable the account (FR1.6), which closes all its sessions, check the audit history (FR7.3), reset the password.
3. **Site behaves strangely:** `sudo journalctl -u cohort-hub -n 200`, then `bash deploy/security-check.sh`. Restoring is `git pull` on a known good commit and `sudo systemctl restart cohort-hub`.
4. **Data leaked:** personal data of students falls under the GDPR. Tell the lecturer and the data owner at once; the 72-hour rule starts when the leak is found.

## 6. Privacy

Only the data the screens need is stored: name, university e-mail, role, cohort. The server is in Frankfurt (EU). Passwords are never stored, only hashes. Integration tokens (Moodle, e-mail) will be stored encrypted, with a key that is kept outside the database. Accounts are removed when a student leaves the group (A5, FR1.6).
