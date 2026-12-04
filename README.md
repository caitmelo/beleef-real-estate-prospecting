# BELeEF Real Estate Prospecting

BELeEF is a real-estate intelligence project intended to help agents discover timely, address-confirmed seller signals across Sydney, NSW. Garage sales, moving sales, downsizing and estate-sale activity can identify opportunities for an agent to investigate—not proof that a homeowner intends to sell.

The project also includes a homeowner-facing Neighbourhood Intelligence dashboard, designed as a useful local-information touchpoint for the BELeEF app. Homeowners see **Garage Sale**, never internal labels such as “Off-Market Lead”.

> **Status:** the agent-facing **daily lead system** is now working (scheduler, qualification rules, dashboard, CSV, email). It ships with a demo source so you can test with no keys; connect real sources to get real leads. The homeowner Neighbourhood dashboard at `/neighbourhood` is still the historical June 2026 prototype.

## Daily lead system

Every day at **12:00 pm Sydney time** (configurable) the server pulls posts from your sources, keeps only address-confirmed Greater Sydney seller signals from the last 14 days, scores them and gives you a ranked list — on the dashboard, as a CSV, and optionally by email.

```text
Sources (demo · RSS/Atom feeds · webhook · manual paste)
  → skip anything already seen (original post date is kept)
  → seller keywords (deceased estate, downsizing, estate sale, moving, everything must go, garage sale)
  → 14-day freshness by ORIGINAL post date (missing/future dates held back)
  → street address + suburb + postcode (built-in Sydney suburb table, optional OpenStreetMap lookup)
  → Greater Sydney postcode check
  → one record per property (multiple posts merge)
  → "already listed?" check (Domain API, optional — otherwise shown as unchecked)
  → transparent score → Hot ≥ 65 · Warm 45–64 · Watch < 45
  → today's list · CSV (DD/MM/YYYY) · email digest
```

Posts that can't qualify (no street address, outside Sydney, no post date) land in **Needs address**, so nothing is silently lost.

### Try it in 2 minutes

Requirements: Node.js 22 and pnpm 10 (`corepack enable`).

```bash
git clone https://github.com/caitmelo/beleef-real-estate-prospecting.git
cd beleef-real-estate-prospecting
git checkout feature/daily-lead-system
corepack enable
pnpm install
pnpm dev
```

Open http://localhost:3000 and press **Run now**. The **demo source** is on by default, so you'll get a sample list straight away (DEMO badge, invented street names). Then:

1. **Settings → Add a post** — paste a real post you've seen (e.g. from a Facebook group you're in) and press *Add & pull now*.
2. **Settings → RSS / Atom feeds** — add any feed you're allowed to read.
3. **Settings → Daily pull** — change the time (default 12:00 Australia/Sydney).
4. Switch the demo feed off and press *Remove existing demo leads* once real sources are flowing.

```bash
pnpm run-now   # one pull from the terminal, prints the list
pnpm test      # rule tests (address, 14-day window, Sydney, dedupe, CSV dates)
pnpm check     # TypeScript
pnpm build && pnpm start   # production server (same timer)
```

### Keeping the 12 pm timer running

The timer lives inside the server, so the app has to be running at pull time.

- **On your computer:** leave `pnpm dev` (or `pnpm start`) running. If the computer was asleep at 12, *Catch up missed pulls* runs it as soon as the app starts again.
- **Always on:** deploy `pnpm build && pnpm start` to any Node host with a persistent disk (Render, Railway, Fly.io, a small VPS). Set `HOST=0.0.0.0`, `APP_PASSWORD`, and `DATA_DIR` on the persistent volume.
- **External scheduler instead:** run `pnpm run-now` from cron or Windows Task Scheduler.

### Optional connections (`.env` — copy `.env.example`)

| Variable | What it switches on |
| --- | --- |
| `SMTP_URL`, `SMTP_FROM` | Email the list after every pull (Settings → Email the list) |
| `DOMAIN_API_KEY` | "Already listed for sale?" check via Domain's API — listed properties drop to *Watch*. Confirm your Domain plan covers listing search. |
| `INGEST_TOKEN` | `POST /api/ingest` webhook so Zapier / Make / Apify can push posts in |
| `APP_PASSWORD` | Password prompt for the whole app — set this before storing real leads |

