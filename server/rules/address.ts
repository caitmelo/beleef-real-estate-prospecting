// Address extraction and Greater Sydney eligibility.
//
// Rule: a lead needs a street number + street name + suburb + postcode.
// Anything less stays a candidate ("No street address"), never a lead.
import { SYDNEY_SUBURBS } from "./sydneySuburbs";

const STREET_TYPES = [
  "street", "st", "road", "rd", "avenue", "ave", "av", "parade", "pde", "crescent", "cres", "cr",
  "drive", "dr", "place", "pl", "court", "ct", "way", "lane", "ln", "close", "cl", "terrace", "tce",
  "highway", "hwy", "boulevard", "blvd", "boulevarde", "circuit", "cct", "grove", "gr", "esplanade", "esp",
  "square", "sq", "row", "walk", "rise", "glen", "mews", "promenade", "parkway", "pkwy", "circle", "cir",
];

const TYPE_RE = STREET_TYPES.join("|");

// e.g. "Unit 2, 15 Smith St", "2/15 Smith Street", "15A Smith Rd"
const ADDRESS_RE = new RegExp(
  String.raw`(?:(?:unit|apt|apartment|villa|townhouse)\s*\d+[a-z]?\s*[,/]?\s*)?` +
    String.raw`(\d+[a-z]?(?:\s*[/-]\s*\d+[a-z]?)?)\s+` + // number (may be 2/15 or 15-17)
    String.raw`((?:[A-Z][a-zA-Z'’]+\s+){0,3}?[A-Z][a-zA-Z'’]+)\s+` + // street name words (capitalised)
    String.raw`(${TYPE_RE})\b\.?` +
    String.raw`(?:\s*,?\s*([A-Z][a-zA-Z'’]+(?:\s+[A-Z][a-zA-Z'’]+){0,2}))?` + // suburb
    String.raw`(?:\s*,?\s*(?:NSW|N\.S\.W\.?|New South Wales))?` +
    String.raw`(?:\s*,?\s*(2\d{3}))?`,
  "i",
);

const POSTCODE_RE = /\b(?:NSW\s*)?(2\d{3})\b/;

export interface ParsedAddress {
  streetLine: string;
  suburb?: string;
  postcode?: string;
  raw: string;
}

const TYPE_CANON: Record<string, string> = {
  street: "St", st: "St", road: "Rd", rd: "Rd", avenue: "Ave", ave: "Ave", av: "Ave",
  parade: "Pde", pde: "Pde", crescent: "Cres", cres: "Cres", cr: "Cres", drive: "Dr", dr: "Dr",
  place: "Pl", pl: "Pl", court: "Ct", ct: "Ct", way: "Way", lane: "Lane", ln: "Lane", close: "Cl",
  cl: "Cl", terrace: "Tce", tce: "Tce", highway: "Hwy", hwy: "Hwy", boulevard: "Blvd", blvd: "Blvd",
  boulevarde: "Blvd", circuit: "Cct", cct: "Cct", grove: "Gr", gr: "Gr", esplanade: "Esp", esp: "Esp",
  square: "Sq", sq: "Sq", row: "Row", walk: "Walk", rise: "Rise", glen: "Glen", mews: "Mews",
  promenade: "Prom", parkway: "Pkwy", pkwy: "Pkwy", circle: "Cir", cir: "Cir",
};

function titleCase(s: string): string {
  return s
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

// Words that look like suburbs to the regex but are not.
const NOT_SUBURB = new Set(["from", "this", "on", "at", "saturday", "sunday", "sat", "sun", "today", "tomorrow", "this weekend", "everything", "all", "starting", "between", "nsw", "n.s.w", "new", "south", "wales"]);

export function parseAddress(text: string): ParsedAddress | null {
  const flat = text.replace(/\s+/g, " ");
  const m = flat.match(ADDRESS_RE);
  if (!m) return null;
  const [raw, number, name, type, suburbRaw, postcodeInline] = m;
  // Reject obvious false positives like "8 am Sat" or "2 Bedroom"
  if (/^(am|pm|bed|bedroom|bath|car|items?)$/i.test(name)) return null;
  const streetLine = `${number.replace(/\s+/g, "")} ${titleCase(name)} ${TYPE_CANON[type.toLowerCase()] ?? titleCase(type)}`;

  let suburb: string | undefined;
  if (suburbRaw) {
    // Trim trailing words that are clearly not part of the suburb name.
    const words = suburbRaw.split(/\s+/);
    while (words.length && NOT_SUBURB.has(words[words.length - 1].toLowerCase())) words.pop();
    if (words.length && !NOT_SUBURB.has(words[0].toLowerCase())) suburb = titleCase(words.join(" "));
  }
  let postcode: string | undefined = postcodeInline;
  if (!postcode) {
    const after = flat.slice((m.index ?? 0) + raw.length, (m.index ?? 0) + raw.length + 40);
    postcode = after.match(POSTCODE_RE)?.[1];
  }
  return { streetLine, suburb, postcode, raw: raw.trim() };
}

/** Greater Sydney postcode ranges (excludes Central Coast 2250+, Blue Mountains upper, Wollongong). */
export function isGreaterSydneyPostcode(pc: string | undefined): boolean {
  if (!pc) return false;
  const n = Number(pc);
  return (
    (n >= 2000 && n <= 2249) ||
    (n >= 2555 && n <= 2574) ||
    (n >= 2740 && n <= 2786)
  );
}

export function lookupSuburbPostcode(suburb: string | undefined): string | undefined {
  if (!suburb) return undefined;
  return SYDNEY_SUBURBS[suburb.toLowerCase()];
}

/** Tries to find a known Sydney suburb anywhere in the text (used when the address line has none). */
export function findSuburbInText(text: string): { suburb: string; postcode: string } | undefined {
  const lower = ` ${text.toLowerCase().replace(/[^a-z0-9' ]/g, " ")} `;
  let best: { suburb: string; postcode: string } | undefined;
  for (const [name, pc] of Object.entries(SYDNEY_SUBURBS)) {
    if (lower.includes(` ${name} `) && (!best || name.length > best.suburb.length)) {
      best = { suburb: titleCase(name), postcode: pc };
    }
  }
  return best;
}

export function dedupeKeyFor(streetLine: string, postcode: string): string {
  return `${streetLine.toLowerCase().replace(/[^a-z0-9/]/g, "")}|${postcode}`;
}
