/**
 * Visible interface copy. Keep this free of hyphens and dashes.
 */

export const copy = {
  brand: "BELeEF",
  suburbPlaceholder: "Type a suburb",
  search: "Search",
  searching: "Searching public records",
  surrounding: "Include surrounding suburbs",
  choose: "Type a suburb.",
  unreachable: "The public records could not be reached. Try again.",
  call: "Call script",
  letterbox: "Letterbox note",
  print: "Print",
  copy: "Copy",
  copied: "Copied",
  fictional: "Fictional sample",
  remove: "Remove",
  back: "Back to today's list",
  modeSample: "Sample",
  sampleTitle: "About the sample set",
  sampleIntro:
    "These notes describe the fictional records used to test the list. They are not real owners, listings, or sales.",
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