### Where real leads come from

The system doesn't scrape sites behind logins. Routes in:
- **Facebook groups you belong to:** paste posts via *Add a post*, or have an automation you're authorised to run (Zapier/Make flow, an Apify actor under your own account) post to the webhook.
- **RSS/Atom feeds:** community noticeboards, council event feeds, newsletter feeds.
- **Anything with an export:** send JSON `{ "text", "url", "publishedAt", "source" }` to the webhook.

Lead data is stored in `data/store.json` on the machine running the app (git-ignored).

## Included

- React 19 / TypeScript / Vite dashboard with Tailwind CSS and shadcn/ui components.
- BELeEF black/white styling matched to beleef.com.au, set in Inter (self-hosted).
- Flat, all-visible alert rows grouped into Safety, Infrastructure, Property, Council, Environment and Lifestyle.
- Simple filters; no alert accordions, hero priority bar or per-row urgency badges.
- [Agent prospecting workflow](docs/prospecting-workflow.md), [architecture and implementation status](docs/architecture.md), and [NSW category/source integration reference](docs/neighbourhood-categories.md).
- [GitHub Actions CI template](docs/github-actions-ci.yml) for type-check and production-build validation (not installed as an active workflow).

## Enable GitHub Actions CI

The GitHub connection used for this release cannot write workflow files. To enable CI, an authorised repository maintainer can copy `docs/github-actions-ci.yml` to `.github/workflows/ci.yml` and commit it using an account/token with workflow permissions. Local install, type-check, build and production HTTP smoke checks passed before publication.

## Prospecting quality rules

1. **Confirmed street address is mandatory.** No address = no lead. Keep incomplete candidates separate from the lead list.
2. **14-day rolling window.** Use the original source publication time, not a re-scrape timestamp. Older signals are cold.
3. **Sydney only for the initial prospecting scope.** NSW-wide address routing is a future dashboard target, not implemented coverage.
4. **Do not re-scrape existing records unnecessarily.** Cache by source ID and URL; retain provenance and verification timestamps.
5. Search authorised Facebook sources one keyword at a time: `garage sale`, `moving`, `everything must go`, `downsizing`, `deceased estate`.
6. Cross-check the property against authorised property-listing sources before classifying it as potentially off-market. Failed checks mean “unverified”, not “off-market”.
7. Use `DD/MM/YYYY` in agent-facing exports. Store machine timestamps as ISO 8601 with an explicit time zone.
8. A signal requires agent review. Do not infer that the resident is selling, vulnerable or willing to receive marketing.

## Production work still required

Done in the daily lead system: freshness enforcement, address/Sydney gates, dedupe, listing cross-check hook, transparent triage, scheduled refresh, CSV export, optional password. Still open:

- Connect real, authorised sources (feeds, webhook automations) and retire the demo source.
- Confirm Domain API plan/endpoint for listing search; validate against live responses.
- Proper multi-user accounts and agent/suburb routing (currently one shared password).
- Database-backed storage if volume grows beyond a single JSON file; Sheets/CRM export.
- For the homeowner dashboard, enforce its separate three-day freshness rule and display only relevant future events. An unavailable source must not be rendered as “all clear”.

See [the implementation handover](docs/architecture.md) for boundaries and recommended build order.

## Privacy and responsible use

No private lead spreadsheet, Facebook session, Google Sheet ID, browser log, environment secret or account credential is included. The checked-in UI snapshot contains historical property/local-information examples, not a downloadable seller prospect list. Do not commit private lead records, personal contact details, exported CRM data or browser sessions.

Public visibility does not grant permission to collect, redistribute or market to people. Review applicable privacy, direct-marketing and platform requirements before production use. Do not bypass login restrictions, CAPTCHAs or source access controls. API credentials belong in a backend secret store, never in `VITE_*` variables.

## Licence

The code is released under the [MIT licence](LICENSE), consistent with the original project's package metadata. BELeEF branding, third-party content, source data and platform rights are not granted by this code licence.
