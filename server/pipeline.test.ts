// Acceptance tests from docs/prospecting-workflow.md, plus suburb-area search.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { _setDB, newDB, getDB } from "./store";
import { buildArea, qualify, runPipeline, type Area } from "./pipeline";
import { isGreaterSydneyPostcode, parseAddress } from "./rules/address";
import { checkFreshness, detectKeywords, scoreLead } from "./rules/scoring";
import { leadsToCsv } from "./notify";
import { _setSuburbs, expandArea } from "./suburbs";
import { buildQueries, parseResultDate } from "./sources/search";
import { APIFY_PRESETS, fillTemplate, mapItem } from "./sources/apify";
import type { RawSignal, SuburbRef } from "../shared/types";

vi.mock("./store", async (orig) => {
  const mod = await orig<typeof import("./store")>();
  return { ...mod, save: () => {} };
});

const SUBURBS: SuburbRef[] = [
  { name: "Hurstville", postcode: "2220", lat: -33.9667, lng: 151.1018 },
  { name: "Penshurst", postcode: "2222", lat: -33.9647, lng: 151.0848 },
  { name: "Allawah", postcode: "2218", lat: -33.9733, lng: 151.1146 },
  { name: "Oatley", postcode: "2223", lat: -33.9803, lng: 151.0718 },
  { name: "Cronulla", postcode: "2230", lat: -34.0558, lng: 151.1526 },
  { name: "Gosford", postcode: "2250", lat: -33.4267, lng: 151.3417 },
];
const HURSTVILLE = SUBURBS[0];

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

let area: Area;
const opts = () => ({ freshnessDays: 14, geocoder: false, area });

beforeEach(() => {
  _setSuburbs(SUBURBS);
  const db = newDB();
  db.settings.sources.demo.enabled = false;
  db.settings.area = { suburbs: [HURSTVILLE], includeSurrounding: true, radiusKm: 2.5 };
  _setDB(db);
  area = buildArea(db.settings);
});

describe("search area", () => {
  it("surrounding suburbs come from the radius", () => {
    const names = expandArea([HURSTVILLE], true, 2.5).map((x) => x.suburb.name);
    expect(names).toEqual(expect.arrayContaining(["Hurstville", "Penshurst", "Allawah"]));
    expect(names).not.toContain("Cronulla");
    expect(expandArea([HURSTVILLE], false, 2.5)).toHaveLength(1);
  });

  it("keeps a street-level lead in a surrounding suburb", async () => {
    const out = await qualify(sig("Garage sale 4 Example St, Penshurst NSW 2222 Saturday"), NOW, opts());
    expect(out.kind === "lead" && out.lead.addressLevel).toBe("street");
  });

  it("keeps a suburb-only post as a suburb-level lead (nothing in the area is lost)", async () => {
    const out = await qualify(sig("Can anyone recommend a good real estate agent in Hurstville? Thinking of selling"), NOW, opts());
    expect(out.kind).toBe("lead");
    if (out.kind === "lead") {
      expect(out.lead.addressLevel).toBe("suburb");
      expect(out.lead.signalType).toBe("Agent recommendation");
    }
  });

  it("excludes posts outside the area", async () => {
    const out = await qualify(sig("Moving sale 5 Mann St, Gosford NSW 2250"), NOW, opts());
    expect(out.kind === "candidate" && out.candidate.reason).toBe("Outside search area");
  });

  it("uses the location a source returns (e.g. Gumtree)", async () => {
    const out = await qualify(sig("Moving sale — fridge and lounge must go", daysAgo(1), { locationText: "Allawah, NSW" }), NOW, opts());
    expect(out.kind === "lead" && out.lead.suburb).toBe("Allawah");
  });

  it("a post with no location stays a candidate", async () => {
    const out = await qualify(sig("Huge garage sale this weekend!"), NOW, opts());
    expect(out.kind === "candidate" && out.candidate.reason).toBe("Location unclear");
  });
});

describe("address rules", () => {
  it("parses a full address", () => {
    expect(parseAddress("Garage sale at 12 Smith Street, Hurstville NSW 2220 Sat 8am")).toMatchObject({ streetLine: "12 Smith St", suburb: "Hurstville", postcode: "2220" });
  });
  it("parses unit addresses", () => {
    expect(parseAddress("Moving sale 3/45 Forest Road, Penshurst")?.streetLine).toBe("3/45 Forest Rd");
  });
  it("Greater Sydney postcode ranges (used when no suburbs are chosen)", () => {
    expect(isGreaterSydneyPostcode("2220")).toBe(true);
    expect(isGreaterSydneyPostcode("2250")).toBe(false);
  });
});

describe("freshness", () => {
  it("a 15-day-old post is cold even when fetched today", async () => {
    const out = await qualify(sig("Garage sale 12 Smith St, Hurstville NSW 2220", daysAgo(15)), NOW, opts());
    expect(out.kind).toBe("cold");
  });
  it("missing or future publish dates cannot pass", async () => {
    expect(checkFreshness(undefined, NOW, 14)).toMatchObject({ ok: false, reason: "missing" });
    expect(checkFreshness(daysAgo(-1), NOW, 14)).toMatchObject({ ok: false, reason: "future" });
    const out = await qualify(sig("Garage sale 12 Smith St, Hurstville NSW 2220", daysAgo(1), { publishedAt: undefined }), NOW, opts());
    expect(out.kind === "candidate" && out.candidate.reason).toBe("Missing publish date");
  });
  it("a date-limited search result without a date is accepted as approximate", async () => {
    const out = await qualify(sig("Deceased estate sale 9 Dora St Hurstville", undefined, { publishedAt: undefined, searchWindowDays: 14 }), NOW, opts());
    expect(out.kind === "lead" && out.lead.dateApprox).toBe(true);
  });
});

