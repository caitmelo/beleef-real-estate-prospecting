import {
  daNote,
  daScript,
  daWhy,
  formatIsoDate,
  formatSalePrice,
  recentMonthLabels,
  saleNote,
  saleScript,
  saleWhy,
  titleCaseAddress,
  type LiveCard,
  type LiveSearchResult,
  type SourceNote,
} from "../../shared/liveCards";

const PLANNING_URL = "https://api.apps1.nsw.gov.au/eplanning/data/v0/OnlineDA";
const SALES_URL =
  "https://maps.six.nsw.gov.au/arcgis/rest/services/public/Valuation/MapServer/1/query";
const GEOCODE_URL =
  "https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates";
const LGA_URL =
  "https://maps.six.nsw.gov.au/arcgis/rest/services/public/NSW_Administrative_Boundaries/MapServer/1/query";
const PLANNING_LINK = "https://www.planningportal.nsw.gov.au/opendata/dataset/online-da-data-api";
const SALES_LINK =
  "https://portal.spatial.nsw.gov.au/portal/apps/webappviewer/index.html?id=2536c8e4882140eb957e90090cb0ef97";

const cache = new Map<string, { at: number; result: LiveSearchResult }>();
const CACHE_MS = 6 * 60 * 60 * 1000;

interface Place {
  suburb: string;
  council: string | null;
}

interface SaleRow {
  house: string;
  street: string;
  suburb: string;
  postcode: string;
  price: number;
  saleDate: string;
}

export async function searchPublicLeads(
  rawSuburbs: string[],
  includeSurrounding: boolean,
  now = new Date(),
  fetchImpl: typeof fetch = fetch
): Promise<LiveSearchResult> {
  const suburbs = uniqueNames(rawSuburbs);
  const key = `${suburbs.join("|").toLowerCase()}|${includeSurrounding ? "1" : "0"}|${recentMonthLabels(now).join(",")}`;
  const hit = cache.get(key);
  if (hit && now.getTime() - hit.at < CACHE_MS) return hit.result;

  const months = recentMonthLabels(now, 3);
  const places = await Promise.all(suburbs.map(suburb => locateSuburb(suburb, fetchImpl)));
  const known = places.filter((place): place is Place => place !== null);
  const missing = suburbs.filter(
    suburb => !known.some(place => place.suburb.toLowerCase() === suburb.toLowerCase())
  );

  const salesBySuburb = new Map<string, SaleRow[]>();
  await Promise.all(
    known.map(async place => {
      const rows = await fetchSales(place.suburb, now, fetchImpl);
      salesBySuburb.set(place.suburb.toLowerCase(), rows);
    })
  );

  const councils = uniqueNames(
    known.map(place => place.council).filter((name): name is string => Boolean(name))
  );
  const applications = (
    await Promise.all(councils.map(council => fetchPlanning(council, months, fetchImpl)))
  ).flat();

  let surrounding: string[] = [];
  if (includeSurrounding) {
    const counts = new Map<string, number>();
    const selected = new Set(known.map(place => place.suburb.toLowerCase()));
    for (const application of applications) {
      for (const location of application.locations) {
        const name = titleCaseAddress(location.suburb);
        if (!name || selected.has(name.toLowerCase())) continue;
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    }
    surrounding = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name]) => name);
    await Promise.all(
      surrounding.map(async suburb => {
        if (salesBySuburb.has(suburb.toLowerCase())) return;
        salesBySuburb.set(suburb.toLowerCase(), await fetchSales(suburb, now, fetchImpl));
      })
    );
  }

  const targetSuburbs = uniqueNames([...known.map(place => place.suburb), ...surrounding]);

  const cards: LiveCard[] = [];
  const seen = new Set<string>();

  for (const application of applications) {
    for (const location of application.locations) {
      if (!targetSuburbs.some(suburb => suburb.toLowerCase() === location.suburb.toLowerCase())) continue;
      const dateLabel = formatIsoDate(application.lodged);
      const why = daWhy(dateLabel, application.kinds);
      const address = titleCaseAddress(location.address);
      const id = `da:${application.pan}:${address.toLowerCase()}`;
      if (seen.has(id)) continue;
      seen.add(id);
      cards.push({
        id,
        address,
        suburb: titleCaseAddress(location.suburb),
        why,
        dateLabel,
        sourceName: "NSW Planning Portal",
        sourceUrl: PLANNING_LINK,
        script: daScript(address, why),
        note: daNote(address, why),
      });
    }
  }

  for (const [keyName, rows] of salesBySuburb) {
    if (!targetSuburbs.some(suburb => suburb.toLowerCase() === keyName)) continue;
    for (const row of rows) {
      const price = formatSalePrice(row.price);
      if (!price) continue;
      const street = titleCaseAddress(row.street);
      const house = titleCaseAddress(row.house);
      const address = `${[house, street].filter(Boolean).join(" ")}, ${titleCaseAddress(row.suburb)} NSW ${row.postcode}`;
      const why = saleWhy(address, price, row.saleDate);
      const id = `sale:${address.toLowerCase()}:${row.saleDate}:${row.price}`;
      if (seen.has(id)) continue;
      seen.add(id);
      cards.push({
        id,
        address,
        suburb: titleCaseAddress(row.suburb),
        why,
        dateLabel: row.saleDate,
        sourceName: "NSW property sales",
        sourceUrl: SALES_LINK,
        script: saleScript(street, why),
        note: saleNote(street, why),
      });
    }
  }

  const shown = [
    ...cards.filter(card => card.id.startsWith("da:")).slice(0, 12),
    ...cards.filter(card => card.id.startsWith("sale:")).slice(0, 12),
  ];

  const sources: SourceNote[] = [];
  if (missing.length) {
    sources.push({
      name: "Suburb check",
      state: "error",
      detail: `${missing.join(", ")} was not found in NSW.`,
    });
  }
  if (surrounding.length) {
    sources.push({
      name: "Surrounding suburbs",
      state: "ok",
      detail: `Also showing ${surrounding.join(", ")} from the same council.`,
    });
  }
  const daCount = shown.filter(card => card.id.startsWith("da:")).length;
  const saleCount = shown.filter(card => card.id.startsWith("sale:")).length;
  sources.push(
    daCount
      ? {
          name: "NSW Planning Portal",
          state: "ok",
          detail: `${daCount} ${daCount === 1 ? "application" : "applications"} in this period.`,
        }
      : {
          name: "NSW Planning Portal",
          state: "empty",
          detail: "Nothing lodged for these suburbs in the last 3 months.",
        }
  );
  sources.push(
    saleCount
      ? {
          name: "NSW property sales",
          state: "ok",
          detail: `${saleCount} ${saleCount === 1 ? "sale" : "sales"} in this period.`,
        }
      : {
          name: "NSW property sales",
          state: "empty",
          detail: "No priced sale for these suburbs in the last 3 months.",
        }
  );

  const result: LiveSearchResult = {
    query: known.map(place => place.suburb),
    surrounding,
    cards: shown,
    sources,
  };
  cache.set(key, { at: now.getTime(), result });
  return result;
}

