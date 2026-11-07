# Hosting decision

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

## Decision (provisional)

1. **Now:** build the app as a container and static front end. Develop and demo on the free Render and Neon tier if needed.
2. **Before any recruiter sees it:** run it where it is always on. Preferred: Azure (front end on Static Web Apps, API container on App Service) (Azure for Students is confirmed available through the GitHub Student Developer Kit). If not, a small paid always-on instance elsewhere.
3. **Database:** Neon (EU region), kept outside Azure so the project is never tied to one account.
4. **Azure layout:** one resource group for this project (`rg-cohort-hub`) with a budget alert, so it can be removed with one click.

## Speed plan

- The page shell is static and cached by a service worker, so it paints instantly even if the API is waking up.
- The last timetable and deadlines are cached on the device, then refreshed in the background.
- Budget: under 100 KB of JavaScript on first load, no third-party scripts, compressed responses, long-lived caching for assets.
- Target: Lighthouse performance 95 or higher, largest contentful paint under 1.5 s on a mid-range phone over 4G. Measured on the live site, not assumed.

## Domain

`hub.rachitmudaliar.dev` (chosen 8 Nov: short to type), pointing at whichever host is chosen with a single DNS record.
