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
  | "Deceased estate"
  | "Downsizing"
  | "Moving"
  | "Everything must go"
  | "Estate sale"
  | "Garage sale";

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
}

export interface LeadSource {
  source: string;
  sourceRecordId: string;
  sourceUrl?: string;
  publishedAt: string;
  excerpt: string;
}

/** A qualified, address-confirmed property with one or more seller signals. */
export interface Lead {
  id: string;
  dedupeKey: string;
  canonicalAddress: string; // "12 Example St, Hurstville NSW 2220"
  streetLine: string;
  suburb: string;
  postcode: string;
  state: "NSW";
  addressMethod: "postcode in post" | "suburb lookup" | "geocoder";
  signalType: SignalType;
  matchedKeywords: SignalType[];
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
  reason: "No street address" | "Outside Greater Sydney" | "Missing publish date" | "Future publish date" | "No seller keyword";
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

export interface Settings {
  schedule: {
    enabled: boolean;
    time: string; // "HH:MM" 24h
    timezone: string; // IANA, default Australia/Sydney
    catchUpMissedRun: boolean;
  };
  freshnessDays: number;
  sources: {
    demo: { enabled: boolean };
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
  };
}

export interface ImportItem {
  text: string;
  url?: string;
  publishedAt?: string;
  source?: string;
  eventDate?: string;
}