async function locateSuburb(suburb: string, fetchImpl: typeof fetch): Promise<Place | null> {
  const geoUrl = `${GEOCODE_URL}?${new URLSearchParams({
    f: "json",
    SingleLine: `${suburb}, NSW, Australia`,
    maxLocations: "1",
  })}`;
  const geo = await readJson(fetchImpl, geoUrl);
  const candidate = geo?.candidates?.[0] as
    | { address?: string; score?: number; location?: { x: number; y: number } }
    | undefined;
  if (!candidate?.location || (candidate.score ?? 0) < 80) return null;
  const address = candidate.address ?? "";
  if (!/new south wales|nsw/i.test(address)) return null;
  const point = JSON.stringify({
    x: candidate.location.x,
    y: candidate.location.y,
    spatialReference: { wkid: 4326 },
  });
  const lgaUrl = `${LGA_URL}?${new URLSearchParams({
    f: "json",
    geometry: point,
    geometryType: "esriGeometryPoint",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "councilname",
    returnGeometry: "false",
  })}`;
  const lga = await readJson(fetchImpl, lgaUrl);
  const council = lga?.features?.[0]?.attributes?.councilname as string | undefined;
  const matched = address.split(",")[0]?.trim() || suburb;
  return { suburb: matched, council: council?.trim() || null };
}

