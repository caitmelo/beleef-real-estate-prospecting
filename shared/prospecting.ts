/**
 * Hot lead model, gates, scoring, and run assembly.
 * Pure functions: no network, no filesystem, no secrets.
 */

export const FRESHNESS_DAYS = 14;
export const FRESHNESS_MS = FRESHNESS_DAYS * 24 * 60 * 60 * 1000;
export const HOT_SCORE = 70;
export const WARM_SCORE = 40;
export const LISTED_SCORE_CAP = 40;

export const SIGNAL_WEIGHTS = {
  expired_listing: 36,
  withdrawn_listing: 34,
  rental_withdrawn: 28,
  price_change: 24,
  planning_activity: 22,
  nearby_sale: 16,
  long_ownership: 14,
} as const;

export type SignalType = keyof typeof SIGNAL_WEIGHTS;

export const SIGNAL_LABEL: Record<SignalType, string> = {
  long_ownership: "Long ownership",
  expired_listing: "Listing expired",
  withdrawn_listing: "Listing withdrawn",
  rental_withdrawn: "Rental withdrawn",
  planning_activity: "Planning activity",
  nearby_sale: "Nearby sale",
  price_change: "Price change",
};

export type ListingStatus = "listed" | "not_found" | "unverified" | "sold";

export const LISTING_LABEL: Record<ListingStatus, string> = {
  listed: "Listed",
  not_found: "Not found",
  unverified: "Unverified",
  sold: "Sold",
};

export type HeatBand = "hot" | "warm" | "review";

export const HEAT_BAND_LABEL: Record<HeatBand, string> = {
  hot: "Hot",
  warm: "Warm",
  review: "Review",
};

export type LeadStatus = "Ready for review" | "Listed";

export type HoldReason =
  | "incomplete_address"
  | "cold"
  | "future_or_missing_time"
  | "outside_sydney"
  | "ambiguous_location"
  | "already_sold";

export const HOLD_REASON_LABEL: Record<HoldReason, string> = {
  incomplete_address: "No street address",
  cold: "Older than 14 days",
  future_or_missing_time: "Time missing or in the future",
  outside_sydney: "Outside Sydney",
  ambiguous_location: "Location not confirmed",
  already_sold: "Already recorded as sold",
};

export type RunTrigger = "schedule" | "manual" | "startup";

export const TRIGGER_LABEL: Record<RunTrigger, string> = {
  schedule: "Schedule",
  manual: "Manual",
  startup: "Startup",
};

export type DataMode = "demo" | "live";

export type SourceRole = "sample" | "listing" | "planning";

export type SourceStatus = "ok" | "error" | "skipped";

export interface SourceRecord {
  source: string;
  sourceName: string;
  sourceRecordId: string;
  sourceUrl: string;
  publishedAt: string | null;
  signalType: SignalType;
  summary: string;
  rawAddress: string;
  suburb: string;
  postcode: string;
  state: string;
  latitude: number | null;
  longitude: number | null;
  listingStatus: ListingStatus;
  contactName: string | null;
  contactLabel: string;
  contactNote: string;
  dataMode: DataMode;
}

export interface SourceHealth {
  id: string;
  name: string;
  role: SourceRole;
  status: SourceStatus;
  detail: string;
}

export interface LeadSignal {
  type: SignalType;
  label: string;
  summary: string;
  publishedAt: string;
  source: string;
  sourceName: string;
  sourceUrl: string;
  sourceRecordId: string;
}

export interface Lead {
  id: string;
  dedupeKey: string;
  dataMode: DataMode;
  canonicalAddress: string;
  suburb: string;
  postcode: string;
  state: string;
  signals: LeadSignal[];
  heatScore: number;
  heatBand: HeatBand;
  status: LeadStatus;
  listingStatus: ListingStatus;
  contactName: string | null;
  contactLabel: string;
  contactNote: string;
  firstSeenAt: string;
  sourceLinks: { name: string; url: string }[];
}

