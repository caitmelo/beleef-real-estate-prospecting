# BELeEF Real Estate Prospecting

BELeEF is a real-estate intelligence project intended to help agents discover timely, address-confirmed seller signals across Sydney, NSW. Garage sales, moving sales, downsizing and estate-sale activity can identify opportunities for an agent to investigate—not proof that a homeowner intends to sell.

The project also includes a homeowner-facing Neighbourhood Intelligence dashboard, designed as a useful local-information touchpoint for the BELeEF app. Homeowners see **Garage Sale**, never internal labels such as “Off-Market Lead”.

> **Status:** the agent-facing **suburb lead search** is working (live sources, qualification rules, daily 12 pm pull, CSV, email). It runs on demo data until you add a Serper key and/or Apify token. The homeowner Neighbourhood dashboard at `/neighbourhood` is still the historical June 2026 prototype.

## Suburb lead search

Type one or more suburbs (tick **Include surrounding suburbs** to widen by 1–10 km), press **Find leads**, and the app searches live sources for anyone in that area who is selling, moving, or about to — then pulls the same area again automatically every day at **12:00 pm Sydney time**.

```text
Your suburbs (+ surrounding suburbs within N km)
  → live sources, per suburb:
      Google search via Serper  — public Gumtree ads, Facebook posts/groups/events, GarageSaleFinder, Reddit…
      Gumtree via Apify          — seller phrases × each suburb
      Facebook groups via Apify  — recent posts from the public local groups you list
      Facebook Marketplace via Apify
      + RSS feeds, webhook (Zapier/Make), manual paste, demo data
  → seller signals: selling privately / "no agents", asking for an agent or appraisal,
    preparing to sell, deceased estate, downsizing / aged care, estate sale, moving, garage sale
  → drops agency marketing ("just listed", open homes) and flags likely renters
  → freshness (default 14 days, by original post date)
  → in your area? street address → one record per property; suburb only → kept as a suburb-level lead
  → "already listed?" check (Domain API, optional) → Hot / Warm / Watch score with reasons
  → results page · CSV · email digest
```

Nothing in the area is silently dropped: posts with no clear location or from outside the area go to **Held back**.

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

Open http://localhost:3000, type a suburb, press **Find leads**. With no keys you'll see **demo** results (DEMO badge, invented street names) so you can try the workflow. To get live leads:

1. Get a free key at **serper.dev** (2,500 free searches, no card) and put it in `.env` as `SERPER_API_KEY=…` (copy `.env.example` to `.env`). Restart `pnpm dev`. That alone turns on live Google search across Gumtree, Facebook, GarageSaleFinder and more.
2. Optional, for deeper coverage: create an **apify.com** account, put your token in `.env` as `APIFY_TOKEN=…`, then in **Settings → Live sources** switch on Gumtree, Facebook groups (paste your local public group URLs) and/or Marketplace.
3. **Settings → Other sources** — turn the demo off and press *Remove existing demo leads*.

The first start downloads the NSW suburb list (~5,000 suburbs with map positions) used for the suburb picker and the surrounding-suburbs radius.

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

### Live sources and what they cost

| Source | Key (`.env`) | What it reaches | Cost |
| --- | --- | --- | --- |
| Google search via Serper | `SERPER_API_KEY` | Anything Google has indexed in the last 14 days: public Gumtree ads, public Facebook posts, groups, events and Marketplace pages, GarageSaleFinder, Reddit… | 2 searches per suburb per pull. 2,500 free, then roughly US$1 per 1,000 |
| Gumtree via Apify | `APIFY_TOKEN` | Gumtree AU ads matching seller phrases + suburb | Pay per result (a few US$ per 1,000 ads, depending on the actor) |
| Facebook groups via Apify | `APIFY_TOKEN` | Recent posts in **public** local groups you list | Pay per result |
| Facebook Marketplace via Apify | `APIFY_TOKEN` | Marketplace search results | Pay per result |

**Limits to know:** private Facebook groups and anything behind a login can't be reached — for those, paste posts in via *Add a post* or the webhook. Apify actors are third-party scrapers of public pages run under your account; the actor ID and input are editable in Settings in case an actor changes. Check each site's terms and the Privacy Act / Spam Act before contacting anyone.

### Other options (`.env`)

| Variable | What it switches on |
| --- | --- |
| `SMTP_URL`, `SMTP_FROM` | Email the list after every pull |
| `DOMAIN_API_KEY` | "Already listed for sale?" check via Domain's API — listed properties drop to *Watch* |
| `INGEST_TOKEN` | `POST /api/ingest` webhook so Zapier / Make / your own automations can push posts in |
| `APP_PASSWORD` | Password prompt for the whole app — set this before storing real leads |

Lead data and the suburb list are stored in `data/` on the machine running the app (git-ignored). Suburb data: community-maintained Australian postcode list by Matthew Proctor (github.com/matthewproctor/australianpostcodes), downloaded at first run, not redistributed here.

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

- Validate the Serper queries and Apify actors against live results with real keys and tune keywords.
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
