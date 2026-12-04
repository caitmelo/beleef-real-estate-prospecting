# Agent Prospecting Workflow

This release is a working on-demand tool. It surfaces seller-signal evidence for investigation, not proof that a resident is selling. No messages or marketing are sent.

## Use the workspace

Sign in to your private workspace. Click **Find fresh leads** to collect the public GarageSaleFinder Sydney results. The scan saves progress and results; repeated requests reuse a recent scan rather than unnecessarily scraping the source. Results appear only after visible addresses are confirmed. Source history records discovered/processed counts, cache hits, address checks and errors.

**Prospecting** shows one property per verified address, exact source keywords and links, the original publication date, a separate event date, your stage and listing-check status. Filters/search operate on stored results. **Candidates** shows hidden/missing addresses, unverified dates, cold entries, known listings, excluded locations and dismissed records. None is counted as an eligible lead.

**Review property** lets you save private notes and New / Reviewing / Contacted / Dismissed stages. Marking Contacted records your own action; it sends nothing. A manual listing check needs a realestate.com.au, domain.com.au or property.com.au evidence URL. Known active listings are excluded. “No active listing found” is agent-confirmed and is not proof of off-market status.

**Export current leads** downloads all currently eligible leads from your workspace, not candidate records. Dates use DD/MM/YYYY, statuses are consistent, counts match actual rows, multiple source URLs are preserved and spreadsheet-formula input is escaped. The app intentionally uses greyscale styling rather than synthetic HIGH/MED/LOW scores. CSV cannot preserve row colours; apply spreadsheet formatting after import if needed.

## Quality gates

| Gate | Implemented rule | Failure outcome |
|---|---|---|
| Source date | Original publication time must be verified and within seven elapsed days, inclusive of the exact boundary. Future timestamps are rejected. | Date pending or cold; event/re-scrape dates cannot freshen it. |
| Visible address | Source must expose a complete street number and street. | Candidate only; approximate map coordinates are not used to reveal numbers. |
| Address match | Exact number/route/locality match; no partial or ambiguous geocode; rooftop/range-interpolated precision; NSW/Australia, postcode and council required. | Pending, mismatch, unavailable or excluded. |
| Sydney scope | Eligible Greater Sydney council from the configured allowlist. | Outside-Sydney record excluded. Discovery itself is only CBD + 50 km, first page. |
| Deduplication | Unique source ID per user; normalised confirmed address groups independent evidence. | One lead/property, not duplicate counts. |
| Listing review | Known active listings are gated out. Unchecked records visibly require review. | No automatic claim of off-market status. |
| Intent | Exact source language may show moving, downsizing, clearance or estate-sale activity. | General garage sale remains activity only, not an inferred intention to sell. |

## Authorised manual sources

Gumtree server access returned HTTP 403 and is not bypassed. Facebook group/Marketplace scraping is not connected. Import only posts you are authorised to access, with original URL, full copied text, suburb, visible address (optional for candidates), original publication timestamp and checked date evidence. The address must occur in the pasted evidence; the server still verifies it. Imported dates are agent-confirmed, not automatically source-verified.

Search Facebook keywords separately: `garage sale`, `moving`, `everything must go`, `downsizing`, `deceased estate`. Importing the same URL preserves its first original publication timestamp. The publication date/time form uses your device's local timezone before storing UTC milliseconds.

## Responsible use and coverage

Public availability is not consent to marketing or redistribution. Review source terms and applicable privacy/direct-marketing rules. Do not bypass source restrictions or treat deceased-estate language as a vulnerability score. Keep homeowner information separate from agent prospecting; homeowners use **Garage Sale**, not internal lead labels.

No unattended schedule, direct CRM/Sheets connector, licensed property-listing API or exhaustive Sydney collection is enabled. Workspace polling reads saved state and does not rescrape. This release's bounded in-process jobs require a running Node backend; larger deployments should use durable workers and provider-approved access.