export interface HeldRecord {
  rawAddress: string;
  suburb: string;
  sourceName: string;
  reason: HoldReason;
  reasonLabel: string;
  detail: string;
}

export interface ProspectRun {
  id: string;
  startedAt: string;
  finishedAt: string;
  trigger: RunTrigger;
  dataMode: DataMode;
  scheduleTime: string;
  timezone: string;
  leads: Lead[];
  held: HeldRecord[];
  sources: SourceHealth[];
}

export interface PublicSource {
  id: string;
  name: string;
  kind: "sample" | "live";
  configured: boolean;
  active: boolean;
  needs: string;
}

export interface PublicConfig {
  dataMode: DataMode;
  scheduleTime: string;
  scheduleLabel: string;
  cron: string;
  timezone: string;
  sources: PublicSource[];
}

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

const STREET_TYPE =
  /\b(street|st|road|rd|avenue|ave|parade|pde|lane|ln|crescent|cres|drive|dr|place|pl|court|ct|way|boulevard|blvd|terrace|tce|close|cl|circuit|cct|grove|gr|highway|hwy)\b/i;

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function getZonedParts(date: Date, timeZone: string): ZonedParts {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
  });
  const bag: Record<string, string> = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== "literal") bag[part.type] = part.value;
  }
  let hour = Number(bag.hour);
  if (hour === 24) hour = 0;
  return {
    year: Number(bag.year),
    month: Number(bag.month),
    day: Number(bag.day),
    hour,
    minute: Number(bag.minute),
  };
}

export function sydneyDateKey(
  date: Date,
  timeZone = "Australia/Sydney"
): string {
  const parts = getZonedParts(date, timeZone);
  const month = String(parts.month).padStart(2, "0");
  const day = String(parts.day).padStart(2, "0");
  return `${parts.year}-${month}-${day}`;
}

export function formatSydneyDate(
  iso: string,
  timeZone = "Australia/Sydney"
): string {
  const parts = getZonedParts(new Date(iso), timeZone);
  const day = String(parts.day).padStart(2, "0");
  const month = String(parts.month).padStart(2, "0");
  return `${day}/${month}/${parts.year}`;
}

export function formatSydneyTime(
  iso: string,
  timeZone = "Australia/Sydney"
): string {
  const parts = getZonedParts(new Date(iso), timeZone);
  const hour = String(parts.hour).padStart(2, "0");
  const minute = String(parts.minute).padStart(2, "0");
  return formatClock(`${hour}:${minute}`);
}

export function formatLongDate(
  iso: string,
  timeZone = "Australia/Sydney"
): string {
  const date = new Date(iso);
  const parts = getZonedParts(date, timeZone);
  const weekday = new Intl.DateTimeFormat("en-AU", {
    timeZone,
    weekday: "long",
  }).format(date);
  return `${weekday} ${parts.day} ${MONTHS[parts.month - 1]} ${parts.year}`;
}

