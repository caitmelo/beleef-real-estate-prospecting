import { describe, expect, it } from "vitest";
import { loadConfig } from "./config";
import { createRunner } from "./runner";
import {
  domainSource,
  mapDomainListings,
  mapPlanningPayload,
  planningSource,
} from "./sources";
import { createMemoryStore } from "./store";
import type { AppConfig } from "./config";

const NOW = new Date("2026-12-04T01:00:00.000Z");

function config(overrides: Partial<AppConfig> = {}): AppConfig {
  const base = loadConfig({
    DATA_MODE: "live",
    PROSPECT_SCHEDULE_TIME: "12:00",
    PROSPECT_TIMEZONE: "Australia/Sydney",
  });
  return {
    ...base,
    ...overrides,
    publicConfig: overrides.publicConfig ?? base.publicConfig,
  };
}

describe("planning portal mapper", () => {
  it("reads a public application without inventing a contact", () => {
    const records = mapPlanningPayload(
      {
        Application: [
          {
            PlanningPortalApplicationNumber: "PAN-100",
            LodgementDate: "2026-12-02",
            Council: { CouncilName: "Georges River Council" },
            DevelopmentType: [{ DevelopmentType: "Alterations or additions" }],
            Location: [
              {
                FullAddress: "18 SAMPLE STREET HURSTVILLE 2220",
                Suburb: "HURSTVILLE",
                Postcode: "2220",
                State: "New South Wales",
                X: "151.10",
                Y: "-33.96",
              },
            ],
          },
          {
            PlanningPortalApplicationNumber: "PAN-200",
            LodgementDate: "2026-12-02",
            Location: [
              {
                FullAddress: "10 SAMPLE STREET RICHMOND 3121",
                Suburb: "RICHMOND",
                Postcode: "3121",
                State: "Victoria",
              },
            ],
          },
        ],
      },
      NOW,
      "Australia/Sydney"
    );
    expect(records).toHaveLength(2);
    expect(records[0]?.contactName).toBeNull();
    expect(records[0]?.signalType).toBe("planning_activity");
    expect(records[0]?.suburb).toBe("HURSTVILLE");
    expect(records[0]?.listingStatus).toBe("unverified");
  });

  it("keeps Greater Sydney applications and drops the rest", async () => {
    const body = {
      TotalPages: 1,
      Application: [
        {
          PlanningPortalApplicationNumber: "PAN-100",
          LodgementDate: "2026-12-02",
          Council: { CouncilName: "Georges River Council" },
          DevelopmentType: [{ DevelopmentType: "Alterations or additions" }],
          Location: [
            {
              FullAddress: "18 SAMPLE STREET HURSTVILLE 2220",
              Suburb: "HURSTVILLE",
              Postcode: "2220",
              State: "New South Wales",
              X: "151.10",
              Y: "-33.96",
            },
          ],
        },
        {
          PlanningPortalApplicationNumber: "PAN-200",
          LodgementDate: "2026-12-02",
          Location: [
            {
              FullAddress: "10 SAMPLE STREET RICHMOND 3121",
              Suburb: "RICHMOND",
              Postcode: "3121",
              State: "Victoria",
            },
          ],
        },
      ],
    };
    const fetchImpl = (async () =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as typeof fetch;
    const result = await planningSource.collect({
      now: NOW,
      config: config(),
      fetchImpl,
    });
    expect(result.health.status).toBe("ok");
    expect(result.records).toHaveLength(1);
    expect(result.records[0]?.postcode).toBe("2220");
    expect(result.records[0]?.contactName).toBeNull();
  });

  it("records a failure and creates nothing when the feed errors", async () => {
    const fetchImpl = (async () =>
      new Response("nope", { status: 503 })) as typeof fetch;
    const result = await planningSource.collect({
      now: NOW,
      config: config(),
      fetchImpl,
    });
    expect(result.records).toEqual([]);
    expect(result.health.status).toBe("error");
    expect(result.health.detail).toContain("503");
  });
});

describe("domain adapter", () => {
  it("keeps price reductions and uses sold listings only as context", () => {
    const sales = mapDomainListings(
      [
        {
          listing: {
            id: 1,
            listingSlug: "18-sample-street-hurstville-nsw-2220",
            dateUpdated: "2026-12-03",
            propertyDetails: {
              displayableAddress: "18 Sample Street, Hurstville NSW 2220",
              suburb: "Hurstville",
              postcode: "2220",
              state: "NSW",
            },
            priceDetails: { displayPrice: "Price reduced", priceReduced: true },
            advertiser: { name: "Sample Agency" },
          },
        },
        {
          listing: {
            id: 2,
            dateUpdated: "2026-12-03",
            propertyDetails: {
              displayableAddress: "20 Sample Street, Hurstville NSW 2220",
              suburb: "Hurstville",
              postcode: "2220",
              state: "NSW",
            },
            priceDetails: { displayPrice: "Contact agent" },
          },
        },
      ],
      "sale",
      NOW
    );
    expect(sales.records).toHaveLength(1);
    expect(sales.records[0]?.signalType).toBe("price_change");
    expect(sales.records[0]?.listingStatus).toBe("listed");
    expect(sales.records[0]?.contactName).toBe("Sample Agency");
    expect(sales.records[0]?.contactLabel).toBe("Listing agent");

    const sold = mapDomainListings(
      [
        {
          listing: {
            id: 9,
            dateSold: "2026-12-01",
            propertyDetails: {
              displayableAddress: "2 Other Street, Hurstville NSW 2220",
              suburb: "Hurstville",
              postcode: "2220",
              state: "NSW",
            },
          },
        },
      ],
      "sold",
      NOW
    );
    expect(sold.records).toHaveLength(0);
    expect(sold.contextSales).toHaveLength(1);
  });

  it("skips the call when keys are missing and creates nothing when login fails", async () => {
    const skipped = await domainSource.collect({
      now: NOW,
      config: config(),
      fetchImpl: fetch,
    });
    expect(skipped.records).toEqual([]);
    expect(skipped.health.status).toBe("skipped");

    const fetchImpl = (async () =>
      new Response("{}", { status: 401 })) as typeof fetch;
    const failed = await domainSource.collect({
      now: NOW,
      config: config({ domainClientId: "id", domainClientSecret: "secret" }),
      fetchImpl,
    });
    expect(failed.records).toEqual([]);
    expect(failed.health.status).toBe("error");
  });
});

describe("runner", () => {
  it("stores one demo run and does not duplicate leads on a second pass", async () => {
    const store = createMemoryStore();
    const appConfig = loadConfig({ DATA_MODE: "demo" });
    const run = createRunner({
      store,
      sources: (await import("./sources")).sourcesFor(appConfig),
      config: appConfig,
      now: () => NOW,
      createId: () => "run_fixed",
    });
    const first = await run("manual");
    const second = await run("manual");
    expect(first.leads.length).toBeGreaterThan(0);
    expect(second.leads).toHaveLength(first.leads.length);
    expect(second.leads[0]?.firstSeenAt).toBe(first.leads[0]?.firstSeenAt);
    expect(await store.list()).toHaveLength(2);
  });
});