describe("dedupe", () => {
  it("repeated collection keeps the original publish time and one property record", async () => {
    const db = getDB();
    const first = sig("Garage sale 12 Smith St, Hurstville NSW 2220", daysAgo(3), { source: "Import: a", sourceRecordId: "x1" });
    db.inbox.push(first);
    await runPipeline("manual", NOW);
    db.inbox.push({ ...first, publishedAt: daysAgo(0) });
    db.inbox.push(sig("Moving sale at 12 Smith Street Hurstville 2220", daysAgo(1), { source: "Import: b", sourceRecordId: "y1" }));
    const run = await runPipeline("manual", NOW);
    const leads = Object.values(db.leads);
    expect(leads).toHaveLength(1);
    expect(run.counts.alreadySeen).toBe(1);
    expect(leads[0].sources).toHaveLength(2);
    expect(leads[0].sources[0].publishedAt).toBe(daysAgo(3));
  });
});

describe("signals & scoring", () => {
  it("detects direct selling intent", () => {
    expect(detectKeywords("House for sale by owner, 3 bed, no agents please")?.signalType).toBe("Selling privately");
    expect(detectKeywords("We're thinking of selling next year")?.signalType).toBe("Preparing to sell");
  });
  it("ignores agency marketing", () => {
    expect(detectKeywords("Just listed! Open home Saturday — Ray White Hurstville")).toBeNull();
  });
  it("flags possible renters", () => {
    const k = detectKeywords("Moving out end of lease, moving sale on everything")!;
    expect(k.possibleRenter).toBe(true);
    const r = scoreLead({ baseWeight: k.baseWeight, signalType: k.signalType, matchedKeywords: k.matchedKeywords, ageDays: 1, sourceCount: 1, listingStatus: "unverified", possibleRenter: true });
    expect(r.priority).not.toBe("hot");
  });
  it("listing failure stays unverified; listed is watch-only; fresh private sale is hot", () => {
    expect(scoreLead({ baseWeight: 20, signalType: "Garage sale", matchedKeywords: ["Garage sale"], ageDays: 1, sourceCount: 1, listingStatus: "unverified" }).reasons.join(" ")).not.toMatch(/No active sale listing/);
    expect(scoreLead({ baseWeight: 45, signalType: "Deceased estate", matchedKeywords: ["Deceased estate"], ageDays: 0, sourceCount: 2, listingStatus: "listed" }).priority).toBe("watch");
    expect(scoreLead({ baseWeight: 55, signalType: "Selling privately", matchedKeywords: ["Selling privately"], ageDays: 1, sourceCount: 1, listingStatus: "unverified" }).priority).toBe("hot");
  });
});

describe("live source plumbing", () => {
  it("builds per-suburb Google queries across Gumtree and Facebook", () => {
    const qs = buildQueries("Hurstville");
    expect(qs).toHaveLength(2);
    expect(qs[0].q).toContain('"Hurstville"');
    expect(qs[0].q).toContain("site:gumtree.com.au");
    expect(qs[1].q).toContain("site:facebook.com");
  });
  it("parses search result dates", () => {
    expect(parseResultDate("3 days ago", NOW)).toBe(daysAgo(3));
    expect(parseResultDate("Nov 28, 2026", NOW)?.slice(0, 10)).toBe("2026-11-28");
    expect(parseResultDate(undefined, NOW)).toBeUndefined();
  });
  it("fills Apify input templates", () => {
    const input = fillTemplate(APIFY_PRESETS.facebookGroups.inputTemplate, { groupUrls: [{ url: "https://facebook.com/groups/x" }], max: 50, days: 14 }) as Record<string, unknown>;
    expect(input).toEqual({ startUrls: [{ url: "https://facebook.com/groups/x" }], resultsLimit: 50, viewOption: "CHRONOLOGICAL", onlyPostsNewerThan: "14 days" });
    const g = fillTemplate(APIFY_PRESETS.gumtree.inputTemplate, { queriesWithSuburb: ["garage sale Hurstville"], max: 100 }) as Record<string, unknown>;
    expect(g.keywords).toEqual(["garage sale Hurstville"]);
  });
  it("maps differently-shaped actor items", () => {
    const a = mapItem({ title: "Moving sale", description: "Everything must go", url: "https://www.gumtree.com.au/s-ad/1", date_posted: "2026-12-03T10:00:00+11:00", location: "Hurstville, NSW", id: "1" }, "Gumtree", NOW)!;
    expect(a).toMatchObject({ sourceRecordId: "1", locationText: "Hurstville, NSW", publishedAt: "2026-12-02T23:00:00.000Z" });
    const b = mapItem({ text: "Recommend an agent?", postUrl: "https://facebook.com/groups/x/posts/2", time: 1764795600 }, "Facebook groups", NOW)!;
    expect(b.sourceUrl).toBe("https://facebook.com/groups/x/posts/2");
    expect(b.publishedAt).toBeDefined();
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
    expect(lines[1]).toContain("03/12/2026");
  });
});
