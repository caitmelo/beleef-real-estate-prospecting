import {
  createDemoRecords,
  SAMPLE_SOURCE_HEALTH,
} from "../../shared/demoRecords";
import {
  civilDateToIso,
  hasCompleteStreetAddress,
  sanitiseContactName,
  sydneyDateKey,
  sydneyEligibility,
  type ContextSale,
  type ListingStatus,
  type SignalType,
  type SourceHealth,
  type SourceRecord,
} from "../../shared/prospecting";
import type { AppConfig } from "./config";

export interface SourceCollection {
  records: SourceRecord[];
  contextSales?: ContextSale[];
  health: SourceHealth;
}

export interface CollectInput {
  now: Date;
  config: AppConfig;
  fetchImpl: typeof fetch;
}

export interface SourceAdapter {
  id: string;
  name: string;
  role: SourceHealth["role"];
  collect(input: CollectInput): Promise<SourceCollection>;
}

function health(
  adapter: Pick<SourceAdapter, "id" | "name" | "role">,
  status: SourceHealth["status"],
  detail: string
): SourceHealth {
  return {
    id: adapter.id,
    name: adapter.name,
    role: adapter.role,
    status,
    detail,
  };
}

export const demoSource: SourceAdapter = {
  id: "sample",
  name: "Sample set",
  role: "sample",
  async collect(input) {
    return {
      records: createDemoRecords(input.now),
      health: SAMPLE_SOURCE_HEALTH,
    };
  },
};

interface PlanningLocation {
  FullAddress?: string;
  Suburb?: string;
  Postcode?: string;
  State?: string;
  X?: string;
  Y?: string;
}

interface PlanningApplication {
  PlanningPortalApplicationNumber?: string;
  LodgementDate?: string;
  ApplicationType?: string;
  Council?: { CouncilName?: string };
  DevelopmentType?: { DevelopmentType?: string }[] | string;
  Location?: PlanningLocation[];
}

function developmentSummary(application: PlanningApplication): string {
  const raw = application.DevelopmentType;
  const names = Array.isArray(raw)
    ? raw.map(item => item.DevelopmentType).filter(Boolean)
    : raw
      ? [raw]
      : [];
  const kind =
    names[0] || application.ApplicationType || "Development application";
  const council = application.Council?.CouncilName;
  const pan = application.PlanningPortalApplicationNumber;
  const who = council ? ` with ${council}` : "";
  const id = pan ? ` ${pan}` : "";
  return `Development application${id} lodged${who}. ${kind}.`;
}

export function mapPlanningPayload(
  payload: unknown,
  now: Date,
  timeZone: string
): SourceRecord[] {
  const applications = (payload as { Application?: PlanningApplication[] })
    ?.Application;
  if (!Array.isArray(applications)) return [];
  const records: SourceRecord[] = [];
  for (const application of applications) {
    const locations = Array.isArray(application.Location)
      ? application.Location
      : [];
    const publishedAt = application.LodgementDate
      ? /^\d{4}-\d{2}-\d{2}$/.test(application.LodgementDate)
        ? civilDateToIso(application.LodgementDate, now, timeZone)
        : application.LodgementDate
      : null;
    locations.forEach((location, index) => {
      const address = location.FullAddress?.trim();
      if (!address) return;
      const lat = location.Y != null ? Number(location.Y) : null;
      const lon = location.X != null ? Number(location.X) : null;
      records.push({
        source: "planning_portal",
        sourceName: "NSW Planning Portal",
        sourceRecordId: `${application.PlanningPortalApplicationNumber ?? "da"}-${index}`,
        sourceUrl:
          "https://www.planningportal.nsw.gov.au/opendata/dataset/online-da-data-api",
        publishedAt,
        signalType: "planning_activity",
        summary: developmentSummary(application),
        rawAddress: address,
        suburb: location.Suburb ?? "",
        postcode: String(location.Postcode ?? ""),
        state: location.State ?? "NSW",
        latitude: Number.isFinite(lat) ? lat : null,
        longitude: Number.isFinite(lon) ? lon : null,
        listingStatus: "unverified",
        contactName: null,
        contactLabel: "No public contact",
        contactNote:
          "The planning feed does not include a phone number or email. The applicant may be a consultant, not the owner.",
        dataMode: "live",
      });
    });
  }
  return records;
}

