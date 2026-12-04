import { describe, expect, it } from "vitest";
import type { Prospect } from "../../drizzle/schema";
import { classifySignal, DAY_MS, exportCsv, gate, hasStreetNumber, isFresh, isSydneyLga, makeWorkspace, csvValue, formatDate } from "./rules";
const now = Date.UTC(2026, 11, 4, 1);
export function fixture(overrides: Partial<Prospect> = {}): Prospect {
  return { id: 1, userId: 1, sourceKey: "test:1", source: "Test only", sourceUrl: "https://www.garagesalefinder.net.au/view/1/test/", title: "Synthetic test record", description: "Garage sale test evidence", suburb: "Sydney", rawAddress: "12 Example Street, Sydney NSW", canonicalAddress: "12 Example Street, Sydney NSW 2000", publishedAt: now - DAY_MS, publicationBasis: "source-timestamp", publicationEvidence: "Synthetic timestamp", eventAt: now + DAY_MS, addressStatus: "verified", addressReason: "Test only", verifiedAt: now, latitude: -33, longitude: 151, lga: "City of Sydney", signalType: "garage-sale", matchedKeywords: [], signalReason: "Test only", stage: "new", listingStatus: "unverified", listingEvidenceUrl: null, listingCheckedAt: null, notes: null, firstSeenAt: now, lastCheckedAt: now, ...overrides };
}
describe("seven-day freshness", () => {
  it("includes the exact boundary but not one millisecond older", () => { expect(isFresh(now - 7 * DAY_MS, now)).toBe(true); expect(isFresh(now - 7 * DAY_MS - 1, now)).toBe(false); });
  it.each([null, 0, NaN, Infinity, now + 1])("rejects invalid or future publication date %s", date => expect(isFresh(date, now)).toBe(false));
  it("does not use an upcoming event date to freshen an old post", () => expect(gate(fixture({ publishedAt: now - 8 * DAY_MS, eventAt: now + DAY_MS }), now)).toBe("cold"));
});
describe("lead quality gate", () => {
  it.each(["protected", "pending", "mismatch", "unavailable"])("keeps %s addresses out", addressStatus => expect(gate(fixture({ addressStatus }), now)).toBe("address-pending"));
  it("requires a canonical street address and eligible council", () => { expect(gate(fixture({ canonicalAddress: null }), now)).toBe("address-pending"); expect(gate(fixture({ lga: "Newcastle City Council" }), now)).toBe("address-pending"); });
  it("requires date evidence", () => expect(gate(fixture({ publicationBasis: "unverified" }), now)).toBe("date-pending"));
  it("excludes known active listings and dismissed properties", () => { expect(gate(fixture({ listingStatus: "listed" }), now)).toBe("listed"); expect(gate(fixture({ stage: "dismissed" }), now)).toBe("dismissed"); });
  it("recognises council aliases and rejects non-Sydney councils", () => { expect(isSydneyLga("Georges River Council")).toBe(true); expect(isSydneyLga("City of Sydney")).toBe(true); expect(isSydneyLga("Newcastle City Council")).toBe(false); });
  it("requires visible street numbers", () => { expect(hasStreetNumber("Example Street, Sydney")).toBe(false); expect(hasStreetNumber("12B Example Street, Sydney")).toBe(true); });
});
describe("one property one lead", () => {
  it("merges multiple sources and keeps counts equal to actual rows", () => {
    const result = makeWorkspace([fixture(), fixture({ id: 2, sourceKey: "test:2", canonicalAddress: "12 Example Street Sydney NSW 2000", matchedKeywords: ["moving overseas"] }), fixture({ id: 3, addressStatus: "protected" })], now);
    expect(result.leads).toHaveLength(1); expect(result.counts.leads).toBe(result.leads.length); expect(result.counts.strong).toBe(1); expect(result.counts.pending).toBe(1); expect(result.leads[0].sourceIds).toEqual([1, 2]); expect(result.leads[0].sources).toHaveLength(2);
  });
  it("does not invent selling intent from a general garage sale", () => { expect(classifySignal("Garage sale this weekend").matchedKeywords).toEqual([]); expect(classifySignal("We are moving overseas; everything must go").matchedKeywords).toContain("moving overseas"); });
});
describe("clean export", () => {
  it.each(["=HYPERLINK(x)", "+cmd", "@SUM(1)", "-2+3", "  =formula"])("protects formula input %s", value => expect(csvValue(value)).toMatch(/^"'/));
  it("escapes quotes and formats dates DD/MM/YYYY in Sydney", () => { expect(csvValue('a,"b"')).toBe('"a,""b"""'); expect(formatDate(now)).toBe("04/12/2026"); });
  it("exports only gated leads with a BOM and matching row count", () => { const result = makeWorkspace([fixture(), fixture({ id: 2, addressStatus: "protected" })], now); const csv = exportCsv(result.leads); expect(csv.startsWith("\uFEFF")).toBe(true); expect(csv.trim().split("\r\n")).toHaveLength(2); });
});
