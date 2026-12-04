import { describe, expect, it } from "vitest";
import { canFetchAddress, eventDate, fetchPublicHtml, parseDetail, parseIndex } from "./source";
import { evaluateGeocode } from "./address";
import type { GeocodingResult } from "../_core/map";
const card = `<div class="gs-container" data-gs-id="1" data-timestamp-added="1796271927" data-address-privacy="1"><div class="gs-title">Test sale</div><div class="gs-suburb">Sydney, NSW</div><div class="gs-description-short">Moving sale</div><div class="gs-dates"><b>6 December 2026</b></div><a href="/view/1/test-sale">Details</a></div>`;
const geocode = (): GeocodingResult => ({ status: "OK", results: [{ address_components: [
  { long_name: "12", short_name: "12", types: ["street_number"] }, { long_name: "Example Street", short_name: "Example St", types: ["route"] }, { long_name: "Sydney", short_name: "Sydney", types: ["locality"] }, { long_name: "City of Sydney", short_name: "City of Sydney", types: ["administrative_area_level_2"] }, { long_name: "New South Wales", short_name: "NSW", types: ["administrative_area_level_1"] }, { long_name: "Australia", short_name: "AU", types: ["country"] }, { long_name: "2000", short_name: "2000", types: ["postal_code"] }
], formatted_address: "12 Example Street, Sydney NSW 2000, Australia", geometry: { location: { lat: -33, lng: 151 }, location_type: "ROOFTOP", viewport: { northeast: { lat: -33, lng: 151 }, southwest: { lat: -34, lng: 150 } } }, place_id: "synthetic-test-only", types: ["street_address"] }] });
describe("public source parser", () => {
  it("takes the original Unix timestamp, not the sale date", () => { const [record] = parseIndex(card); expect(record.publishedAt).toBe(1796271927000); expect(record.eventAt).toBe(eventDate("6 December 2026")); expect(record.publishedAt).not.toBe(record.eventAt); expect(record.publicationBasis).toBe("source-timestamp"); });
  it("deduplicates repeated cards", () => expect(parseIndex(card + card)).toHaveLength(1));
  it("does not invent missing publication dates", () => expect(parseIndex(card.replace('data-timestamp-added="1796271927"', ''))[0].publicationBasis).toBe("unverified"));
  it("does not recover hidden numbers from map coordinates", () => { const parsed = parseDetail('<div class="gs-description-container">Moving sale</div><div class="gs-address-full">Example Street, Sydney NSW</div><div class="privacy-tag">Address Privacy Protection</div><script>latitude=-33;longitude=151;</script>', parseIndex(card)[0]); expect(parsed.protectedAddress).toBe(true); expect(canFetchAddress(parsed)).toBe(false); expect(parsed.rawAddress).not.toMatch(/^\d/); });
  it("ignores hidden privacy help when the full source address is public", () => { const parsed = parseDetail('<div class="gs-description-container">Moving sale</div><div class="gs-address-full-container"><div class="gs-address-full">12 Example Street, Sydney NSW</div><div class="privacy-tag" style="display:none">Address Privacy Protection</div><textsmall-light style="display:none">Full address will be available later</textsmall-light></div>', parseIndex(card)[0]); expect(parsed.protectedAddress).toBe(false); expect(canFetchAddress(parsed)).toBe(true); });
  it("fails closed when the detail layout is missing", () => expect(() => parseDetail("<h1>Blocked</h1>", parseIndex(card)[0])).toThrow("layout changed"));
  it.each(["http://localhost/private", "https://evil.example/view/1/", "https://www.garagesalefinder.net.au/admin", "https://user:password@www.garagesalefinder.net.au/view/1/"])("rejects unsafe source URL %s before fetch", async url => { await expect(fetchPublicHtml(url)).rejects.toThrow("Unsupported"); });
});
describe("source address confirmation", () => {
  it("confirms a precise visible address", () => expect(evaluateGeocode("12 Example St, Sydney NSW", "Sydney", geocode()).addressStatus).toBe("verified"));
  it("rejects a different street number", () => expect(evaluateGeocode("14 Example Street, Sydney NSW", "Sydney", geocode()).addressStatus).toBe("mismatch"));
  it("rejects the wrong suburb", () => expect(evaluateGeocode("12 Example Street, Sydney NSW", "Parramatta", geocode()).addressStatus).toBe("mismatch"));
  it("rejects approximate geometry", () => { const response = geocode(); response.results[0].geometry.location_type = "APPROXIMATE"; expect(evaluateGeocode("12 Example Street, Sydney", "Sydney", response).addressStatus).toBe("mismatch"); });
  it("rejects partial matches", () => { const response = geocode(); Object.assign(response.results[0], { partial_match: true }); expect(evaluateGeocode("12 Example Street, Sydney", "Sydney", response).addressStatus).toBe("mismatch"); });
  it("rejects non-Sydney councils", () => { const response = geocode(); response.results[0].address_components.find(c => c.types.includes("administrative_area_level_2"))!.long_name = "Newcastle City Council"; expect(evaluateGeocode("12 Example Street, Sydney", "Sydney", response).addressStatus).toBe("outside-sydney"); });
});
