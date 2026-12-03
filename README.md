# BELeEF Real Estate Prospecting

BELeEF is a real-estate intelligence project intended to help agents discover timely, address-confirmed seller signals across Sydney, NSW. Garage sales, moving sales, downsizing and estate-sale activity can identify opportunities for an agent to investigate—not proof that a homeowner intends to sell.

The project also includes a homeowner-facing Neighbourhood Intelligence dashboard, designed as a useful local-information touchpoint for the BELeEF app. Homeowners see **Garage Sale**, never internal labels such as “Off-Market Lead”.

> **Release status: frontend prototype + developer handover.** The app in this repository uses a hard-coded historical June 2026 snapshot for one Hurstville address. It does not fetch live data, search addresses, scrape listings, score leads, refresh sources, connect to Google Sheets or contact homeowners. Historical records are not current alerts or actionable leads. Earlier private lead-finder scripts and spreadsheets are not part of this release.

## Included

- React 19 / TypeScript / Vite dashboard with Tailwind CSS and shadcn/ui components.
- BELeEF white/black editorial styling with DM Sans and DM Mono.
- Flat, all-visible alert rows grouped into Safety, Infrastructure, Property, Council, Environment and Lifestyle.
- Simple filters; no alert accordions, hero priority bar or per-row urgency badges.
- [Agent prospecting workflow](docs/prospecting-workflow.md), [architecture and implementation status](docs/architecture.md), and [NSW category/source integration reference](docs/neighbourhood-categories.md).
- [GitHub Actions CI template](docs/github-actions-ci.yml) for type-check and production-build validation (not installed as an active workflow).

## Run locally

Requirements: Node.js 22 LTS and pnpm 10.4.1. Use Corepack if pnpm is not already installed.

```bash
git clone https://github.com/caitmelo/beleef-real-estate-prospecting.git
cd beleef-real-estate-prospecting
corepack enable
corepack prepare pnpm@10.4.1 --activate
pnpm install --frozen-lockfile
pnpm dev
```

Open the local URL printed by Vite (normally `http://localhost:3000`). No API keys are needed for the static prototype.

```bash
pnpm check       # TypeScript validation
pnpm build       # Build static frontend + template Node server
pnpm preview     # Preview the built frontend locally
pnpm start       # Serve production build through the template server
```

The static frontend output is `dist/public/`. A static host must rewrite application routes to `index.html`. This release is **not** configured as a GitHub Pages deployment.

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

- Restore or implement source adapters, with official APIs/structured feeds preferred; MCP where available; permitted scraping only as a fallback.
- Confirm provider access, licensing, endpoints, limits and terms. The integration document is a planning reference, not a validated production API catalogue.
- Implement address verification, Sydney eligibility, freshness enforcement, deduplication, listing cross-checks and transparent lead triage.
- Add a backend, private storage, authentication and agent/suburb routing before storing personal data.
- Add authorised Sheets/CRM export and source refresh, with failure/staleness indicators and tests.
- For the homeowner dashboard, enforce its separate three-day freshness rule and display only relevant future events. An unavailable source must not be rendered as “all clear”.

See [the implementation handover](docs/architecture.md) for boundaries and recommended build order.

## Privacy and responsible use

No private lead spreadsheet, Facebook session, Google Sheet ID, browser log, environment secret or account credential is included. The checked-in UI snapshot contains historical property/local-information examples, not a downloadable seller prospect list. Do not commit private lead records, personal contact details, exported CRM data or browser sessions.

Public visibility does not grant permission to collect, redistribute or market to people. Review applicable privacy, direct-marketing and platform requirements before production use. Do not bypass login restrictions, CAPTCHAs or source access controls. API credentials belong in a backend secret store, never in `VITE_*` variables.

## Licence

The code is released under the [MIT licence](LICENSE), consistent with the original project's package metadata. BELeEF branding, third-party content, source data and platform rights are not granted by this code licence.
