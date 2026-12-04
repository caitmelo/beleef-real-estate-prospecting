// Shared types for the BELeEF daily prospecting system (server + client).

export type Priority = "hot" | "warm" | "watch";

export type ListingStatus = "not_found" | "listed" | "unverified";

export type LeadStatus =
  | "Ready for review"
  | "Qualified"
  | "Contacted"
  | "Listed"
  | "Cold"
  | "Excluded";

export type SignalType =
  | "Selling privately"
  | "Agent recommendation"
  | "Deceased estate"
  | "Preparing to sell"
  | "Downsizing"
  | "Estate sale"
  | "Moving"
  | "Everything must go"
  | "Garage sale";

export interface SuburbRef {
  name: string; // "Hurstville"
  postcode: string; // "2220"
  lat: number;
  lng: number;
  lga?: string;
}

/** A raw post/record collected from a source, before any qualification. */
export interface RawSignal {
  id: string;
  source: string; // e.g. "Demo feed", "RSS: Gumtree garage sales", "Manual import"
  sourceRecordId: string; // stable id from the source (guid, post id, url)
  sourceUrl?: string;
  title?: string;
  text: string;
  publishedAt?: string; // ISO 8601, original publication time at the source
  firstSeenAt: string; // ISO 8601, when this system first collected it
  eventDate?: string; // ISO date of the sale/event, if known
  demo?: boolean;
  /** Set by search-engine sources: the post is known to be within this many days old even if no exact date. */
  searchWindowDays?: number;
  /** Suburb the source was queried for (search/Apify), used as a location hint. */
  suburbHint?: string;
  /** Location text the source itself returned (e.g. Gumtree "Hurstville, NSW"). */
  locationText?: string;
}

export interface LeadSource {
  source: string;
  sourceRecordId: string;
  sourceUrl?: string;
  publishedAt: string;
  excerpt: string;
}

/**
 * A seller signal in the search area. Street-level leads have a full address and are
 * merged per property; suburb-level leads (no street address in the post) are kept
 * per post so nothing in the area is lost.
 */
export interface Lead {
  id: string;
  dedupeKey: string;
  addressLevel: "street" | "suburb";
  canonicalAddress: string; // "12 Example St, Hurstville NSW 2220" or "Hurstville NSW 2220 (street unknown)"
  streetLine?: string;
  suburb: string;
  postcode: string;
  state: "NSW";
  addressMethod: "postcode in post" | "suburb lookup" | "geocoder" | "source location";
  dateApprox?: boolean; // no exact post date; found by a search limited to the freshness window
  signalType: SignalType;
  matchedKeywords: SignalType[];
  possibleRenter?: boolean;
  evidenceExcerpt: string;
  sources: LeadSource[];
  publishedAt: string; // most recent original publication time across sources
  firstSeenAt: string;
  eventDate?: string;
  listingStatus: ListingStatus;
  listingCheckedAt?: string;
  listingNote?: string;
  listingSourceUrl?: string;
  score: number;
  priority: Priority;
  priorityReasons: string[];
  status: LeadStatus;
  notes: string;
  demo?: boolean;
}

/** A signal that could not become a lead (no confirmed address, out of area…). */
export interface Candidate {
  id: string;
  signalId: string;
  source: string;
  sourceUrl?: string;
  excerpt: string;
  publishedAt?: string;
  reason: "Location unclear" | "Outside search area" | "Missing publish date" | "Future publish date" | "No seller keyword";
  rawAddress?: string;
  seenAt: string;
  demo?: boolean;
}

export interface SourceRunResult {
  source: string;
  ok: boolean;
  fetched: number;
  error?: string;
}

export interface Run {
  id: string;
  trigger: "schedule" | "manual" | "catch-up";
  startedAt: string;
  finishedAt?: string;
  localDate: string; // YYYY-MM-DD in Australia/Sydney
  areaLabel: string;
  counts: {
    fetched: number;
    newSignals: number;
    alreadySeen: number;
    newLeads: number;
    updatedLeads: number;
    candidates: number;
    cold: number;
    listOnDay: number;
    hot: number;
  };
  sourceResults: SourceRunResult[];
  leadIds: string[]; // the day's list, in ranked order
  newLeadIds: string[];
  emailed?: { ok: boolean; to: string; error?: string };
  errors: string[];
}

export interface FeedSourceConfig {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
}

export interface ApifySourceConfig {
  enabled: boolean;
  actorId: string;
  /** JSON input template. Placeholders: {{queries}}, {{queriesWithSuburb}}, {{groupUrls}}, {{days}}, {{max}} */
  inputTemplate: string;
}

export interface Settings {
  area: {
    suburbs: SuburbRef[];
    includeSurrounding: boolean;
    radiusKm: number;
  };
  schedule: {
    enabled: boolean;
    time: string; // "HH:MM" 24h
    timezone: string; // IANA, default Australia/Sydney
    catchUpMissedRun: boolean;
  };
  freshnessDays: number;
  sources: {
    demo: { enabled: boolean };
    webSearch: { enabled: boolean; maxQueriesPerRun: number }; // Google results via Serper (SERPER_API_KEY)
    gumtree: ApifySourceConfig; // via Apify (APIFY_TOKEN)
    facebookGroups: ApifySourceConfig & { groupUrls: string[] };
    facebookMarketplace: ApifySourceConfig;
    feeds: FeedSourceConfig[];
  };
  geocoder: { enabled: boolean }; // OpenStreetMap Nominatim, light use only
  email: { enabled: boolean; to: string; minPriority: Priority };
}

export interface Status {
  settings: Settings;
  nextRunAt: string | null;
  lastRun: Run | null;
  running: boolean;
  inboxCount: number;
  integrations: {
    email: boolean; // SMTP configured on the server
    domain: boolean; // DOMAIN_API_KEY configured
    ingestToken: boolean; // INGEST_TOKEN configured
    serper: boolean; // SERPER_API_KEY configured
    apify: boolean; // APIFY_TOKEN configured
  };
  suburbs: { ready: boolean; count: number; hasCoordinates: boolean; error: string | null };
  areaSuburbs: { name: string; postcode: string; distanceKm: number; selected: boolean }[];
}

export interface ImportItem {
  text: string;
  url?: string;
  publishedAt?: string;
  source?: string;
  eventDate?: string;
}
