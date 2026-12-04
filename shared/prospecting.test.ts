import { describe, expect, it } from "vitest";
import { buildDemoRun, createDemoRecords } from "./demoRecords";
import {
  buildPublicConfig,
  buildRun,
  civilDateToIso,
  dailyCron,
  filterLeads,
  formatClock,
  formatSydneyDate,
  freshnessOf,
  hasCompleteStreetAddress,
  sanitiseContactName,
  sydneyEligibility,
  toCsv,
  zonedDateTimeToUtc,
  type SourceRecord,
} from "./prospecting";

const NOW = new Date("2026-12-04T01:00:00.000Z");

const dash = /[\u002D\u2010\u2011\u2012\u2013\u2014\u2015]/;

function base(overrides: Partial<SourceRecord> = {}): SourceRecord {
  return {
    source: "test",
    sourceName: "Test source",
    sourceRecordId: "rec-1",
    sourceUrl: "https://example.com/record",
    publishedAt: new Date(
      NOW.getTime() - 2 * 24 * 60 * 60 * 1000
    ).toISOString(),
    signalType: "expired_listing",
    summary: "A test listing expired.",
    rawAddress: "18 Sample Street, Hurstville NSW 2220",
    suburb: "Hurstville",
    postcode: "2220",
    state: "NSW",
    latitude: null,
    longitude: null,
    listingStatus: "not_found",
    contactName: null,
    contactLabel: "No public contact",
    contactNote: "No phone number or email is stored.",
    dataMode: "demo",
    ...overrides,
  };
}

function runWith(records: SourceRecord[], health = []) {
  return buildRun({
    id: "run_test",
    now: NOW,
    trigger: "manual",
    dataMode: "demo",
    scheduleTime: "12:00",
    timezone: "Australia/Sydney",
    records,
    previousLeads: [],
    sourceHealth: health,
  });
}

describe("gates", () => {
  it("rejects a suburb only record", () => {
    expect(hasCompleteStreetAddress("Marrickville")).toBe(false);
    const run = runWith([
      base({
        rawAddress: "Marrickville",
        sourceRecordId: "suburb",
      }),
    ]);
    expect(run.leads).toHaveLength(0);
    expect(run.held[0]?.reason).toBe("incomplete_address");
  });

  it("marks a 15 day old signal cold", () => {
    const publishedAt = new Date(
      NOW.getTime() - 15 * 24 * 60 * 60 * 1000
    ).toISOString();
    expect(freshnessOf(publishedAt, NOW)).toBe("cold");
    const run = runWith([base({ publishedAt })]);
    expect(run.leads).toHaveLength(0);
    expect(run.held[0]?.reason).toBe("cold");
  });

  it("keeps a signal inside the 14 day window", () => {
    const publishedAt = new Date(
      NOW.getTime() - 14 * 24 * 60 * 60 * 1000
    ).toISOString();
    expect(freshnessOf(publishedAt, NOW)).toBe("fresh");
  });

  it("rejects a future publication time and a missing one", () => {
    expect(freshnessOf(null, NOW)).toBe("invalid");
    expect(freshnessOf("   ", NOW)).toBe("invalid");
    const future = new Date(NOW.getTime() + 24 * 60 * 60 * 1000).toISOString();
    expect(freshnessOf(future, NOW)).toBe("invalid");
    const run = runWith([
      base({ publishedAt: future, sourceRecordId: "future" }),
      base({
        publishedAt: null,
        sourceRecordId: "missing",
        rawAddress: "6 Sample Street, Hurstville NSW 2220",
      }),
    ]);
    expect(run.leads).toHaveLength(0);
    expect(run.held.map(item => item.reason)).toEqual([
      "future_or_missing_time",
      "future_or_missing_time",
    ]);
  });

  it("excludes an address outside Sydney and holds an ambiguous one", () => {
    expect(
      sydneyEligibility({
        suburb: "Richmond",
        postcode: "3121",
        state: "VIC",
        latitude: null,
        longitude: null,
      })
    ).toBe("outside");
    expect(
      sydneyEligibility({
        suburb: "",
        postcode: "",
        state: "NSW",
        latitude: null,
        longitude: null,
      })
    ).toBe("ambiguous");
    const run = runWith([
      base({
        rawAddress: "10 Sample Street, Richmond VIC 3121",
        suburb: "Richmond",
        postcode: "3121",
        state: "VIC",
        sourceRecordId: "mel",
      }),
      base({
        rawAddress: "15 Sample Street",
        suburb: "",
        postcode: "",
        state: "NSW",
        sourceRecordId: "amb",
      }),
    ]);
    expect(run.leads).toHaveLength(0);
    expect(run.held.map(item => item.reason)).toEqual([
      "outside_sydney",
      "ambiguous_location",
    ]);
  });

  it("does not treat a failed listing check as a confident result", () => {
    const run = runWith(
      [base({ listingStatus: "not_found" })],
      [
        {
          id: "domain",
          name: "Domain",
          role: "listing",
          status: "error",
          detail: "Domain request failed.",
        },
      ]
    );
    expect(run.leads).toHaveLength(1);
    expect(run.leads[0]?.listingStatus).toBe("unverified");
    expect(JSON.stringify(run).toLowerCase()).not.toContain("off market");
    expect(JSON.stringify(run)).not.toMatch(/off.market/i);
  });

  it("merges repeat collections into one property and keeps the original time", () => {
    const first = runWith([
      base({ sourceRecordId: "same", publishedAt: "2026-12-01T00:00:00.000Z" }),
      base({
        sourceRecordId: "nearby",
        signalType: "nearby_sale",
        summary: "A nearby sample sale.",
        publishedAt: "2026-12-02T00:00:00.000Z",
      }),
    ]);
    expect(first.leads).toHaveLength(1);
    const later = new Date("2026-12-05T01:00:00.000Z");
    const second = buildRun({
      id: "run_2",
      now: later,
      trigger: "schedule",
      dataMode: "demo",
      scheduleTime: "12:00",
      timezone: "Australia/Sydney",
      records: [
        base({
          sourceRecordId: "same",
          publishedAt: later.toISOString(),
          summary: "Fetched again.",
        }),
      ],
      previousLeads: first.leads,
      sourceHealth: [],
    });
    expect(second.leads).toHaveLength(1);
    expect(second.leads[0]?.firstSeenAt).toBe(first.leads[0]?.firstSeenAt);
    const kept = second.leads[0]?.signals.find(
      signal => signal.sourceRecordId === "same"
    );
    expect(kept?.publishedAt).toBe("2026-12-01T00:00:00.000Z");
  });

  it("drops a phone number instead of storing it", () => {
    expect(sanitiseContactName("0412345678")).toBeNull();
    expect(sanitiseContactName("owner@example.com")).toBeNull();
    const run = runWith([
      base({ contactName: "0412 000 000", contactLabel: "Sample owner" }),
    ]);
    expect(run.leads[0]?.contactName).toBeNull();
  });
});

