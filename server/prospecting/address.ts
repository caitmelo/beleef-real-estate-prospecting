import { makeRequest, type GeocodingResult } from "../_core/map";
import { hasStreetNumber, isSydneyLga, normalise } from "./rules";

const routeNormalise = (value: string) => normalise(value.replace(/\b(st|rd|ave|av|dr|pde|ct|pl|cres|cct|hwy|ln|tce|cl|blvd)\b/gi, word => ({ st: "street", rd: "road", ave: "avenue", av: "avenue", dr: "drive", pde: "parade", ct: "court", pl: "place", cres: "crescent", cct: "circuit", hwy: "highway", ln: "lane", tce: "terrace", cl: "close", blvd: "boulevard" })[word.toLowerCase()] ?? word));
export type AddressResult = { addressStatus: string; addressReason: string; canonicalAddress: string | null; latitude: number | null; longitude: number | null; lga: string | null; verifiedAt: number | null };
const failure = (addressStatus: string, addressReason: string): AddressResult => ({ addressStatus, addressReason, canonicalAddress: null, latitude: null, longitude: null, lga: null, verifiedAt: null });
export function evaluateGeocode(rawAddress: string, suburb: string, response: GeocodingResult, now = Date.now()): AddressResult {
  if (!hasStreetNumber(rawAddress)) return failure("pending", "A visible, complete street number and address are required.");
  if (response.status !== "OK" || response.results.length !== 1) return failure("mismatch", "No unique address match was returned; review the source address.");
  const result = response.results[0] as GeocodingResult["results"][number] & { partial_match?: boolean };
  const component = (type: string) => result.address_components.find(c => c.types.includes(type));
  const street = rawAddress.split(",")[0].trim().replace(/^unit\s+/i, "");
  const match = street.match(/^(?:\d+[a-z]?\s*\/\s*)?(\d+[a-z]?(?:-\d+[a-z]?)?)\s+(.+)$/i);
  if (!match || normalise(match[1]) !== normalise(component("street_number")?.long_name ?? "") || routeNormalise(match[2]) !== routeNormalise(component("route")?.long_name ?? "") || result.partial_match || !["ROOFTOP", "RANGE_INTERPOLATED"].includes(result.geometry.location_type)) return failure("mismatch", "The street number/route did not match a precise geocoded address.");
  if (normalise(suburb) !== normalise(component("locality")?.long_name ?? "")) return failure("mismatch", "The source suburb and geocoded locality differ.");
  const lga = component("administrative_area_level_2")?.long_name ?? "";
  if (component("country")?.short_name !== "AU" || component("administrative_area_level_1")?.short_name !== "NSW" || (lga && !isSydneyLga(lga))) return failure("outside-sydney", "Address is outside the configured Greater Sydney council coverage.");
  if (!lga || !component("postal_code")) return failure("mismatch", "Council or postcode could not be verified.");
  return { addressStatus: "verified", addressReason: "Visible source street number, street and suburb matched Google geocoding in an eligible Sydney council.", canonicalAddress: result.formatted_address.replace(/, Australia$/, ""), latitude: result.geometry.location.lat, longitude: result.geometry.location.lng, lga, verifiedAt: now };
}
export async function verifyAddress(rawAddress: string, suburb: string): Promise<AddressResult> {
  if (!hasStreetNumber(rawAddress)) return failure("pending", "No visible street number. No address = no lead.");
  try { return evaluateGeocode(rawAddress, suburb, await makeRequest<GeocodingResult>("/maps/api/geocode/json", { address: rawAddress.includes("NSW") ? `${rawAddress}, Australia` : `${rawAddress}, ${suburb} NSW, Australia`, components: "country:AU" })); }
  catch { return failure("unavailable", "Address verification service is unavailable. This record remains a candidate."); }
}
