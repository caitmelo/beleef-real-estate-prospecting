# BELeEF hot leads

A daily prospecting list for BELeEF agents in Sydney, NSW. Search a suburb and the server reads public NSW records. No API key is required.

Sources:

- NSW Planning Portal development applications, complying development certificates, and construction certificates. Demolition and subdivision are called out in the reason line.
- NSW property sales on the public SIX maps valuation service (Valuer General sales: address, price, contract date). The free sales publication is CC BY NC ND, so a commercial PSI licence is required before an agency uses those prices with clients.
- NSW Online Registry probate notices. These publish a name and suburb, not a street. The card says when no street was published.

Gumtree search pages are disallowed by their robots file. Facebook forbids automated collection. Garage sale sites blocked the connection. Domain and realestate.com.au have no keyless public feed. No public address list of tenancy endings was found. Those sources are named on the result, and nothing is invented for them.

The screen does not invent owners, phone numbers, or sales. If a source has nothing for the suburb, it says so.

The neighbourhood snapshot is still available at `/neighbourhood`. It is a historical June 2026 view of one Hurstville address. It does not collect leads.

## Run locally

Requirements: Node.js 22 and pnpm 10.4.1.

```bash
corepack enable
corepack prepare pnpm@10.4.1 --activate
pnpm install --frozen-lockfile
pnpm dev
```

Open `http://127.0.0.1:3000/`. Type a suburb and press Search. The first search calls the public services and can take a short while.

```bash
pnpm test    # pipeline, sources, and API
pnpm check   # TypeScript
pnpm build   # frontend plus the Node server
pnpm start   # serve the production build (set NODE_ENV via the script)
```

`pnpm dev` is the one command for local use. It serves the UI and the API, and it arms the scheduler.

## Change the time

The default is **12:00 pm Australia/Sydney**, every day. The cron expression is `0 12 * * *`.

Set a 24 hour clock time:

```bash
PROSPECT_SCHEDULE_TIME=09:30
PROSPECT_TIMEZONE=Australia/Sydney
```

That becomes cron `30 9 * * *` in Sydney. Restart `pnpm dev` after you change it.

To supply the cron yourself, set `PROSPECT_CRON` (it overrides the clock time):

```bash
PROSPECT_CRON=0 12 * * *
```

The process has to be running at that time. If you start it later and today has no saved run, it collects once on startup. Set `RUN_ON_START=false` to skip that.

Copy `.env.example` to `.env` if you want these values in a file. `.env` is gitignored. Never commit secrets.

## Sample mode and live mode

| `DATA_MODE` | What runs |
|---|---|
| `demo` (default) | Fictional sample set only. No network calls. |
| `live` | NSW Planning Portal, plus Domain and PropTrack when their keys are set. |

Sample mode does not call live sources. Live mode does not fill gaps with sample records. If a source fails or a key is missing, the run records that and continues. It does not invent a lead.

## Data sources

| Source | Real or sample | Key |
|---|---|---|
| Sample set | Sample. Fictional Sydney streets and the name Sample Owner. | None. |
| NSW Planning Portal Online DA | Real public open data. Creative Commons Attribution. Development applications only. No phone, email, or owner name. | None. Set `ENABLE_PLANNING_PORTAL=false` to skip it. Used in live mode. |
| Domain | Real, only with your own API agreement. Price reductions become leads. Recent sales are context for other leads in that suburb, not a lead for the home that already sold. | `DOMAIN_CLIENT_ID` and `DOMAIN_CLIENT_SECRET` from [developer.domain.com.au](https://developer.domain.com.au/). Scope `api_listings_read`. |
| PropTrack | Real only if your contract gives a base URL and a listings path. A key on its own does not call an endpoint. | `PROPTRACK_API_KEY`, `PROPTRACK_API_BASE`, `PROPTRACK_LISTINGS_PATH`. |

NSW Valuer General bulk sales files are not included. The free files are non commercial (CC BY NC ND). A commercial PSI licence would be required before that data could be used here, and this repo does not download it.

What live mode will not do:

- It does not scrape sites behind a login.
- It does not invent owner phone numbers or email addresses.
- It does not treat a failed listing check as proof a home is off the market.
- It does not keep a lead that has no street address, sits outside Greater Sydney, or was published more than 14 days ago.

`PROSPECT_SUBURBS` (default `Hurstville,Marrickville,Bondi`) is the Domain search list. Planning Portal results are filtered to an approximate Greater Sydney area.

## What you see

Type a suburb, add more as chips, tick **Include surrounding suburbs** if you want the neighbours, then press **Search**. Each card shows the address, one sentence on why it is hot, a contact when one exists, a call script, and a letterbox note with print and copy.

The noon job still runs in the background. A saved search is reused on the next run so live listing searches follow those suburbs. The screen does not show the schedule or the score.

## How to test

```bash
pnpm test
```

The tests check the gates from `docs/prospecting-workflow.md`: a suburb only record is not a lead, a 15 day old signal is cold, a repeat run keeps one property and the original publication time, future or missing times do not pass, addresses outside Sydney are excluded, and a failed listing source stays unverified.

With the server running, open the home page, search for Hurstville, and open the call script and the letterbox note. Tick **Include surrounding suburbs** and search Penshurst to include the Hurstville sample.

To try the real planning feed (this calls the public API):

```bash
DATA_MODE=live RUN_ON_START=true pnpm dev
```

Domain and PropTrack stay idle until their env vars are set.

## Privacy and Australian rules

This is not legal advice. Read the current instruments before you use a list to contact anyone.

- **Privacy Act 1988 (Cth)** and the Australian Privacy Principles. Collect only what you need. This app does not store phone numbers or email addresses. A name that looks like a phone number or an email is dropped. Sample names are fictional. Planning Portal records do not include an applicant phone or email, and the applicant is often a consultant rather than the owner.
- **Spam Act 2003 (Cth).** Do not send commercial email or SMS without consent. This app does not send messages.
- **Do Not Call Register Act 2006 (Cth).** Check the register before you phone anyone. A signal is not permission to call.
- A signal needs a person to review it. It is not proof that someone wants to sell, and it is not permission to market to them.
- Do not commit `.env`, `data/`, exports, or live lead files. Those paths are gitignored.

Public planning data should be attributed to the State Government of NSW and the NSW Department of Planning, Housing and Infrastructure.

## Layout

```text
shared/prospecting.ts          Gates, score, CSV, schedule helpers
shared/demoRecords.ts          Fictional sample set
server/prospecting/            Sources, store, cron, runner
server/app.ts                  HTTP API
server/index.ts                UI, API, and scheduler in one process
client/src/pages/Leads.tsx     Dashboard
client/src/pages/Sample.tsx    What the sample records are
client/src/pages/Home.tsx      Neighbourhood snapshot at /neighbourhood
```

API:

- `GET /api/health`
- `GET /api/config` (no secrets)
- `GET /api/runs` and `GET /api/runs/latest`
- `POST /api/runs` to collect now
- `GET /api/runs/latest/export.csv`

## Production

Do not point this build at a public production host until storage, access control, and a review of each source agreement are in place. Runs currently sit in a JSON file on disk. On a host with an ephemeral disk, that file is lost on restart. Use a private database before storing anything that is not the sample set.
