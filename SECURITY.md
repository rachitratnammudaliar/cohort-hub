# Security

Cohort Hub is a private student project. If you find a security problem, tell the project owner directly and do not post it publicly. The full plan, the attack list and the checklist for new code are in [docs/security.md](docs/security.md).

Quick checks:

```
npm test                              # includes the attack tests
node scripts/scan-secrets.js          # looks for passwords, keys and tokens
bash deploy/security-check.sh         # on the server: PASS/FAIL report
```

Never commit `.env` files, `*.pem`, `*.key`, database URLs with passwords, or Moodle calendar links with tokens.
