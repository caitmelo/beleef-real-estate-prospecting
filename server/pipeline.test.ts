// Acceptance tests from docs/prospecting-workflow.md
import { beforeEach, describe, expect, it, vi } from "vitest";
import { _setDB, newDB, getDB } from "./store";
import { qualify, runPipeline } from "./pipeline";
import { isGreaterSydneyPostcode, parseAddress } from "./rules/address";
import { checkFreshness, scoreLead } from "./rules/scoring";
import { leadsToCsv } from "./notify";
import type { RawSignal } from "../shared/types";

vi.mock("./store", async (orig) => {
  const mod = await orig<typeof import("./store")>();
  return { ...mod, save: () => {} };
});

const NOW = new Date("2026-12-04T01:00:00Z"); // 12pm Sydney
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
const sig = (text: string, publishedAt: string | undefined = daysAgo(1), extra: Partial<RawSignal> = {}): RawSignal => ({
  id: Math.random().toString(36).slice(2),
  source: "Import: test",
  sourceRecordId: Math.random().toString(36).slice(2),
  text,
  publishedAt,
  firstSeenAt: NOW.toISOString(),
  ...extra,
});
const opts = { freshnessDays: 14, geocoder: false };

beforeEach(() => {
  const db = newDB();
  db.settings.sources.demo.enabled = false;
  _setDB(db);
});

describe("address rules", () => {
  it("parses a full address", () => {
    expect(parseAddress("Garage sale at 12 Smith Street, Hurstville NSW 2220 Sat 8am")).toMatchObject({
      streetLine: "12 Smith St",
      suburb: "Hurstville",
      postcode: "2220",
    });
  });
  it("parses unit addresses", () => {
    expect(parseAddress("Moving sale 3/45 Forest Road, Penshurst")?.streetLine).toBe("3/45 Forest Rd");
  });
  it("Greater Sydney postcode ranges", () => {
    expect(isGreaterSydneyPostcode("2220")).toBe(true);
    expect(isGreaterSydneyPostcode("2750")).toBe(true);
    expect(isGreaterSydneyPostcode("2250")).toBe(false); // Gosford
    expect(isGreaterSydneyPostcode("2500")).toBe(false); // Wollongong
  });
});

describe("qualification", () => {
  it("a suburb-only post can never become a lead", async () => {
    const out = await qualify(sig("Huge garage sale in Hurstville this weekend!"), NOW, opts);
    expect(out.kind).toBe("candidate");
    if (out.kind === "candidate") expect(out.candidate.reason).toBe("No street address");
  });

  it("a 15-day-old post is cold even when fetched today", async () => {
    const out = await qualify(sig("Garage sale 12 Smith St, Hurstville NSW 2220", daysAgo(15)), NOW, opts);
    expect(out.kind).toBe("cold");
  });

  it("missing or future publish dates cannot pass freshness", async () => {
    expect(checkFreshness(undefined, NOW, 14)).toMatchObject({ ok: false, reason: "missing" });
    expect(checkFreshness(daysAgo(-1), NOW, 14)).toMatchObject({ ok: false, reason: "future" });
    const out = await qualify(sig("Garage sale 12 Smith St, Hurstville NSW 2220", daysAgo(1), { publishedAt: undefined }), NOW, opts);
    expect(out.kind === "candidate" && out.candidate.reason).toBe("Missing publish date");
  });

  it("out-of-Sydney addresses are excluded", async () => {
    const out = await qualify(sig("Moving sale 5 Mann St, Gosford NSW 2250"), NOW, opts);
    expect(out.kind === "candidate" && out.candidate.reason).toBe("Outside Greater Sydney");
  });

  it("resolves postcode from a known suburb", async () => {
    const out = await qualify(sig("Deceased estate sale 9 Dora St, Hurstville. All welcome"), NOW, opts);
    expect(out.kind).toBe("lead");
    if (out.kind === "lead") expect(out.lead.canonicalAddress).toBe("9 Dora St, Hurstville NSW 2220");
  });

  it("repeated collection keeps the original publish time and one property record", async () => {
    _setDB(newDB());
    const db = getDB();
    db.settings.sources.demo.enabled = false;
    const first = sig("Garage sale 12 Smith St, Hurstville NSW 2220", daysAgo(3), { source: "Import: a", sourceRecordId: "x1" });
    db.inbox.push(first);
    await runPipeline("manual", NOW);
    db.inbox.push({ ...first, firstSeenAt: new Date().toISOString(), publishedAt: daysAgo(0) }); // same record re-fetched
    db.inbox.push(sig("Moving sale at 12 Smith Street Hurstville 2220", daysAgo(1), { source: "Import: b", sourceRecordId: "y1" }));
    const run = await runPipeline("manual", NOW);
    const leads = Object.values(db.leads);
    expect(leads).toHaveLength(1);
    expect(run.counts.alreadySeen).toBe(1);
    expect(leads[0].sources).toHaveLength(2);
    expect(leads[0].sources[0].publishedAt).toBe(daysAgo(3));
    expect(leads[0].matchedKeywords).toContain("Moving");
  });
});

describe("scoring", () => {
  it("listing API failure stays unverified and never claims off-market", () => {
    const r = scoreLead({ baseWeight: 20, signalType: "Garage sale", matchedKeywords: ["Garage sale"], ageDays: 1, sourceCount: 1, listingStatus: "unverified" });
    expect(r.reasons.join(" ")).not.toMatch(/No active sale listing/);
  });
  it("listed properties are watch-only", () => {
    const r = scoreLead({ baseWeight: 45, signalType: "Deceased estate", matchedKeywords: ["Deceased estate"], ageDays: 0, sourceCount: 2, listingStatus: "listed" });
    expect(r.priority).toBe("watch");
  });
  it("fresh deceased estate with no listing is hot", () => {
    const r = scoreLead({ baseWeight: 45, signalType: "Deceased estate", matchedKeywords: ["Deceased estate"], ageDays: 1, sourceCount: 1, listingStatus: "not_found" });
    expect(r.priority).toBe("hot");
  });
});

describe("export", () => {
  it("uses DD/MM/YYYY and matches row count", async () => {
    const db = getDB();
    db.inbox.push(sig("Garage sale 12 Smith St, Hurstville NSW 2220", "2026-12-02T23:30:00Z"));
    const run = await runPipeline("manual", NOW);
    const csv = leadsToCsv(run.leadIds.map((id) => db.leads[id]), run.newLeadIds);
    const lines = csv.split("\r\n");
    expect(lines).toHaveLength(1 + run.counts.listOnDay);
    expect(lines[1]).toContain("03/12/2026"); // Sydney date of 2 Dec 23:30 UTC
  });
});
