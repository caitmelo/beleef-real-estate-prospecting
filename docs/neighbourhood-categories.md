# Neighbourhood Intelligence — Categories and Integration Reference

**Target: any property address in NSW. Current code: a one-address historical frontend prototype.** This is a developer planning reference derived from the earlier category work, not a current verification of endpoint availability, authentication, pricing, coverage or permitted use. Validate provider documentation before implementation. No source adapters are implemented in this repository.

Prefer **official APIs and structured public feeds**, then an authorised **MCP** interface where one exists, then **permitted web scraping** as a last resort. RSS/XML and GeoJSON are feed formats, not evidence that a provider offers an MCP server. An MCP tool does not grant additional access rights.

| Category | Type | Description | Generic source candidates | Preferred integration route | Implementation notes |
|---|---|---|---|---|---|
| Safety | Community Safety | Local police events, forums and prevention information | NSW Police, local council, police-area command publications | Official feed/API if available; authorised MCP; council page fallback | Validate feed access and local relevance. |
| Safety | Missing Person | Active local missing-person appeals | NSW Police media and official missing-person publications | Official public feed/API if available | Exclude resolved or stale appeals; verify active status. |
| Safety | Crime Alert | Current incidents and contextual crime statistics | NSW Police; BOCSAR | Official publications or licensed/open datasets | Historical statistics are context, not live incidents. Do not assume a BOCSAR live API. |
| Safety | Emergency Services | Relevant emergency incidents | NSW RFS; NSW SES; official emergency publications | Official structured feed/API where available | Do not imply a public ambulance dispatch feed exists. |
| Infrastructure | Power Outage | Planned or active outages | Ausgrid, Endeavour Energy, Essential Energy | Documented provider API/feed if available; official map fallback | Resolve distributor; do not assume or reverse-engineer an endpoint without permitted access. |
| Infrastructure | Water / Sewerage | Works, outages and restrictions | Sydney Water, Hunter Water, regional utility/council | Documented provider feed/API if available; public status page fallback | Resolve the water provider, not just the nearest city. |
| Infrastructure | NBN / Telco | Address-relevant network outages | NBN Co; relevant telco status page | Official status integration where offered; permitted page fallback | No public address-status API is assumed. |
| Infrastructure | Traffic | Road incidents, closures and accidents | Transport for NSW / Live Traffic NSW | Official TfNSW data product/API | Confirm current registration, licence and incident product; filter geographically. |
| Infrastructure | Road Works | Planned access and parking disruption | TfNSW; local council works notices | Official structured data where available; council feed/page fallback | Check actual product and start/end dates; no endpoint name is promised. |
| Property | Nearby Sale | Recent comparable property sales | Licensed PropTrack, Domain or other property provider | Licensed API | Confirm contract, fields, coverage and redistribution rights. |
| Property | Valuation | Estimated value, rent and market context | Licensed PropTrack/CoreLogic or other valuation provider | Licensed API | AVMs are estimates. NSW Valuer General land value is not a dwelling valuation. |
| Property | Auction Result | Comparable auction outcomes | Licensed Domain, PropTrack or other provider | Licensed API/data feed | Do not assume a free tier or public auction endpoint. |
| Council | Council Decision | Relevant resolutions and decisions | Resolved local council minutes/publications | Official feed/API if offered; permitted HTML/PDF extraction | Use the correct council and preserve agenda/minute provenance. |
| Council | Planning / DAs | Nearby applications and determinations | NSW Planning Portal; council DA portal | Official open-data API where supported | Confirm fields, dates and geographic/council coverage; do not promise all historical DAs. |
| Council | Council Meeting | Future meeting dates and agendas | Resolved council meeting calendar | Official calendar/feed/API if offered; page fallback | Confirm cancellation or changes, not only an old timetable. |
| Council | Zoning Change | Relevant proposed or adopted zoning changes | NSW planning/spatial datasets; council planning publications | Official documented spatial/data services | Separate proposals from adopted controls and filter by location. |
| Environment | Weather Warning | Active relevant weather warnings | Bureau of Meteorology | Official warning feed or authorised data product | Validate feed/product terms; avoid undocumented app endpoints. |
| Environment | Flood / Fire | Active flood/fire alerts affecting the property | NSW RFS; NSW SES; BoM | Official incident/warning feeds where available | Match warning area or geography; not every incident provides a polygon. |
| Environment | Air Quality | Local monitoring data | NSW Government air-quality monitoring datasets | Official documented data service/API | Use station coordinates and timestamps; distinguish measured data from estimates. |
| Lifestyle | Bin Day | Next collection date and bin types | Resolved council waste system/calendar | Documented council/vendor API or calendar if available; permitted map/PDF/page fallback | Resolve street/zone and calendar year. Vendor coverage percentages and keys are not assumed. |
| Lifestyle | Garage Sale | Upcoming garage/estate sales and relevant local buy/swap/sell activity | GarageSaleFinder, Gumtree, authorised Facebook sources | Documented feed/API if available; authorised MCP if offered; permitted page access last | No GarageSaleFinder public API/feed or Facebook Groups access is assumed. In agent workflows these can be internal seller signals, but the homeowner label is only Garage Sale. |
| Lifestyle | Community Event | Markets, forums and activities | Council calendars; authorised public event sources | Official calendar/feed/API; authorised MCP; page fallback | Do not assume a third-party RSS service can access every Facebook group. |
| Lifestyle | Development | Nearby construction, demolition or new builds | NSW Planning Portal; council DA records | Official planning data API where supported | Validate record types; do not assume every permit type shares the same endpoint. |
| Lifestyle | Local Business | Relevant openings, closures and business status | Licensed Google Places; council/local business publications | Official licensed API or verified publication feed | Places status alone does not prove when a business opened or closed. |
| Lifestyle | Noise / Nuisance | Relevant verified local disruptions | Public council notices; authorised community sources | Official public feed if available; permitted page access | Complaint submissions are not assumed public; do not expose complainant information. |

## Generic NSW address routing — proposed

| Step | Developer approach | Validation needed |
|---|---|---|
| Geocode | Use an authorised address/geocoding provider or official NSW address service. | Current endpoint, licence, accuracy, unit/street handling and access requirements. |
| Resolve LGA | Perform a point-in-boundary lookup against a current official NSW LGA dataset. | Current boundary layer, coordinate system and council identifiers. |
| Resolve providers | Map the LGA/address to council, electricity distributor, water utility and relevant local sources. | Actual service boundaries; LGA alone may not settle every utility. |
| Select adapters | Maintain a provider registry with documented endpoint/calendar/map, auth mode, licence and geographic coverage. | Do not fabricate URLs, vendor keys or uniform council integrations. |
| Fetch and qualify | Cache source IDs, timestamps and results; filter by proximity and event relevance. | Track fetch failures, staleness, empty results and verified clear conditions separately. |

## Source validation checklist

For every proposed integration, record the official documentation URL, exact product/endpoint, response format, authentication, permitted use/redistribution, pricing, rate limits, coverage, update frequency, failure handling and validation date. Keep secrets private. Facebook Groups and Marketplace require explicitly authorised access; neither an MCP tool nor a feed conversion service should be assumed to bypass those restrictions.

The homeowner dashboard's freshness rule is separate from the agent lead window: exclude alerts older than three days, allow relevant future events, and show explicit stale/unavailable status when verification cannot be performed. Do not turn failed checks into “all clear”.
