import type { Lead } from "./prospecting";

/** Greater Sydney names for the search box. No hyphenated names. */
export const SYDNEY_SUBURBS = [
  "Alexandria",
  "Allawah",
  "Annandale",
  "Artarmon",
  "Ashfield",
  "Auburn",
  "Balmain",
  "Bankstown",
  "Baulkham Hills",
  "Beaconsfield",
  "Beverly Hills",
  "Blacktown",
  "Bondi",
  "Bondi Beach",
  "Bondi Junction",
  "Bronte",
  "Burwood",
  "Camperdown",
  "Caringbah",
  "Carlton",
  "Castle Hill",
  "Chatswood",
  "Chippendale",
  "Clovelly",
  "Coogee",
  "Cronulla",
  "Crows Nest",
  "Darlinghurst",
  "Dulwich Hill",
  "Enmore",
  "Erskineville",
  "Five Dock",
  "Glebe",
  "Granville",
  "Harris Park",
  "Homebush",
  "Hornsby",
  "Hurstville",
  "Kensington",
  "Kingsford",
  "Kingsgrove",
  "Kogarah",
  "Lane Cove",
  "Leichhardt",
  "Lidcombe",
  "Liverpool",
  "Manly",
  "Maroubra",
  "Marrickville",
  "Mascot",
  "Miranda",
  "Mortdale",
  "Mosman",
  "Neutral Bay",
  "Newtown",
  "North Bondi",
  "North Sydney",
  "Paddington",
  "Parramatta",
  "Penshurst",
  "Petersham",
  "Pyrmont",
  "Randwick",
  "Redfern",
  "Rose Bay",
  "Roseville",
  "Rozelle",
  "Ryde",
  "St Leonards",
  "St Peters",
  "Stanmore",
  "Strathfield",
  "Surry Hills",
  "Sydney",
  "Tempe",
  "Tamarama",
  "Waterloo",
  "Waverley",
  "Willoughby",
  "Woolloomooloo",
  "Zetland",
];

const NEIGHBOURS: Record<string, string[]> = {
  hurstville: [
    "Penshurst",
    "Beverly Hills",
    "Allawah",
    "Carlton",
    "Mortdale",
    "Kingsgrove",
    "Kogarah",
  ],
  penshurst: ["Hurstville", "Mortdale", "Beverly Hills"],
  "beverly hills": ["Hurstville", "Kingsgrove", "Narwee"],
  allawah: ["Hurstville", "Carlton"],
  carlton: ["Hurstville", "Allawah", "Kogarah"],
  mortdale: ["Hurstville", "Penshurst"],
  kingsgrove: ["Hurstville", "Beverly Hills"],
  kogarah: ["Hurstville", "Carlton", "Allawah"],
  marrickville: [
    "Newtown",
    "Dulwich Hill",
    "Enmore",
    "Stanmore",
    "St Peters",
    "Tempe",
    "Petersham",
  ],
  newtown: ["Enmore", "Erskineville", "Camperdown", "Stanmore", "Marrickville"],
  enmore: ["Newtown", "Marrickville", "Stanmore"],
  bondi: [
    "Bondi Beach",
    "North Bondi",
    "Bondi Junction",
    "Bronte",
    "Tamarama",
    "Waverley",
  ],
  "bondi beach": ["Bondi", "North Bondi", "Tamarama"],
  "north bondi": ["Bondi", "Bondi Beach"],
  bronte: ["Bondi", "Tamarama", "Waverley", "Clovelly"],
  parramatta: ["Harris Park", "Granville", "Westmead"],
  "harris park": ["Parramatta", "Granville"],
  chatswood: ["Artarmon", "Willoughby", "Roseville", "Lane Cove"],
  artarmon: ["Chatswood", "St Leonards", "Willoughby"],
  willoughby: ["Chatswood", "Artarmon", "Roseville"],
  cronulla: ["Woolooware", "Caringbah", "Miranda"],
  caringbah: ["Cronulla", "Miranda"],
  miranda: ["Cronulla", "Caringbah"],
  randwick: ["Coogee", "Kensington", "Kingsford", "Maroubra", "Clovelly"],
  coogee: ["Randwick", "Clovelly", "Maroubra"],
  kensington: ["Randwick", "Kingsford"],
};

export function canonicalSuburb(input: string): string | null {
  const query = input.trim().toLowerCase();
  if (!query) return null;
  return SYDNEY_SUBURBS.find(suburb => suburb.toLowerCase() === query) ?? null;
}

/** Exact suburb, or the first suggestion, so Search works from typed text. */
export function suburbFromQuery(query: string): string | null {
  const exact = canonicalSuburb(query);
  if (exact) return exact;
  if (!query.trim()) return null;
  return suggestSuburbs(query)[0] ?? null;
}

export function suggestSuburbs(query: string, limit = 8): string[] {
  const text = query.trim().toLowerCase();
  if (!text) return [];
  const starts = SYDNEY_SUBURBS.filter(suburb =>
    suburb.toLowerCase().startsWith(text)
  );
  const contains = SYDNEY_SUBURBS.filter(
    suburb =>
      !suburb.toLowerCase().startsWith(text) &&
      suburb.toLowerCase().includes(text)
  );
  return [...starts, ...contains].slice(0, limit);
}

export function neighbouringSuburbs(suburb: string): string[] {
  return NEIGHBOURS[suburb.trim().toLowerCase()] ?? [];
}

export function expandSuburbs(
  selected: string[],
  includeSurrounding: boolean
): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  function add(name: string) {
    const canonical = canonicalSuburb(name) ?? name.trim();
    const key = canonical.toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    names.push(canonical);
  }
  for (const suburb of selected) add(suburb);
  if (includeSurrounding) {
    for (const suburb of [...names]) {
      for (const neighbour of neighbouringSuburbs(suburb)) add(neighbour);
    }
  }
  return names;
}

export function leadsForSuburbs(
  leads: Lead[],
  selected: string[],
  includeSurrounding: boolean
): Lead[] {
  const wanted = new Set(
    expandSuburbs(selected, includeSurrounding).map(suburb =>
      suburb.toLowerCase()
    )
  );
  return leads
    .filter(lead => wanted.has(lead.suburb.toLowerCase()))
    .sort(
      (a, b) => b.heatScore - a.heatScore || a.suburb.localeCompare(b.suburb)
    );
}
