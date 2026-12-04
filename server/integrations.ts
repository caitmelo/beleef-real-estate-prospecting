// Optional external integrations. Each one is off unless its env var / setting is present.
import type { ListingStatus } from "../shared/types";

// ─── Listing cross-check (Domain API) ─────────────────────────────────────────
// Set DOMAIN_API_KEY (from developer.domain.com.au) to check whether a property
// is already listed for sale. Without it, every lead is "unverified" — never
// assumed off-market. Validate the endpoint/plan against Domain's current docs.

export interface ListingResult {
  status: ListingStatus;
  note: string;
  url?: string;
}

const suburbCache = new Map<string, { addresses: { text: string; url?: string }[] } | Error>();

export function domainConfigured(): boolean {
  return Boolean(process.env.DOMAIN_API_KEY);
}

export function resetListingCache(): void {
  suburbCache.clear();
}

async function domainSuburbListings(suburb: string, postcode: string) {
  const key = `${suburb}|${postcode}`;
  const cached = suburbCache.get(key);
  if (cached instanceof Error) throw cached;
  if (cached) return cached;
  try {
    const res = await fetch("https://api.domain.com.au/v1/listings/residential/_search", {
      method: "POST",
      headers: { "X-Api-Key": process.env.DOMAIN_API_KEY!, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        listingType: "Sale",
        pageSize: 200,
        locations: [{ state: "NSW", suburb, postCode: postcode, includeSurroundingSuburbs: false }],
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`Domain API HTTP ${res.status}`);
    const json = (await res.json()) as Array<{ listing?: { propertyDetails?: { displayableAddress?: string; streetNumber?: string; street?: string }; listingSlug?: string } }>;
    const addresses = json.map((r) => ({
      text: `${r.listing?.propertyDetails?.streetNumber ?? ""} ${r.listing?.propertyDetails?.street ?? r.listing?.propertyDetails?.displayableAddress ?? ""}`,
      url: r.listing?.listingSlug ? `https://www.domain.com.au/${r.listing.listingSlug}` : undefined,
    }));
    const value = { addresses };
    suburbCache.set(key, value);
    return value;
  } catch (e) {
    const err = e instanceof Error ? e : new Error(String(e));
    suburbCache.set(key, err);
    throw err;
  }
}

const norm = (s: string) =>
  s.toLowerCase()
    .replace(/\bstreet\b/g, "st").replace(/\broad\b/g, "rd").replace(/\bavenue\b/g, "ave")
    .replace(/\bparade\b/g, "pde").replace(/\bcrescent\b/g, "cres").replace(/\bplace\b/g, "pl")
    .replace(/\bdrive\b/g, "dr").replace(/[^a-z0-9/]/g, "");

export async function checkListing(streetLine: string, suburb: string, postcode: string): Promise<ListingResult> {
  if (!domainConfigured()) return { status: "unverified", note: "Listing check not connected (add DOMAIN_API_KEY)" };
  try {
    const { addresses } = await domainSuburbListings(suburb, postcode);
    const target = norm(streetLine);
    const hit = addresses.find((a) => norm(a.text) === target);
    if (hit) return { status: "listed", note: "Active sale listing found on Domain", url: hit.url };
    return { status: "not_found", note: `No active Domain sale listing in ${suburb} matches this address` };
  } catch (e) {
    return { status: "unverified", note: `Listing check failed: ${(e as Error).message}` };
  }
}

// ─── Geocoder (OpenStreetMap Nominatim) ───────────────────────────────────────
// Optional, off by default. Used only to resolve a suburb/postcode the built-in
// suburb table doesn't know. Respects Nominatim's 1 request/second policy.

let lastGeocode = 0;

export async function geocodePostcode(streetLine: string, suburb: string): Promise<{ postcode?: string; suburb?: string } | null> {
  const wait = Math.max(0, lastGeocode + 1100 - Date.now());
  if (wait) await new Promise((r) => setTimeout(r, wait));
  lastGeocode = Date.now();
  const q = new URLSearchParams({ q: `${streetLine}, ${suburb}, NSW, Australia`, format: "jsonv2", addressdetails: "1", limit: "1", countrycodes: "au" });
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${q}`, {
      headers: { "User-Agent": "BELeEF-Prospecting/1.0 (daily lead digest)" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const [hit] = (await res.json()) as Array<{ address?: { postcode?: string; suburb?: string; town?: string; city_district?: string } }>;
    if (!hit?.address?.postcode) return null;
    return { postcode: hit.address.postcode, suburb: hit.address.suburb ?? hit.address.town ?? hit.address.city_district };
  } catch {
    return null;
  }
}
