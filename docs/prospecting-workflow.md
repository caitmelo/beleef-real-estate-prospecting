# Agent Prospecting Workflow

**Status: the collector now runs.** Sample mode is the default and uses fictional records. Live mode uses the NSW Planning Portal open data feed and optional Domain and PropTrack keys. See the README for setup, the schedule, and which sources are real.

## Purpose and audiences

The commercial goal is to surface hot, address-confirmed real-estate prospecting opportunities for agents. A garage sale or moving post is a seller signal to review, not proof of intent. Agent-only triage must stay separate from homeowner-facing information, where the combined alert type is **Lifestyle → Garage Sale**.

## Processing stages

| Stage | Requirement | Failure outcome |
|---|---|---|
| Collect | Use authorised APIs/feeds first, an available MCP integration next, permitted scraping last. Preserve source ID, URL, original publication time and evidence. | Record source failure; do not invent records. |
| Normalise | Convert timestamps to ISO 8601; preserve original address text and keyword evidence. | Missing original publication time stays pending. |
| Resolve address | Confirm a complete street address and locality using source evidence plus an authorised address/geocoding provider. | No confirmed address = candidate only, never a lead. |
| Check geography | Validate the confirmed location against a defined Greater Sydney eligibility boundary. | Outside Sydney is excluded from the initial campaign. |
| Enforce freshness | Accept only records published within the rolling 14-day window, evaluated in Australia/Sydney time. Reject future publication timestamps. | Older records become cold; do not reset age when fetched again. |
| Deduplicate | Match source IDs/URLs and canonical property address; link multiple independent sources to one property. | Preserve evidence, not duplicate rows. |
| Listing cross-check | Query authorised property sources for active sale listings; capture check time and result. | Failed checks remain unverified; a garage sale does not prove off-market status. |
| Agent triage | Show exact matched text, signal age, address confidence and listing-check status. Apply a documented priority rule and human review. | No invented priority counts or certainty. |
| Private export | Export only accepted leads to the user's private CRM or Sheets account, with consistent statuses and DD/MM/YYYY dates. | Do not publish the export to GitHub. |

For Facebook, search `garage sale`, `moving`, `everything must go`, `downsizing`, and `deceased estate` separately, using only sources the operator is authorised to access. No public Facebook Groups/Marketplace access is assumed.

## Suggested record fields

This is a proposed contract; there is no backend database in the current repository.

| Field | Purpose |
|---|---|
| `id`, `source`, `sourceRecordId`, `sourceUrl` | Identity and provenance |
| `publishedAt`, `firstSeenAt`, `lastCheckedAt` | Original age versus collection/check time |
| `signalType`, `matchedKeywords`, `evidenceExcerpt` | Explain why the record was surfaced |
| `rawAddress`, `canonicalAddress`, `suburb`, `postcode`, `state` | Original and confirmed address |
| `latitude`, `longitude`, `addressVerificationStatus`, `verifiedAt` | Verification evidence and location |
| `listingStatus`, `listingCheckedAt`, `listingSourceUrl` | Listed / not found / unverified; absence is not proof |
| `status`, `priority`, `priorityReason`, `reviewedBy` | Transparent agent review |
| `dedupeKey`, `relatedSourceIds` | Avoid repeated collection and duplicate leads |

Recommended workflow statuses: `Address pending`, `Verification pending`, `Ready for review`, `Qualified`, `Listed`, `Cold`, `Excluded`. The agent must approve a priority rubric before automated labels are relied on. Historical “32 leads” and “17 high priority” results are not fixtures, current counts or acceptance evidence for this release.

## Acceptance tests for future implementation

- A suburb-only post can never enter accepted leads.
- A 15-day-old post becomes cold even when fetched today.
- Repeated collection preserves the original publication time and produces one property record.
- Future or missing publication timestamps cannot silently pass freshness checks.
- Out-of-Sydney addresses are excluded; ambiguous locations remain pending.
- Property API failure produces `unverified`, never a confident off-market classification.
- Export dashboard counts match accepted row data; every row has consistent colour/status formatting and DD/MM/YYYY display dates.
- Private exports, source cookies and credentials never enter repository history.
- Contact or marketing actions require an authorised workflow and human review, not an automatic inference from a seller signal.
