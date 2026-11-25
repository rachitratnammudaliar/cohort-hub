# Hosting decision

> **Update, 25 Nov 2026:** hosting moved to a free Oracle Cloud server. See "Decision (25 Nov 2026)" below. The 11 Nov decision is kept as history.

**Goal:** a site with about 100 visits a month that still loads fast, because it will be shown to hiring managers. A cold, slow first load would hurt more than any missing feature.

## Principle: portable, then host anywhere

- The API ships as a **container image** (`Dockerfile`) and reads all settings from environment variables.
- The front end is **static files** on a CDN.
- Neither depends on one cloud, so moving between hosts is an afternoon's work, not a rewrite.

## Candidates

| Option | Good | Watch out |
|---|---|---|
| **Azure Static Web Apps (Free)** for the front end | Global CDN, free HTTPS, GitHub Actions deploy. Free plan: 2 custom domains and 250 MB per app, managed Functions only, no SLA ([Microsoft Learn](https://learn.microsoft.com/en-us/azure/static-web-apps/plans)) | The API would have to be Azure Functions, not our Express container |
| **Azure App Service** for the API container | Always on, so no cold start. One App Service plan can host several apps | Costs money unless the student credit covers it |
| **Azure for Students** | $100 credit for 12 months, charged against usage ([Microsoft Learn](https://learn.microsoft.com/en-au/azure/education-hub/azure-dev-tools-teaching/azure-students-program)) | Eligibility with a Lithuanian school e-mail is **not confirmed**. Must be checked |
| **Render (free)** + **Neon (free)** | No cost, simple. Render free instances share 750 hours a month across the workspace | Free web services go to sleep when idle, so the first visit after a quiet period is slow |

## Decision (25 Nov 2026): Oracle Cloud Always Free

Azure Container Apps was dropped: the custom-domain setup failed and the student credit expires, which breaks the EUR 0 rule. Cohort Hub now runs on one Oracle Cloud Always Free virtual machine.

1. **Server:** Ampere A1, 2 OCPU, 12 GB RAM, 50 GB disk, Ubuntu 26.04, region Frankfurt (`eu-frankfurt-1`).
2. **Application:** Node.js (`server/server.js`, no dependencies yet) run by systemd as `cohort-hub.service`, listening on `127.0.0.1:3000`.
3. **HTTPS and address:** Caddy in front, with a free Let's Encrypt certificate that renews itself. Address: `cohorthub.rachitmudaliar.dev` (A record to the server).
4. **Database:** PostgreSQL 18 on the same server, database `cohorthub`, user `cohort`. The connection string is kept in a private file on the server and never committed.
5. **Backups (AS2 NFA18):** the code is in this repository. Database dumps are still to be set up before the demo.
6. **Cost:** EUR 0. No card upgrade; the account stays on Always Free. A budget alert warns if anything is ever charged.
7. **Deploy:** `git pull` and `sudo systemctl restart cohort-hub` on the server. Deploy files are in `deploy/`.

Risks: Oracle can reclaim an idle free server, so keep it in use and keep copies of the data elsewhere. The free allowance was reduced to 2 OCPU and 12 GB in June 2026.

## Earlier decision (11 Nov 2026, replaced)

Azure Static Web Apps is not usable on the Azure for Students subscription: it is offered in only five regions and none of them is on the subscription's allowed list (Sweden Central, Belgium Central, Norway East, Italy North, Germany West Central). AS1 also specifies an Express backend, so plain function handlers would contradict AS1 to AS3.

1. **Application:** Node.js and Express in a container on **Azure Container Apps**, Consumption profile (scales to zero), region **Germany West Central**, resource group `rg-cohort-hub`. Created 11 Nov 2026 with the quickstart image; the real image replaces it later. Logging destination is "Don't save logs" because express environments reject the Azure Monitor log setting.
2. **Database:** PostgreSQL on Neon, EU region, kept outside Azure.
3. **Backups (AS2 NFA18):** a scheduled job exports the database daily and keeps the last 7; a restore is tested before the demo.
4. **Address:** `hub.rachitmudaliar.dev`, a CNAME to the container app plus a TXT record for domain verification, with an Azure managed certificate (HTTPS, NFA26).
5. **Cost:** EUR 0. The subscription has no card; credit of USD 100 expires on 8 Nov 2027 and must be renewed or the subscription is disabled.

Fallbacks if Container Apps stops working: Azure App Service (paid from credit), or Render free web service in Frankfurt.

## Speed plan

- The page shell is static and cached by a service worker, so it paints instantly even if the API is waking up.
- The last timetable and deadlines are cached on the device, then refreshed in the background.
- Budget: under 100 KB of JavaScript on first load, no third-party scripts, compressed responses, long-lived caching for assets.
- Target: Lighthouse performance 95 or higher, largest contentful paint under 1.5 s on a mid-range phone over 4G. Measured on the live site, not assumed.

## Domain

`hub.rachitmudaliar.dev` (chosen 8 Nov: short to type).
