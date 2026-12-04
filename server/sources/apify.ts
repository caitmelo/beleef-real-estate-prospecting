// Apify actors (apify.com) for deeper Gumtree and Facebook coverage, run under YOUR
// Apify account (APIFY_TOKEN). These are third-party scrapers of public pages: check
// each site's terms and your privacy obligations before switching them on.
//
// Each source has an editable actor ID + JSON input template, because community
// actors change. Placeholders (replaced with JSON values):
//   {{queriesWithSuburb}}  e.g. ["garage sale Hurstville", "moving sale Hurstville", …]
//   {{queries}}            the seller phrases on their own
//   {{groupUrls}}          [{"url": "https://facebook.com/groups/…"}, …]
//   {{marketplaceUrls}}    [{"url": "https://www.facebook.com/marketplace/sydney/search?query=…"}, …]
//   {{days}} {{max}}       freshness window, max results
import type { ApifySourceConfig, RawSignal } from "../../shared/types";

export const SELLER_PHRASES = ["garage sale", "moving sale", "deceased estate", "estate sale", "downsizing", "everything must go", "moving interstate", "house for sale by owner"];

export const APIFY_PRESETS: Record<"gumtree" | "facebookGroups" | "facebookMarketplace", ApifySourceConfig> = {
  gumtree: {
    enabled: false,
    actorId: "muhammadafzal/gumtree-scraper-au-uk-nz-za",
    inputTemplate: '{\n  "keywords": {{queriesWithSuburb}},\n  "regions": ["au"],\n  "maxResults": {{max}}\n}',
  },
  facebookGroups: {
    enabled: false,
    actorId: "apify/facebook-groups-scraper",
    inputTemplate: '{\n  "startUrls": {{groupUrls}},\n  "resultsLimit": {{max}},\n  "viewOption": "CHRONOLOGICAL",\n  "onlyPostsNewerThan": "{{days}} days"\n}',
  },
  facebookMarketplace: {
    enabled: false,
    actorId: "apify/facebook-marketplace-scraper",
    inputTemplate: '{\n  "startUrls": {{marketplaceUrls}},\n  "resultsLimit": {{max}}\n}',
  },
};

export function apifyConfigured() {
  return Boolean(process.env.APIFY_TOKEN);
}

export function fillTemplate(tpl: string, vars: Record<string, unknown>): unknown {
  const filled = tpl
    .replace(/"\{\{(\w+)\}\}"/g, (_m, k) => JSON.stringify(vars[k] ?? null))
    .replace(/\{\{(\w+)\}\}/g, (_m, k) => {
      const v = vars[k];
      return Array.isArray(v) || (v && typeof v === "object") ? JSON.stringify(v) : String(v ?? "");
    });
  return JSON.parse(filled);
}

// ─── Tolerant mapping of whatever shape an actor returns ──────────────────────

type Item = Record<string, unknown>;

function pick(it: Item, keys: string[]): unknown {
  for (const k of keys) {
    const v = k.split(".").reduce<unknown>((o, p) => (o && typeof o === "object" ? (o as Item)[p] : undefined), it);
    if (v != null && v !== "") return v;
  }
  return undefined;
}

function str(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return v.map(str).filter(Boolean).join(", ");
  if (typeof v === "object") return Object.values(v as Item).filter((x) => typeof x === "string").join(", ");
  return "";
}

function toIso(v: unknown): string | undefined {
  if (v == null || v === "") return undefined;
  if (typeof v === "number") return new Date(v < 1e12 ? v * 1000 : v).toISOString();
  const t = Date.parse(String(v));
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

export function mapItem(it: Item, source: string, now: Date, suburbHint?: string): RawSignal | null {
  const text = [
    str(pick(it, ["title", "name", "marketplace_listing_title", "listingTitle"])),
    str(pick(it, ["description", "text", "message", "postText", "content", "body", "redacted_description.text", "custom_title"])),
  ]
    .filter(Boolean)
    .join(" — ");
  if (!text.trim()) return null;
  const url = str(pick(it, ["url", "link", "postUrl", "listingUrl", "facebookUrl", "permalink", "topLevelUrl"]));
  const id = str(pick(it, ["id", "postId", "listingId", "legacyId", "adId"])) || url || text.slice(0, 80);
  return {
    id: `${source}-${id}`,
    source,
    sourceRecordId: id,
    sourceUrl: /^https?:\/\//.test(url) ? url : undefined,
    title: str(pick(it, ["title", "name", "marketplace_listing_title"])) || undefined,
    text,
    publishedAt: toIso(pick(it, ["date_posted", "datePosted", "postedAt", "time", "timestamp", "createdAt", "creation_time", "listedAt", "date", "publishedAt"])),
    firstSeenAt: now.toISOString(),
    locationText: str(pick(it, ["location", "locality", "suburb", "location_text", "city", "address", "listingLocation", "marketplace_listing_location", "location.reverse_geocode.city"])) || undefined,
    suburbHint,
  };
}

export async function runActor(cfg: ApifySourceConfig, vars: Record<string, unknown>): Promise<Item[]> {
  const input = fillTemplate(cfg.inputTemplate, vars);
  const actor = cfg.actorId.trim().replace("/", "~");
  const res = await fetch(`${process.env.APIFY_BASE || "https://api.apify.com"}/v2/acts/${encodeURIComponent(actor)}/run-sync-get-dataset-items?timeout=280&clean=true`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.APIFY_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(300_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Apify ${cfg.actorId} HTTP ${res.status} ${body.slice(0, 160)}`);
  }
  const json = await res.json();
  return Array.isArray(json) ? (json as Item[]) : [];
}
