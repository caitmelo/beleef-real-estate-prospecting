# BELeEF Real Estate Prospecting

A working, on-demand agent workspace for fresh, address-confirmed Sydney seller signals. React 19, TypeScript, Express, tRPC, Drizzle/MySQL and Manus OAuth. The interface follows BELeEF's DM Sans typography, white/black/grey surfaces and wordmark.

**Release 0.2.0 replaces the historical dashboard prototype with a real backend and live collector.** There are no hard-coded production leads. A signal is a reason to investigate, not proof that someone intends to sell.

## What works

- On-demand collection from the public [GarageSaleFinder Sydney results](https://www.garagesalefinder.net.au/browse/sydney-city-nsw-2000/50km), with saved scan progress and failure history.
- Original publication timestamps, a rolling **seven-day** window, and separate sale dates. Re-fetching cannot make an old post fresh.
- Strict visible-address confirmation through backend Google geocoding: street number, street, suburb, state, postcode and eligible Greater Sydney council.
- **No address = no lead.** Hidden addresses, ambiguous matches and unverified dates remain candidates. Approximate coordinates are never used to reveal hidden numbers.
- Private per-user storage, notes and New / Reviewing / Contacted / Dismissed stages.
- Source-ID deduplication and one property per lead, preserving multiple source links.
- Authorised Facebook/Gumtree post imports with original-date and visible-address evidence.
- Explicit candidate rechecks, cached source collection and safe CSV download with DD/MM/YYYY dates and formula-injection protection.
- Manual property-listing evidence: known active listings are excluded; unchecked properties are explicitly labelled.

## Source boundaries

| Source or service | Release status |
|---|---|
| GarageSaleFinder | Live public HTML collector; first results page, up to 60 records, Sydney CBD + 50 km discovery then council verification. Not exhaustive Sydney coverage. |
| Google geocoding | Backend confirmation through the configured Manus Maps proxy. |
| Facebook | Authorised manual import only. No group/Marketplace scraper is connected. Search keywords separately. |
| Gumtree | Manual import only; automated access returned HTTP 403 and was not bypassed. |
| Property portals | Agent-entered checks/evidence URLs; no licensed listing API is connected. “Not found” is not proof of off-market status. |
| Sheets / CRM | CSV download only; no direct connector or automatic outreach. |
| Scheduled collection | Not enabled. Runs start from the app button, not an unattended schedule. |

The index cache lasts 15 minutes, full details 24 hours (protected-address details two hours), and successful address verification seven days. Repeated requests reuse the active/recent scan. Workspace polling reads stored data; it does not scrape sources.

## Run locally

Requirements: Node.js 22 LTS, pnpm 10.4.1, a MySQL-compatible database, configured OAuth, and backend Maps credentials. **This is a full-stack application, not a static GitHub Pages site or zero-configuration demo.** The hosted Manus project already has its own private configuration; none is included here.

```bash
git clone https://github.com/caitmelo/beleef-real-estate-prospecting.git
cd beleef-real-estate-prospecting
corepack enable
corepack prepare pnpm@10.4.1 --activate
pnpm install --frozen-lockfile
cp .env.example .env
# Fill the placeholders in .env with your own private deployment configuration.
pnpm db:push
pnpm dev
```

Open the address printed by the server, normally `http://localhost:3000`, and sign in. An unconfigured deployment shows no private workspace; it does not fall back to fake leads. See [deployment and architecture](docs/architecture.md) for environment requirements and migration notes.

```bash
pnpm check   # TypeScript
pnpm test    # Isolated Vitest regression suite; no test inserts in the live database
pnpm build   # Browser bundle + backend bundle
pnpm start   # Production Express server
```

Deploy the backend and `dist/public` together on a persistent Node host with HTTPS, environment secrets and database access. Do not deploy only the static frontend. Source providers and OAuth redirects must be reachable from that host. The in-process collector is suitable for this bounded on-demand release; larger production workloads need a durable worker/queue and provider-approved access.

## Validation

The release's regression suite covers freshness boundaries, future/missing dates, protected addresses, geocoding mismatch/precision, Sydney gates, deduplication, safe CSV, authenticated user scoping, imports, failed-detail retention and simultaneous scan requests. Real source collection, database persistence, cached re-use and CSV row reconciliation were also checked in the private managed workspace. Browser sign-in was not completed during delivery; authenticated browser end-to-end validation remains outstanding.

[GitHub Actions CI template](docs/github-actions-ci.yml) is provided under `docs`, not installed as an active workflow: the current connector cannot push `.github/workflows`. A maintainer with workflow permission can copy it to `.github/workflows/ci.yml`.

## Documentation

[Agent workflow](docs/prospecting-workflow.md) · [Architecture and deployment](docs/architecture.md) · [Security and responsible use](SECURITY.md). The earlier [NSW homeowner category reference](docs/neighbourhood-categories.md) is a planning document only, not a connected feed catalogue. Homeowner alerts have a separate three-day freshness rule and are not this release's prospecting UI.

## Privacy and licence

The public repository contains source code and synthetic unit-test fixtures, never the live prospect database, private notes, lead CSVs, source sessions, sheet identifiers, runtime metadata or credentials. Review provider terms, privacy and direct-marketing requirements before commercial use. No homeowner messages or marketing are sent.

Code is [MIT-licensed](LICENSE). BELeEF branding, third-party content, source data and platform rights are not granted by that licence. The wordmark is included solely for this BELeEF project; self-hosters can substitute their own brand asset.
