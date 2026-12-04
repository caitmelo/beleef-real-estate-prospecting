# Architecture and Developer Handover

## Current implementation

The agent hot lead list is a running collector, not only a prototype.

- `pnpm dev` starts one process: the API, the Vite UI, a noon `Australia/Sydney` cron, and a startup collection when today has no saved run.
- Sample mode (`DATA_MODE=demo`, the default) scores a fictional Sydney set so the dashboard, filters, CSV, and manual run work with no keys.
- Live mode calls the NSW Planning Portal open data feed (no key) and, when keys are set, Domain and PropTrack. Failures are stored on the run. Missing keys do not invent records.
- Runs are stored in `data/prospect-runs.json` (gitignored). The dashboard reads that store.
- Gates from the prospecting workflow are enforced in `shared/prospecting.ts`: street address, Greater Sydney, 14 day freshness, dedupe, and no confident listing result when a listing source fails.

The homeowner neighbourhood dashboard remains at `/neighbourhood`. It is still the historical June 2026 Hurstville snapshot. It does not collect leads.

The six homeowner categories are Safety, Infrastructure, Property, Council, Environment and Lifestyle. Alert details, dates and source links remain visible in flat rows. Internal urgency values only power the filter; the hero and rows show no HIGH/MED/LOW badges.

## Repository layout

```text
client/src/pages/Leads.tsx    # Agent hot lead dashboard
client/src/pages/Home.tsx     # Historical neighbourhood snapshot at /neighbourhood
server/index.ts               # API, Vite (dev) or static files, and the cron
server/prospecting/           # Sources, JSON store, runner
shared/prospecting.ts         # Gates, score, CSV
docs/github-actions-ci.yml    # Installable CI template (not active until copied)
```

Static frontend output is still `dist/public/`. The API is served by the same Node process.

## Public-release changes

This repository starts from a source-only snapshot of dashboard checkpoint `304f840c`, not a copy of its development history. Platform debug collectors, analytics placeholders, unused platform OAuth/map helpers and deployment metadata are excluded. Vite uses standard React/Tailwind plugins without platform runtime or storage proxies. The public fork is labelled as a historical prototype so it does not imply current alerts. These cleanup changes do not alter the existing hosted dashboard.

No private seller list, Google Sheet identifier, Facebook account/session or source-collector scripts are included. Brand and third-party data rights are separate from the MIT code licence.

## Suggested production design — not implemented

```text
Authorised sources
  → cached source adapters
  → normalisation + original publication timestamps
  → address verification + Sydney boundary checks
  → freshness + deduplication
  → licensed listing cross-check
  → human-reviewed agent triage
  → authenticated BELeEF agent UI / private CRM or Sheets export
```

Homeowner alerts are a separate presentation layer. Resolve an input NSW address to coordinates, then LGA and utility providers. Use a maintained provider registry rather than constructing speculative council URLs. Only **Garage Sale** appears in the homeowner taxonomy; agent-only lead classification stays private.

## Source and freshness contracts

A production adapter should return source identity, original publication time, event start/end where relevant, fetch/check time, location evidence and a verification status. It should separately represent failures, missing results, stale results and confirmed clear conditions. A failed traffic or weather query is not “all clear”.

Agent seller signals use a rolling **14-day** publication window. Homeowner alerts use their separate **three-day** freshness requirement, with relevant future events allowed. Do not treat publication time, event time and last fetch time as interchangeable. Define recurring collection calendars and local dates using `Australia/Sydney`; verify weekdays from date values rather than hard-coded labels.

## Recommended build order

1. Restore the private lead-finder scripts if available; otherwise implement and test the pipeline in `prospecting-workflow.md`.
2. Validate each provider's official documentation, access/terms, pricing, rate limits and geographic coverage. The source reference is not a live API audit.
3. Add private backend storage, authentication, access controls, secrets and audit logging before processing personal data.
4. Implement bounded, cached collection and deterministic address/freshness/dedupe gates. Do not re-scrape existing data without need.
5. Add licensed property checks and explicit agent-review states.
6. Integrate authorised private exports and BELeEF app routing; reconcile counts with row data.
7. Add provider health/staleness UI and tests before enabling unattended refresh or homeowner communication.

The installable CI template validates TypeScript and build output only; it is not active until a maintainer places it under `.github/workflows/`. Local type-check, build and production HTTP checks passed for this release. These checks do not verify historical data accuracy, live source access or end-to-end prospecting.