async function fetchSales(
  suburb: string,
  now: Date,
  fetchImpl: typeof fetch
): Promise<SaleRow[]> {
  const upper = suburb.toUpperCase().replace(/'/g, "''");
  const rows = await salesQuery(`suburb='${upper}'`, 150, fetchImpl);
  return dedupeSales(rows.filter(row => isRecentSale(row.saleDate, now)));
}

async function fetchSuburbsForPostcodes(
  postcodes: string[],
  _now: Date,
  already: string[],
  fetchImpl: typeof fetch
): Promise<string[]> {
  const found = new Set<string>();
  await Promise.all(
    postcodes.slice(0, 2).map(async postcode => {
      const rows = await salesQuery(`postcode=${Number(postcode)}`, 120, fetchImpl);
      for (const row of rows) found.add(titleCaseAddress(row.suburb));
    })
  );
  const skip = new Set(already.map(name => name.toLowerCase()));
  return [...found].filter(name => name && !skip.has(name.toLowerCase())).slice(0, 6);
}

function isRecentSale(label: string, now: Date): boolean {
  const parsed = Date.parse(label);
  if (Number.isNaN(parsed)) return false;
  const age = now.getTime() - parsed;
  return age >= -2 * 24 * 60 * 60 * 1000 && age <= 92 * 24 * 60 * 60 * 1000;
}

async function salesQuery(where: string, count: number, fetchImpl: typeof fetch): Promise<SaleRow[]> {
  const url = `${SALES_URL}?${new URLSearchParams({
    f: "json",
    where,
    outFields: "house_no,street,suburb,postcode,price,sale_date",
    returnGeometry: "false",
    orderByFields: "sale_date DESC",
    resultRecordCount: String(count),
  })}`;
  const data = await readJson(fetchImpl, url);
  const features = (data?.features ?? []) as { attributes?: Record<string, unknown> }[];
  const rows: SaleRow[] = [];
  for (const feature of features) {
    const item = feature.attributes ?? {};
    const street = String(item.street ?? "").trim();
    const suburb = String(item.suburb ?? "").trim();
    if (!street || !suburb) continue;
    rows.push({
      house: String(item.house_no ?? "").trim(),
      street,
      suburb,
      postcode: String(item.postcode ?? "").trim(),
      price: Number(item.price ?? 0),
      saleDate: String(item.sale_date ?? "").trim(),
    });
  }
  return rows;
}

function dedupeSales(rows: SaleRow[]): SaleRow[] {
  const seen = new Set<string>();
  const kept: SaleRow[] = [];
  for (const row of rows) {
    const key = `${row.house}|${row.street}|${row.suburb}|${row.saleDate}|${row.price}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(row);
  }
  return kept;
}

interface PlanningLocation {
  address: string;
  suburb: string;
}

interface PlanningApplication {
  pan: string;
  lodged: string;
  kinds: string[];
  locations: PlanningLocation[];
}

async function fetchPlanning(
  council: string,
  months: string[],
  fetchImpl: typeof fetch
): Promise<PlanningApplication[]> {
  const from = monthStart(months[months.length - 1] ?? months[0]);
  const to = new Date().toISOString().slice(0, 10);
  const filters = JSON.stringify({
    filters: {
      CouncilName: council,
      LodgementDateFrom: from,
      LodgementDateTo: to,
    },
  });
  const pages = await Promise.all([1, 2].map(page => planningPage(filters, page, fetchImpl)));
  return pages.flat();
}

async function planningPage(
  filters: string,
  page: number,
  fetchImpl: typeof fetch
): Promise<PlanningApplication[]> {
  const response = await fetchImpl(PLANNING_URL, {
    headers: {
      Accept: "application/json",
      PageSize: "100",
      PageNumber: String(page),
      filters,
    },
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) return [];
  const data = (await response.json()) as { Application?: Record<string, unknown>[] };
  const apps: PlanningApplication[] = [];
  for (const item of data.Application ?? []) {
    const locations = Array.isArray(item.Location) ? item.Location : [];
    const kinds = Array.isArray(item.DevelopmentType)
      ? item.DevelopmentType.map(entry => String((entry as { DevelopmentType?: string }).DevelopmentType ?? ""))
      : [];
    apps.push({
      pan: String(item.PlanningPortalApplicationNumber ?? ""),
      lodged: String(item.LodgementDate ?? ""),
      kinds,
      locations: locations
        .map(location => {
          const row = location as { FullAddress?: string; Suburb?: string };
          return {
            address: String(row.FullAddress ?? "").trim(),
            suburb: String(row.Suburb ?? "").trim(),
          };
        })
        .filter(location => location.address && location.suburb),
    });
  }
  return apps;
}

function monthStart(label: string): string {
  const [monthName, year] = label.split(" ");
  const month = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ].indexOf(monthName) + 1;
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

async function readJson(fetchImpl: typeof fetch, url: string): Promise<any> {
  try {
    const response = await fetchImpl(url, {
      headers: { Accept: "application/json", "User-Agent": "beleef-preview" },
      signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

function uniqueNames(values: string[]): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const value of values) {
    const name = value.trim();
    const key = name.toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}