async function planningPage(
  input: CollectInput,
  pageNumber: number,
  from: string,
  to: string
): Promise<{ applications: unknown; totalPages: number }> {
  const response = await input.fetchImpl(input.config.planningBaseUrl, {
    headers: {
      Accept: "application/json",
      PageSize: "100",
      PageNumber: String(pageNumber),
      filters: JSON.stringify({
        filters: { LodgementDateFrom: from, LodgementDateTo: to },
      }),
    },
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) {
    throw new Error(`Planning Portal returned HTTP ${response.status}.`);
  }
  const payload = (await response.json()) as {
    Application?: unknown[];
    TotalPages?: number;
  };
  return { applications: payload, totalPages: Number(payload.TotalPages ?? 1) };
}

export const planningSource: SourceAdapter = {
  id: "planning_portal",
  name: "NSW Planning Portal",
  role: "planning",
  async collect(input) {
    if (!input.config.planningEnabled) {
      return {
        records: [],
        health: health(
          planningSource,
          "skipped",
          "Planning Portal is turned off."
        ),
      };
    }
    try {
      const end = input.now;
      const start = new Date(end.getTime() - 14 * 24 * 60 * 60 * 1000);
      const from = sydneyDateKey(start, input.config.timezone);
      const to = sydneyDateKey(end, input.config.timezone);
      const first = await planningPage(input, 1, from, to);
      const payload = first.applications as { Application?: unknown[] };
      if (first.totalPages > 1) {
        try {
          const second = await planningPage(input, 2, from, to);
          const more = (second.applications as { Application?: unknown[] })
            .Application;
          payload.Application = [
            ...(payload.Application ?? []),
            ...(more ?? []),
          ];
        } catch {
          // Keep the first page if the next page fails.
        }
      }
      const records = mapPlanningPayload(
        payload,
        input.now,
        input.config.timezone
      )
        .filter(
          record =>
            hasCompleteStreetAddress(record.rawAddress) &&
            sydneyEligibility(record) === "inside"
        )
        .slice(0, 80);
      return {
        records,
        health: health(
          planningSource,
          "ok",
          `${records.length} Greater Sydney planning records kept from the public feed. No owner contact is included.`
        ),
      };
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Planning Portal request failed.";
      return {
        records: [],
        health: health(planningSource, "error", message),
      };
    }
  },
};

interface DomainListing {
  listing?: {
    id?: number | string;
    status?: string;
    listingSlug?: string;
    dateListed?: string;
    dateSold?: string;
    dateUpdated?: string;
    propertyDetails?: {
      displayableAddress?: string;
      streetNumber?: string;
      street?: string;
      suburb?: string;
      postcode?: string;
      state?: string;
      unitNumber?: string;
    };
    priceDetails?: {
      displayPrice?: string;
      priceReduced?: boolean;
    };
    advertiser?: { name?: string };
    soldData?: { soldDate?: string };
  };
}

function domainAddress(listing: DomainListing["listing"]): string {
  const details = listing?.propertyDetails;
  if (!details) return "";
  if (details.displayableAddress) return details.displayableAddress;
  return [
    details.unitNumber,
    details.streetNumber,
    details.street,
    details.suburb,
    details.state,
    details.postcode,
  ]
    .filter(Boolean)
    .join(" ");
}

function domainTime(
  listing: DomainListing["listing"],
  kind: "sale" | "sold"
): string | null {
  if (kind === "sold") {
    return listing?.soldData?.soldDate || listing?.dateSold || null;
  }
  return listing?.dateUpdated || listing?.dateListed || null;
}

export function mapDomainListings(
  payload: unknown,
  kind: "sale" | "sold",
  now: Date
): { records: SourceRecord[]; contextSales: ContextSale[] } {
  const list = Array.isArray(payload)
    ? payload
    : payload &&
        typeof payload === "object" &&
        Array.isArray((payload as { listings?: unknown[] }).listings)
      ? (payload as { listings: unknown[] }).listings
      : null;
  if (!list) return { records: [], contextSales: [] };
  const records: SourceRecord[] = [];
  const contextSales: ContextSale[] = [];
  for (const item of list as DomainListing[]) {
    const listing = item.listing ?? (item as DomainListing["listing"]);
    if (!listing) continue;
    const address = domainAddress(listing);
    const details = listing.propertyDetails ?? {};
    const display = listing.priceDetails?.displayPrice ?? "";
    const reduced =
      listing.priceDetails?.priceReduced === true || /reduced/i.test(display);
    const slug = listing.listingSlug;
    const sourceUrl = slug
      ? `https://www.domain.com.au/${slug}`
      : "https://www.domain.com.au/";
    const publishedRaw = domainTime(listing, kind);
    const publishedAt =
      publishedRaw && /^\d{4}-\d{2}-\d{2}$/.test(publishedRaw)
        ? civilDateToIso(publishedRaw, now)
        : publishedRaw;
    const agent = sanitiseContactName(listing.advertiser?.name ?? null);

    if (kind === "sold") {
      if (!publishedAt || !address) continue;
      contextSales.push({
        address,
        suburb: details.suburb ?? "",
        publishedAt,
        summary: `A Domain sale was recorded in ${details.suburb || "this suburb"}.`,
        source: "domain",
        sourceName: "Domain",
        sourceUrl,
        sourceRecordId: `sold-${listing.id ?? address}`,
      });
      continue;
    }

    if (!reduced || !address) continue;
    records.push({
      source: "domain",
      sourceName: "Domain",
      sourceRecordId: `sale-${listing.id ?? address}`,
      sourceUrl,
      publishedAt,
      signalType: "price_change" satisfies SignalType,
      summary: "Domain reports a reduced asking price on a live listing.",
      rawAddress: address,
      suburb: details.suburb ?? "",
      postcode: String(details.postcode ?? ""),
      state: details.state ?? "NSW",
      latitude: null,
      longitude: null,
      listingStatus: "listed" satisfies ListingStatus,
      contactName: agent,
      contactLabel: agent ? "Listing agent" : "No public contact",
      contactNote: agent
        ? "Public agency name only. No phone number or email is stored."
        : "No phone number or email is stored.",
      dataMode: "live",
    });
  }
  return { records, contextSales };
}

async function domainToken(input: CollectInput): Promise<string> {
  const id = input.config.domainClientId;
  const secret = input.config.domainClientSecret;
  const basic = Buffer.from(`${id}:${secret}`).toString("base64");
  const response = await input.fetchImpl(
    "https://auth.domain.com.au/v1/connect/token",
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials&scope=api_listings_read",
      signal: AbortSignal.timeout(20000),
    }
  );
  if (!response.ok) {
    throw new Error(`Domain login returned HTTP ${response.status}.`);
  }
  const payload = (await response.json()) as { access_token?: string };
  if (!payload.access_token)
    throw new Error("Domain login did not return a token.");
  return payload.access_token;
}