export function formatClock(time: string): string {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) return time;
  const hour24 = Number(match[1]);
  const minute = match[2];
  const suffix = hour24 >= 12 ? "pm" : "am";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${minute} ${suffix}`;
}

export function zonedDateTimeToUtc(
  date: string,
  time: string,
  timeZone: string
): Date {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  let utc = Date.UTC(year, month - 1, day, hour, minute, 0);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = getZonedParts(new Date(utc), timeZone);
    const asUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute
    );
    const desired = Date.UTC(year, month - 1, day, hour, minute);
    const diff = desired - asUtc;
    if (diff === 0) break;
    utc += diff;
  }
  return new Date(utc);
}

/** A calendar date from a public feed, interpreted in the campaign timezone. */
export function civilDateToIso(
  date: string,
  now: Date,
  timeZone = "Australia/Sydney"
): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const today = sydneyDateKey(now, timeZone);
  if (date === today) return now.toISOString();
  return zonedDateTimeToUtc(date, "12:00", timeZone).toISOString();
}

export function dailyCron(time: string): string {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) {
    throw new Error("Schedule time must be HH:MM in 24 hour time.");
  }
  return `${Number(match[2])} ${Number(match[1])} * * *`;
}

export function scheduleLabelFor(time: string, cron: string): string {
  try {
    if (cron !== dailyCron(time)) return "Custom schedule";
  } catch {
    return "Custom schedule";
  }
  return formatClock(time);
}

export function hasRunOnLocalDate(
  runs: { startedAt: string }[],
  now: Date,
  timeZone: string
): boolean {
  const today = sydneyDateKey(now, timeZone);
  return runs.some(
    run => sydneyDateKey(new Date(run.startedAt), timeZone) === today
  );
}

export type Freshness = "fresh" | "cold" | "invalid";

export function freshnessOf(
  publishedAt: string | null | undefined,
  now: Date
): Freshness {
  if (!publishedAt || !publishedAt.trim()) return "invalid";
  const time = Date.parse(publishedAt);
  if (Number.isNaN(time)) return "invalid";
  if (time > now.getTime() + 2 * 60 * 1000) return "invalid";
  if (now.getTime() - time > FRESHNESS_MS) return "cold";
  return "fresh";
}

export function hasCompleteStreetAddress(address: string): boolean {
  const trimmed = address.trim();
  if (!/\d/.test(trimmed)) return false;
  return STREET_TYPE.test(trimmed);
}

export function normaliseState(state: string): string {
  const value = state.trim().toLowerCase().replace(/\./g, "");
  if (value === "nsw" || value === "new south wales") return "NSW";
  if (value === "vic" || value === "victoria") return "VIC";
  if (value === "qld" || value === "queensland") return "QLD";
  if (value === "sa" || value === "south australia") return "SA";
  if (value === "wa" || value === "western australia") return "WA";
  if (value === "tas" || value === "tasmania") return "TAS";
  if (value === "nt" || value === "northern territory") return "NT";
  if (value === "act" || value === "australian capital territory") return "ACT";
  return state.trim().toUpperCase();
}

export function tidyAddress(raw: string): string {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  const letters = cleaned.replace(/[^A-Za-z]+/g, "");
  if (letters && letters === letters.toUpperCase()) {
    return cleaned
      .toLowerCase()
      .replace(/\b[a-z]/g, char => char.toUpperCase());
  }
  return cleaned;
}

export function isSydneyPostcode(postcode: string): boolean {
  const code = Number(postcode.trim());
  if (!Number.isInteger(code)) return false;
  if (code >= 2000 && code <= 2234) return true;
  if (code >= 2555 && code <= 2574) return true;
  if (code >= 2745 && code <= 2780) return true;
  return false;
}

/**
 * Approximate Greater Sydney gate.
 * Coordinates use a box that keeps Hornsby, the Blue Mountains, and Sutherland,
 * and leaves out Newcastle, the Central Coast, and Wollongong.
 * Postcodes cover the same ABS Greater Sydney area when coordinates are absent.
 */
export function sydneyEligibility(input: {
  suburb: string;
  postcode: string;
  state: string;
  latitude: number | null;
  longitude: number | null;
}): "inside" | "outside" | "ambiguous" {
  const state = normaliseState(input.state);
  if (state && state !== "NSW") return "outside";

  const hasPoint =
    input.latitude != null &&
    input.longitude != null &&
    Number.isFinite(input.latitude) &&
    Number.isFinite(input.longitude);

  if (hasPoint) {
    const lat = input.latitude as number;
    const lon = input.longitude as number;
    const inside =
      lat <= -33.55 && lat >= -34.2 && lon >= 150.2 && lon <= 151.35;
    return inside ? "inside" : "outside";
  }

  if (input.postcode.trim()) {
    return isSydneyPostcode(input.postcode) ? "inside" : "outside";
  }

  if (!input.suburb.trim()) return "ambiguous";
  return "ambiguous";
}

export function buildCanonical(record: {
  rawAddress: string;
  suburb: string;
  postcode: string;
  state: string;
}): string | null {
  if (!hasCompleteStreetAddress(record.rawAddress)) return null;
  const street = tidyAddress(record.rawAddress);
  const suburb = tidyAddress(record.suburb);
  const state = normaliseState(record.state);
  const postcode = record.postcode.trim();
  let line = street;
  if (suburb && !line.toLowerCase().includes(suburb.toLowerCase())) {
    line = `${line}, ${suburb}`;
  }
  if (state && !new RegExp(`\\b${state}\\b`, "i").test(line)) {
    line = `${line} ${state}`;
  }
  if (postcode && !line.includes(postcode)) line = `${line} ${postcode}`;
  return line.replace(/\s+/g, " ").trim();
}

export function dedupeKeyFromAddress(canonical: string): string {
  return canonical
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/ +/g, " ");
}

export function sanitiseContactName(
  name: string | null | undefined
): string | null {
  if (!name) return null;
  const trimmed = name.trim();
  if (!trimmed) return null;
  if (trimmed.includes("@")) return null;
  if (/\d{6,}/.test(trimmed.replace(/\s+/g, ""))) return null;
  return trimmed;
}

export function heatBand(score: number): HeatBand {
  if (score >= HOT_SCORE) return "hot";
  if (score >= WARM_SCORE) return "warm";
  return "review";
}

export function scoreSignals(
  signals: LeadSignal[],
  listingStatus: ListingStatus
): number {
  const types = new Set(signals.map(signal => signal.type));
  let total = 0;
  for (const type of types) total += SIGNAL_WEIGHTS[type];
  if (listingStatus === "listed") total = Math.min(total, LISTED_SCORE_CAP);
  return Math.min(100, total);
}

export function filterLeads(
  leads: Lead[],
  query: { suburb?: string; minScore?: number; signal?: string }
): Lead[] {
  const suburb = (query.suburb ?? "").trim().toLowerCase();
  const minScore = query.minScore ?? 0;
  const signal = (query.signal ?? "").trim();
  return leads.filter(lead => {
    if (suburb && suburb !== "all" && lead.suburb.toLowerCase() !== suburb) {
      return false;
    }
    if (lead.heatScore < minScore) return false;
    if (
      signal &&
      signal !== "all" &&
      !lead.signals.some(item => item.type === signal)
    ) {
      return false;
    }
    return true;
  });
}

function csvCell(value: string | number | null): string {
  const text = value == null ? "" : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function toCsv(leads: Lead[], timeZone = "Australia/Sydney"): string {
  const headers = [
    "Address",
    "Suburb",
    "Postcode",
    "State",
    "Heat score",
    "Heat band",
    "Status",
    "Why it is hot",
    "Signals",
    "Contact",
    "Contact note",
    "Listing check",
    "Sources",
    "Source links",
    "Date found",
    "Data mode",
  ];
  const lines = [headers.join(",")];
  for (const lead of leads) {
    const row = [
      lead.canonicalAddress,
      lead.suburb,
      lead.postcode,
      lead.state,
      lead.heatScore,
      HEAT_BAND_LABEL[lead.heatBand],
      lead.status,
      lead.signals.map(signal => signal.summary).join(" "),
      lead.signals.map(signal => signal.label).join("; "),
      lead.contactName
        ? `${lead.contactLabel}: ${lead.contactName}`
        : lead.contactLabel,
      lead.contactNote,
      LISTING_LABEL[lead.listingStatus],
      lead.sourceLinks.map(link => link.name).join("; "),
      lead.sourceLinks.map(link => link.url).join(" "),
      formatSydneyDate(lead.firstSeenAt, timeZone),
      lead.dataMode === "demo" ? "Sample" : "Live",
    ];
    lines.push(row.map(csvCell).join(","));
  }
  return `\uFEFF${lines.join("\n")}\n`;
}

export interface ContextSale {
  address: string;
  suburb: string;
  publishedAt: string;
  summary: string;
  source: string;
  sourceName: string;
  sourceUrl: string;
  sourceRecordId: string;
}

export interface BuildRunInput {
  id: string;
  now: Date;
  trigger: RunTrigger;
  dataMode: DataMode;
  scheduleTime: string;
  timezone: string;
  records: SourceRecord[];
  previousLeads: Lead[];
  sourceHealth: SourceHealth[];
  contextSales?: ContextSale[];
}

function hold(
  record: { rawAddress: string; suburb: string; sourceName: string },
  reason: HoldReason,
  detail: string
): HeldRecord {
  return {
    rawAddress: record.rawAddress || "No address",
    suburb: record.suburb,
    sourceName: record.sourceName,
    reason,
    reasonLabel: HOLD_REASON_LABEL[reason],
    detail,
  };
}

function signalFrom(record: SourceRecord): LeadSignal {
  return {
    type: record.signalType,
    label: SIGNAL_LABEL[record.signalType],
    summary: record.summary,
    publishedAt: record.publishedAt ?? "",
    source: record.source,
    sourceName: record.sourceName,
    sourceUrl: record.sourceUrl,
    sourceRecordId: record.sourceRecordId,
  };
}

function earlierIso(left: string, right: string): string {
  const a = Date.parse(left);
  const b = Date.parse(right);
  if (Number.isNaN(a)) return right;
  if (Number.isNaN(b)) return left;
  return a <= b ? left : right;
}

function listingCheckFailed(health: SourceHealth[]): boolean {
  const listing = health.filter(item => item.role === "listing");
  return (
    listing.some(item => item.status === "error") &&
    !listing.some(item => item.status === "ok")
  );
}

interface Group {
  records: SourceRecord[];
  previous?: Lead;
  canonical: string;
  suburb: string;
  postcode: string;
  state: string;
}

function collapsePrevious(leads: Lead[]): Lead[] {
  const map = new Map<string, Lead>();
  for (const lead of leads) {
    const existing = map.get(lead.dedupeKey);
    if (!existing) {
      map.set(lead.dedupeKey, lead);
      continue;
    }
    const signals = new Map<string, LeadSignal>();
    for (const signal of [...existing.signals, ...lead.signals]) {
      const key = `${signal.source}:${signal.sourceRecordId}`;
      const prior = signals.get(key);
      if (!prior) {
        signals.set(key, signal);
        continue;
      }
      signals.set(key, {
        ...prior,
        publishedAt: earlierIso(prior.publishedAt, signal.publishedAt),
      });
    }
    const firstSeenAt = earlierIso(existing.firstSeenAt, lead.firstSeenAt);
    map.set(lead.dedupeKey, {
      ...(Date.parse(existing.firstSeenAt) <= Date.parse(lead.firstSeenAt)
        ? existing
        : lead),
      firstSeenAt,
      signals: [...signals.values()],
    });
  }
  return [...map.values()];
}

export function buildRun(input: BuildRunInput): ProspectRun {
  const held: HeldRecord[] = [];
  const groups = new Map<string, Group>();
  const failedListing = listingCheckFailed(input.sourceHealth);

  for (const record of input.records) {
    const canonical = buildCanonical(record);
    if (!canonical) {
      held.push(
        hold(
          record,
          "incomplete_address",
          "No street number and street name were confirmed. A suburb alone cannot be a lead."
        )
      );
      continue;
    }
    const geo = sydneyEligibility(record);
    if (geo === "outside") {
      held.push(
        hold(
          record,
          "outside_sydney",
          "The address is outside Greater Sydney. This campaign stays in Sydney."
        )
      );
      continue;
    }
    if (geo === "ambiguous") {
      held.push(
        hold(
          record,
          "ambiguous_location",
          "The location is not confirmed as Greater Sydney."
        )
      );
      continue;
    }
    const key = dedupeKeyFromAddress(canonical);
    const group = groups.get(key) ?? {
      records: [],
      canonical,
      suburb: tidyAddress(record.suburb),
      postcode: record.postcode.trim(),
      state: normaliseState(record.state) || "NSW",
    };
    group.records.push(record);
    if (!group.suburb && record.suburb)
      group.suburb = tidyAddress(record.suburb);
    groups.set(key, group);
  }

  for (const previous of collapsePrevious(
    input.previousLeads.filter(lead => lead.dataMode === input.dataMode)
  )) {
    const group = groups.get(previous.dedupeKey) ?? {
      records: [],
      canonical: previous.canonicalAddress,
      suburb: previous.suburb,
      postcode: previous.postcode,
      state: previous.state,
    };
    group.previous = group.previous
      ? collapsePrevious([group.previous, previous])[0]
      : previous;
    groups.set(previous.dedupeKey, group);
  }

  const leads: Lead[] = [];

  for (const [key, group] of groups) {
    for (const sale of input.contextSales ?? []) {
      if (freshnessOf(sale.publishedAt, input.now) !== "fresh") continue;
      if (group.suburb.toLowerCase() !== sale.suburb.trim().toLowerCase())
        continue;
      if (dedupeKeyFromAddress(sale.address) === key) continue;
      const sourceRecordId = `${sale.sourceRecordId}@${key}`;
      if (
        group.records.some(record => record.sourceRecordId === sourceRecordId)
      )
        continue;
      group.records.push({
        source: sale.source,
        sourceName: sale.sourceName,
        sourceRecordId,
        sourceUrl: sale.sourceUrl,
        publishedAt: sale.publishedAt,
        signalType: "nearby_sale",
        summary: sale.summary,
        rawAddress: group.canonical,
        suburb: group.suburb,
        postcode: group.postcode,
        state: group.state,
        latitude: null,
        longitude: null,
        listingStatus: "unverified",
        contactName: null,
        contactLabel: "No public contact",
        contactNote: "Nearby sale context. No phone number or email is stored.",
        dataMode: input.dataMode,
      });
    }

    const merged = new Map<string, LeadSignal>();
    for (const signal of group.previous?.signals ?? []) {
      merged.set(`${signal.source}:${signal.sourceRecordId}`, signal);
    }
    for (const record of group.records) {
      const signal = signalFrom(record);
      const id = `${signal.source}:${signal.sourceRecordId}`;
      const prior = merged.get(id);
      if (!prior) {
        merged.set(id, signal);
        continue;
      }
      merged.set(id, {
        ...signal,
        publishedAt: earlierIso(prior.publishedAt, signal.publishedAt),
      });
    }

    const fresh: LeadSignal[] = [];
    let sawCold = false;
    let sawFuture = false;
    for (const signal of merged.values()) {
      const state = freshnessOf(signal.publishedAt, input.now);
      if (state === "fresh") fresh.push(signal);
      else if (state === "cold") sawCold = true;
      else if (
        signal.publishedAt &&
        Date.parse(signal.publishedAt) > input.now.getTime()
      ) {
        sawFuture = true;
      }
    }

    const sourceName =
      group.records[0]?.sourceName ??
      group.previous?.sourceLinks[0]?.name ??
      "Saved lead";

    if (fresh.length === 0) {
      const reason: HoldReason = sawCold ? "cold" : "future_or_missing_time";
      const detail = sawCold
        ? "The signal is older than the 14 day window. Fetching it again does not make it fresh."
        : sawFuture
          ? "The publication time is in the future."
          : "The publication time is missing.";
      held.push(
        hold(
          {
            rawAddress: group.canonical,
            suburb: group.suburb,
            sourceName,
          },
          reason,
          detail
        )
      );
      continue;
    }

    const recordStatuses = group.records.map(record => record.listingStatus);
    let listingStatus: ListingStatus =
      group.previous?.listingStatus ?? "unverified";
    if (recordStatuses.includes("sold")) listingStatus = "sold";
    else if (recordStatuses.includes("listed")) listingStatus = "listed";
    else if (recordStatuses.includes("not_found")) listingStatus = "not_found";
    else if (group.records.length > 0 && !group.previous)
      listingStatus = "unverified";
    if (failedListing) listingStatus = "unverified";

    if (listingStatus === "sold") {
      held.push(
        hold(
          { rawAddress: group.canonical, suburb: group.suburb, sourceName },
          "already_sold",
          "The property is recorded as sold, so it is not a seller lead."
        )
      );
      continue;
    }

    const heatScore = scoreSignals(fresh, listingStatus);
    const contactRecord =
      group.records.find(record => sanitiseContactName(record.contactName)) ??
      group.records[0];
    const contactName = sanitiseContactName(
      contactRecord?.contactName ?? group.previous?.contactName
    );
    const contactLabel = contactName
      ? contactRecord?.contactLabel || group.previous?.contactLabel || "Contact"
      : "No public contact";
    const contactNote =
      (contactName
        ? contactRecord?.contactNote || group.previous?.contactNote
        : contactRecord?.contactNote || group.previous?.contactNote) ||
      "No phone number or email is stored.";

    const links = new Map<string, { name: string; url: string }>();
    for (const signal of fresh) {
      if (signal.sourceUrl)
        links.set(signal.sourceUrl, {
          name: signal.sourceName,
          url: signal.sourceUrl,
        });
    }

    const firstSeenAt = group.previous
      ? earlierIso(group.previous.firstSeenAt, input.now.toISOString())
      : input.now.toISOString();

    leads.push({
      id: `lead_${key.replace(/ +/g, "_")}`,
      dedupeKey: key,
      dataMode: input.dataMode,
      canonicalAddress: group.canonical,
      suburb: group.suburb,
      postcode: group.postcode || group.previous?.postcode || "",
      state: group.state,
      signals: fresh.sort(
        (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
      ),
      heatScore,
      heatBand: heatBand(heatScore),
      status: listingStatus === "listed" ? "Listed" : "Ready for review",
      listingStatus,
      contactName,
      contactLabel,
      contactNote,
      firstSeenAt,
      sourceLinks: [...links.values()],
    });
  }

  leads.sort(
    (a, b) => b.heatScore - a.heatScore || a.suburb.localeCompare(b.suburb)
  );

  const startedAt = input.now.toISOString();
  return {
    id: input.id,
    startedAt,
    finishedAt: startedAt,
    trigger: input.trigger,
    dataMode: input.dataMode,
    scheduleTime: input.scheduleTime,
    timezone: input.timezone,
    leads,
    held,
    sources: input.sourceHealth,
  };
}

export interface ConfigFlags {
  dataMode: DataMode;
  scheduleTime: string;
  timezone: string;
  cron: string;
  planningEnabled: boolean;
  domainConfigured: boolean;
  proptrackReady: boolean;
}

export function buildPublicConfig(flags: ConfigFlags): PublicConfig {
  const live = flags.dataMode === "live";
  return {
    dataMode: flags.dataMode,
    scheduleTime: flags.scheduleTime,
    scheduleLabel: scheduleLabelFor(flags.scheduleTime, flags.cron),
    cron: flags.cron,
    timezone: flags.timezone,
    sources: [
      {
        id: "sample",
        name: "Sample set",
        kind: "sample",
        configured: true,
        active: !live,
        needs: "On when data mode is sample. No key. Records are fictional.",
      },
      {
        id: "planning_portal",
        name: "NSW Planning Portal",
        kind: "live",
        configured: flags.planningEnabled,
        active: live && flags.planningEnabled,
        needs: "Public open data. No key. Used when data mode is live.",
      },
      {
        id: "domain",
        name: "Domain",
        kind: "live",
        configured: flags.domainConfigured,
        active: live && flags.domainConfigured,
        needs:
          "Add a Domain client id and client secret. Used when data mode is live.",
      },
      {
        id: "proptrack",
        name: "PropTrack",
        kind: "live",
        configured: flags.proptrackReady,
        active: live && flags.proptrackReady,
        needs:
          "Add a PropTrack key, base URL, and listings path from your contract.",
      },
    ],
  };
}