describe("sample run", () => {
  const run = buildDemoRun(NOW, "startup", "run_demo");

  it("publishes scored fictional leads and holds the rejects", () => {
    expect(run.dataMode).toBe("demo");
    expect(run.leads.length).toBeGreaterThanOrEqual(7);
    const suburbs = run.leads.map(lead => lead.suburb);
    expect(suburbs).not.toContain("Richmond");
    expect(
      run.leads.some(lead => lead.canonicalAddress === "Marrickville")
    ).toBe(false);
    expect(run.held.map(item => item.reason)).toEqual(
      expect.arrayContaining([
        "incomplete_address",
        "cold",
        "future_or_missing_time",
        "outside_sydney",
        "ambiguous_location",
      ])
    );
    const hot = run.leads.filter(lead => lead.heatBand === "hot");
    expect(hot.length).toBeGreaterThanOrEqual(1);
    expect(
      run.leads.every(lead => lead.heatScore >= 0 && lead.heatScore <= 100)
    ).toBe(true);
    expect(run.leads.some(lead => lead.status === "Listed")).toBe(true);
  });

  it("keeps sample copy free of hyphens and dashes", () => {
    const strings = [
      ...run.leads.flatMap(lead => [
        lead.canonicalAddress,
        lead.contactLabel,
        lead.contactNote,
        lead.contactName ?? "",
        lead.status,
        ...lead.signals.flatMap(signal => [signal.summary, signal.label]),
      ]),
      ...run.held.flatMap(item => [
        item.detail,
        item.reasonLabel,
        item.rawAddress,
      ]),
      ...run.sources.map(source => source.detail),
      ...buildPublicConfig({
        dataMode: "demo",
        scheduleTime: "12:00",
        timezone: "Australia/Sydney",
        cron: "0 12 * * *",
        planningEnabled: true,
        domainConfigured: false,
        proptrackReady: false,
      }).sources.flatMap(source => [source.name, source.needs]),
    ];
    expect(strings.filter(value => dash.test(value))).toEqual([]);
  });

  it("exports dates as DD/MM/YYYY", () => {
    const csv = toCsv(run.leads);
    const row = csv.trim().split("\n")[1] ?? "";
    expect(row).toContain(formatSydneyDate(run.leads[0]!.firstSeenAt));
    expect(row).toMatch(/\d{2}\/\d{2}\/\d{4}/);
    expect(csv.split("\n")[0]).toContain("Date found");
    expect(csv.split("\n")[0]).not.toMatch(dash);
  });
});

describe("schedule", () => {
  it("uses noon Sydney by default", () => {
    expect(dailyCron("12:00")).toBe("0 12 * * *");
    expect(dailyCron("09:30")).toBe("30 9 * * *");
    expect(formatClock("12:00")).toBe("12:00 pm");
    expect(formatClock("09:05")).toBe("9:05 am");
  });

  it("places noon Sydney on the right UTC instant in summer and winter", () => {
    expect(
      zonedDateTimeToUtc(
        "2026-12-04",
        "12:00",
        "Australia/Sydney"
      ).toISOString()
    ).toBe("2026-12-04T01:00:00.000Z");
    expect(
      zonedDateTimeToUtc(
        "2026-06-15",
        "12:00",
        "Australia/Sydney"
      ).toISOString()
    ).toBe("2026-06-15T02:00:00.000Z");
  });

  it("treats a feed date of today as current, not future", () => {
    expect(civilDateToIso("2026-12-04", NOW)).toBe(NOW.toISOString());
    const yesterday = civilDateToIso("2026-12-03", NOW);
    expect(yesterday && Date.parse(yesterday)).toBeLessThan(NOW.getTime());
  });
});

describe("filters", () => {
  it("filters by suburb, score, and signal", () => {
    const run = buildDemoRun(NOW, "manual", "run_filter");
    const suburb = filterLeads(run.leads, { suburb: "Bondi" });
    expect(suburb.every(lead => lead.suburb === "Bondi")).toBe(true);
    expect(suburb.length).toBeGreaterThan(0);
    const hot = filterLeads(run.leads, { minScore: 70 });
    expect(hot.every(lead => lead.heatScore >= 70)).toBe(true);
    const signal = filterLeads(run.leads, { signal: "planning_activity" });
    expect(
      signal.every(lead =>
        lead.signals.some(item => item.type === "planning_activity")
      )
    ).toBe(true);
    expect(
      createDemoRecords(NOW).some(
        record => record.rawAddress === "Marrickville"
      )
    ).toBe(true);
  });
});