async function domainSearch(
  input: CollectInput,
  token: string,
  suburb: string,
  listingType: "Sale" | "Sold"
): Promise<unknown> {
  const response = await input.fetchImpl(
    "https://api.domain.com.au/v1/listings/residential/_search",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        listingType,
        pageSize: 20,
        pageNumber: 1,
        propertyTypes: ["House", "Townhouse", "ApartmentUnitFlat", "Villa"],
        locations: [
          {
            state: "NSW",
            suburb,
            includeSurroundingSuburbs: false,
          },
        ],
      }),
      signal: AbortSignal.timeout(20000),
    }
  );
  if (!response.ok) {
    throw new Error(
      `Domain search for ${suburb} returned HTTP ${response.status}.`
    );
  }
  return response.json();
}

export const domainSource: SourceAdapter = {
  id: "domain",
  name: "Domain",
  role: "listing",
  async collect(input) {
    if (!input.config.domainClientId || !input.config.domainClientSecret) {
      return {
        records: [],
        health: health(
          domainSource,
          "skipped",
          "Add a Domain client id and client secret to search listings. No records were created."
        ),
      };
    }
    try {
      const token = await domainToken(input);
      const records: SourceRecord[] = [];
      const contextSales: ContextSale[] = [];
      const notes: string[] = [];
      for (const suburb of input.config.suburbs) {
        try {
          const sales = await domainSearch(input, token, suburb, "Sale");
          const sold = await domainSearch(input, token, suburb, "Sold");
          const saleMapped = mapDomainListings(sales, "sale", input.now);
          const soldMapped = mapDomainListings(sold, "sold", input.now);
          records.push(...saleMapped.records, ...soldMapped.records);
          contextSales.push(
            ...saleMapped.contextSales,
            ...soldMapped.contextSales
          );
        } catch (error) {
          notes.push(
            error instanceof Error ? error.message : `${suburb} failed.`
          );
        }
      }
      if (
        records.length === 0 &&
        notes.length === input.config.suburbs.length
      ) {
        return {
          records: [],
          health: health(
            domainSource,
            "error",
            notes[0] ?? "Domain search failed."
          ),
        };
      }
      const detail = notes.length
        ? `${records.length} Domain records kept. Some suburbs failed. ${notes[0]}`
        : `${records.length} price changes and ${contextSales.length} sales kept. Sold homes are context for other leads, not seller leads.`;
      return {
        records,
        contextSales,
        health: health(domainSource, "ok", detail),
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Domain request failed.";
      return { records: [], health: health(domainSource, "error", message) };
    }
  },
};

export const proptrackSource: SourceAdapter = {
  id: "proptrack",
  name: "PropTrack",
  role: "listing",
  async collect(input) {
    if (!input.config.proptrackApiKey) {
      return {
        records: [],
        health: health(
          proptrackSource,
          "skipped",
          "Add a PropTrack API key to use this source. No records were created."
        ),
      };
    }
    if (!input.config.proptrackApiBase || !input.config.proptrackListingsPath) {
      return {
        records: [],
        health: health(
          proptrackSource,
          "skipped",
          "Add the PropTrack base URL and listings path from your contract. The key is set and no unverified endpoint was called."
        ),
      };
    }
    const path = input.config.proptrackListingsPath.startsWith("/")
      ? input.config.proptrackListingsPath
      : `/${input.config.proptrackListingsPath}`;
    try {
      const response = await input.fetchImpl(
        `${input.config.proptrackApiBase}${path}`,
        {
          headers: {
            Authorization: `Bearer ${input.config.proptrackApiKey}`,
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(20000),
        }
      );
      if (!response.ok) {
        return {
          records: [],
          health: health(
            proptrackSource,
            "error",
            `PropTrack returned HTTP ${response.status}. No records were created.`
          ),
        };
      }
      const payload = (await response.json()) as
        | { listings?: unknown[] }
        | unknown[];
      const listings = Array.isArray(payload) ? payload : payload.listings;
      if (!Array.isArray(listings)) {
        return {
          records: [],
          health: health(
            proptrackSource,
            "error",
            "PropTrack response was not a listing list. No records were created."
          ),
        };
      }
      const records = mapLooseListings(listings, input.now);
      return {
        records,
        health: health(
          proptrackSource,
          "ok",
          `${records.length} PropTrack records matched the expected address fields.`
        ),
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "PropTrack request failed.";
      return { records: [], health: health(proptrackSource, "error", message) };
    }
  },
};

function mapLooseListings(listings: unknown[], now: Date): SourceRecord[] {
  const records: SourceRecord[] = [];
  for (const item of listings) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const address = typeof row.address === "string" ? row.address : "";
    const suburb = typeof row.suburb === "string" ? row.suburb : "";
    const postcode = row.postcode != null ? String(row.postcode) : "";
    const state = typeof row.state === "string" ? row.state : "NSW";
    const published =
      typeof row.publishedAt === "string"
        ? row.publishedAt
        : typeof row.date === "string"
          ? row.date
          : null;
    const signal = row.signalType;
    const allowed: SignalType[] = [
      "expired_listing",
      "withdrawn_listing",
      "rental_withdrawn",
      "price_change",
      "planning_activity",
      "nearby_sale",
      "long_ownership",
    ];
    if (
      !address ||
      !published ||
      typeof signal !== "string" ||
      !allowed.includes(signal as SignalType)
    ) {
      continue;
    }
    const publishedAt = /^\d{4}-\d{2}-\d{2}$/.test(published)
      ? civilDateToIso(published, now)
      : published;
    records.push({
      source: "proptrack",
      sourceName: "PropTrack",
      sourceRecordId: String(row.id ?? address),
      sourceUrl:
        typeof row.url === "string" ? row.url : "https://www.proptrack.com.au/",
      publishedAt,
      signalType: signal as SignalType,
      summary:
        typeof row.summary === "string"
          ? row.summary
          : "PropTrack returned this signal under your contract.",
      rawAddress: address,
      suburb,
      postcode,
      state,
      latitude: null,
      longitude: null,
      listingStatus: "unverified",
      contactName: null,
      contactLabel: "No public contact",
      contactNote: "No phone number or email is stored.",
      dataMode: "live",
    });
  }
  return records;
}

export function sourcesFor(config: AppConfig): SourceAdapter[] {
  if (config.dataMode === "demo") return [demoSource];
  const sources: SourceAdapter[] = [];
  if (config.planningEnabled) sources.push(planningSource);
  sources.push(domainSource, proptrackSource);
  return sources;
}
