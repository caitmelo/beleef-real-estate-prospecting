/**
 * Visible interface copy. Keep this free of hyphens and dashes.
 * Data that comes back from a source is not stored here.
 */

export const copy = {
  brand: "BELeEF",
  product: "Hot leads",
  neighbourhood: "Neighbourhood",
  sampleBanner:
    "Sample data. These records are fictional and are not a live source.",
  liveBanner: "Live collection. Review every lead before you act.",
  offlineBanner:
    "This preview runs the sample set in your browser. Start the local server for the daily schedule and saved runs.",
  runNow: "Run now",
  running: "Running",
  exportCsv: "Export CSV",
  scheduleDaily: "Daily at",
  sydneyTime: "Sydney time",
  customSchedule: "Custom schedule",
  todayKicker: "Today's list",
  leadOne: "lead",
  leadWord: "leads",
  shown: "shown",
  loading: "Loading today's list",
  loadError: "The list could not be loaded.",
  emptyTitle: "No collection has run yet",
  emptyBody: "Run a collection to fill today's list.",
  noMatches: "No leads match these filters.",
  filter: "Filter",
  allSuburbs: "All suburbs",
  suburb: "Suburb",
  minimumScore: "Minimum score",
  anyScore: "Any score",
  score40: "40 and above",
  score70: "70 and above",
  signal: "Signal",
  allSignals: "All signals",
  heat: "Heat",
  why: "Why it is hot",
  contact: "Contact",
  listingCheck: "Listing check",
  found: "Found",
  source: "Source",
  heldBack: "Held back",
  nothingHeld: "Nothing was held back.",
  run: "Run",
  startedBy: "Started by",
  mode: "Mode",
  modeSample: "Sample",
  modeLive: "Live",
  sources: "Sources",
  active: "Active",
  idle: "Idle",
  complianceTitle: "Before you act",
  privacy:
    "Privacy Act. Keep only what you need. This tool does not store phone numbers or email addresses.",
  spam: "Spam Act. Do not send commercial email or SMS without consent.",
  dnc: "Do Not Call Register. Check the register before you phone anyone. A signal is not permission to call.",
  review:
    "A person must review each lead. A signal is not proof that someone wants to sell.",
  listingDisclaimer:
    "A listing check that finds nothing is not proof the home is off the market.",
  planningCredit:
    "NSW planning data is used under Creative Commons Attribution. State Government of NSW and Department of Planning, Housing and Infrastructure.",
  hot: "Hot",
  warm: "Warm",
  reviewBand: "Review",
  footer: "BELeEF hot leads",
  place: "Sydney NSW",
  sampleTitle: "About the sample set",
  sampleIntro:
    "These notes describe the fictional records used to test the list. They are not real owners, listings, or sales.",
  back: "Back to today's list",
  countsHot: "hot",
  countsWarm: "warm",
  countsReview: "review",
} as const;

export const sampleNotes: { id: string; title: string; body: string }[] = [
  {
    id: "hurstville",
    title: "18 Sample Street, Hurstville",
    body: "Expired listing, long ownership, and a nearby sale. The owner name is Sample Owner and is not a real person.",
  },
  {
    id: "marrickville",
    title: "7 Sample Road, Marrickville",
    body: "Withdrawn listing, a reduced asking price, and long ownership.",
  },
  {
    id: "bondi",
    title: "3 Sample Avenue, Bondi",
    body: "A rental listing that was withdrawn. No public contact is attached.",
  },
  {
    id: "parramatta",
    title: "41 Sample Parade, Parramatta",
    body: "A development application and a nearby sale.",
  },
  {
    id: "newtown",
    title: "9 Sample Lane, Newtown",
    body: "An expired listing and a reduced asking price.",
  },
  {
    id: "chatswood",
    title: "22 Sample Crescent, Chatswood",
    body: "A withdrawn listing, planning activity, and a nearby sale.",
  },
  {
    id: "cronulla",
    title: "5 Sample Drive, Cronulla",
    body: "A reduced asking price and long ownership.",
  },
  {
    id: "randwick",
    title: "11 Sample Street, Randwick",
    body: "A reduced asking price on a listing that is still on the market. The score stays capped.",
  },
];

export function collectStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(item => collectStrings(item));
  if (value && typeof value === "object") {
    return Object.values(value).flatMap(item => collectStrings(item));
  }
  return [];
}
