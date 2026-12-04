# Architecture and Deployment — Live Release 0.2.0

## Implemented pipeline

```text
GarageSaleFinder public Sydney index
  -> cached source metadata + original publication timestamps
  -> fresh detail pages (bounded first-page collection)
  -> visible address + precise backend Google geocoding
  -> seven-day freshness + Sydney council quality gate
  -> source-ID upsert + one lead per canonical property address
  -> private authenticated workspace, notes, review stages and CSV
```

Facebook and Gumtree use an authorised import form, not automatic collection. Listing-market evidence is manually recorded with a property-provider URL. No outreach, direct Sheets/CRM integration or unattended schedule is enabled.

## Repository map

| Path | Responsibility |
|---|---|
| `client/src/pages/Home.tsx` | Live workspace, candidates, source history, imports and property review |
| `client/src/components/DashboardLayout.tsx` | Private authentication gate and BELeEF navigation |
| `server/prospecting/source.ts` | Allowlisted public fetches, index/detail parsing and source publication time |
| `server/prospecting/address.ts` | Exact visible-number, street, locality, precision and council confirmation |
| `server/prospecting/rules.ts` | Freshness, signal evidence, lead gates, deduplication and safe CSV |
| `server/prospecting/repository.ts` | User-scoped persistence, public cache and run history |
| `server/prospecting/collector.ts` | Cached bounded collection, concurrency reservation and failure retention |
| `server/prospecting/router.ts` | Protected tRPC workspace/scan/import/review/export/recheck API |
| `server/_core` | Express, OAuth/session, Maps proxy and Vite infrastructure |
| `drizzle` | Schema and initial migration (no data dump) |
| `docs/assets` | Public BELeEF wordmark; not licensed for unrelated brands |

The public Vite config intentionally excludes the managed preview/debug/analytics plugins. Runtime records, private metadata and secrets are not exported.

## Configuration

Copy `.env.example` to an ignored `.env` and replace placeholders. The server loads dotenv. The public repository contains **no working deployment credentials**.

- `DATABASE_URL`: your MySQL/TiDB connection. Use encrypted connections in production.
- `JWT_SECRET`: a strong, unique server-side session signing secret.
- `VITE_APP_ID`, `VITE_OAUTH_PORTAL_URL`, `OAUTH_SERVER_URL`: registered Manus OAuth configuration for your deployment. OAuth app identity and callback setup must match the environment; this repository is not an independent identity provider.
- `OWNER_OPEN_ID`, `OWNER_NAME`: optional configured project-owner metadata. Do not copy another deployment's identity/configuration.
- `BUILT_IN_FORGE_API_URL`, `BUILT_IN_FORGE_API_KEY`: your authorised private backend Manus Maps-proxy configuration. Without it, geocoding fails closed and records remain candidates. The managed project has its own configuration automatically; it is not included in GitHub.
- `PORT`: defaults to 3000.

Never place database credentials, signing secrets or backend Forge credentials in `VITE_*` variables. The `VITE_*` OAuth identifiers/portal URL are public configuration, not secrets. Adapt the OAuth and geocoding interfaces if self-hosting without authorised Manus services; there is no hidden key-free standalone deployment.

## Database and migrations

The initial generated SQL creates `users`, `prospects`, `prospecting_source_cache` and `prospecting_runs`. On a new empty database, run `pnpm db:push` to generate/apply migrations. Existing installations must inspect their migration journal and schema before applying it.

The managed database was initialised non-destructively through the deployment SQL tool using equivalent `CREATE TABLE IF NOT EXISTS` statements. Its migration journal must be reconciled before blindly invoking `drizzle-kit migrate`; do not reset or drop existing tables. Private records and migration state are not included here.

`prospects` has a unique `(userId, sourceKey)` key. Reads and updates are scoped to the authenticated user; review/listing changes apply to that user's same-address source group. Cache stores public-source/geocoding fields, not notes or user identities. Run progress is stored in the database. Business timestamps are UTC Unix milliseconds; display/export dates use Australia/Sydney.

## Cache and collection boundaries

Index cache: 15 minutes. Details: 24 hours, or two hours for protected-address discovery cards. Successful address checks: seven days. Source IDs and first publication dates are stable; repeated imports do not reset them. The collector skips detail/geocoding work for cold entries. Explicit candidate rechecks are user-triggered and limited to one minute between checks.

Discovery is the first public page of a Sydney CBD + 50 km search, capped at 60 records. The council allowlist includes Greater Sydney councils, but discovery radius/page limits mean this is **not exhaustive Sydney coverage**. Source HTML changes and geocoding failures remain visible, not fabricated successes. Hidden privacy-help template elements are ignored; visible protection or absent street numbers still block qualification.

Jobs run in the Node process, with a per-user reservation and saved progress. Simultaneous scan requests return the same real run ID. A repeated request within 15 minutes reuses the recent job. Runs older than 15 minutes still marked running are treated as interrupted. For higher traffic or unreliable/serverless hosts, move collection to a durable worker/queue, add service-wide quotas and provider-approved feeds. A bounded on-demand job is not a scheduled automation.

## Deployment and validation

Use a persistent Node 22 host with HTTPS, access to the database and configured service secrets. Run `pnpm check`, `pnpm test`, `pnpm build`, then `pnpm start`. Deploy browser and Express backend together; a static-only host/GitHub Pages cannot run the collector or authenticate the workspace. Verify OAuth redirects using the actual frontend origin.

The 59-test Vitest suite covers quality gates, source parsing, safe export, user isolation, import evidence, concurrency and cache behavior using mocks; it never inserts synthetic records in the live database. Real collection, storage, cache reuse and CSV reconciliation were separately validated in the private managed workspace. Authenticated browser end-to-end sign-in was not completed during this delivery; test that flow in your environment before wider rollout.

The CI template remains at `docs/github-actions-ci.yml`, because the connector cannot write GitHub workflows. Installing it requires maintainer workflow permission. Production domain publishing is a separate step from saving a managed checkpoint or pushing GitHub source.

## Deferred integrations

Provider-approved listing API, broader/paginated suburb coverage, direct private Sheets/CRM exports, durable workers, group-authorised Facebook access and homeowner alert feeds remain future integrations. The older homeowner category/source reference is not a live connector catalogue. Earlier lost private scraper files were not restored; this live collector is a new implementation.
