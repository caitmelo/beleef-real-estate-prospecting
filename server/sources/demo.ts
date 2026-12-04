// DEMO source: generates realistic-looking sample posts so the whole pipeline can be
// tested without any keys. Street names are invented. Everything it produces is flagged
// `demo: true` and badged DEMO in the UI. Turn it off in Settings once live sources are on.
import type { RawSignal, SuburbRef } from "../../shared/types";

const DEFAULT_SUBURBS: [string, string][] = [
  ["Hurstville", "2220"], ["Mortdale", "2223"], ["Penshurst", "2222"], ["Oatley", "2223"],
  ["Kogarah", "2217"], ["Bexley", "2207"], ["Peakhurst", "2210"], ["Blakehurst", "2221"],
];
const STREETS = ["Wattlebird", "Ironbark", "Kurrajong", "Bottlebrush", "Lillypilly", "Banksia Grove", "Waratah Bloom", "Tallowwood", "Blueberry Ash", "Grevillea Park", "Saltbush", "Paperbark"];
const TYPES = ["St", "Ave", "Rd", "Pde", "Cres", "Pl"];
const SOURCES = ["Demo · Facebook group", "Demo · Gumtree", "Demo · Facebook Marketplace", "Demo · GarageSaleFinder"];

const WITH_ADDRESS: ((a: string) => string)[] = [
  (a) => `Deceased estate sale — ${a}. Furniture, tools and kitchenware from mum's house of 40 years. Sat & Sun 8am–2pm.`,
  (a) => `We're downsizing to an apartment after 30 years! Huge garage sale at ${a}. Everything must go.`,
  (a) => `Moving interstate — moving sale this Saturday at ${a}. Fridge, washing machine, kids bikes.`,
  (a) => `Garage sale ${a} this weekend from 7am. Books, toys, homewares.`,
  (a) => `House for sale by owner — ${a}. 3 bed brick home, no agents please.`,
  (a) => `Estate sale: entire home contents at ${a}. Antiques, linen, piano.`,
];
const SUBURB_ONLY: ((s: string) => string)[] = [
  (s) => `Can anyone recommend a good real estate agent in ${s}? We're thinking of selling early next year.`,
  (s) => `Getting the house ready to sell — any decent painters around ${s}?`,
  (s) => `Moving out of our rental in ${s} end of month, moving sale on everything. Bond back fingers crossed!`,
  (s) => `Mum is moving into aged care so we're clearing out her place in ${s}. Furniture free to a good home.`,
];

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

export function fetchDemo(now: Date, area: SuburbRef[] = []): RawSignal[] {
  const subs: [string, string][] = area.length ? area.map((s) => [s.name, s.postcode]) : DEFAULT_SUBURBS;
  const out: RawSignal[] = [];
  for (let d = 0; d < 20; d++) {
    const day = new Date(now.getTime() - d * 86_400_000);
    const dayKey = day.toISOString().slice(0, 10);
    const r = rng(Number(dayKey.replace(/-/g, "")) + subs.length * 7919);
    const n = 2 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const [suburb, pc] = subs[Math.floor(r() * subs.length)];
      const street = `${1 + Math.floor(r() * 140)} ${STREETS[Math.floor(r() * STREETS.length)]} ${TYPES[Math.floor(r() * TYPES.length)]}`;
      const v = r();
      const text =
        v < 0.3
          ? SUBURB_ONLY[Math.floor(r() * SUBURB_ONLY.length)](suburb)
          : WITH_ADDRESS[Math.floor(r() * WITH_ADDRESS.length)](v < 0.65 ? `${street}, ${suburb} NSW ${pc}` : `${street}, ${suburb}`);
      const published = new Date(day.getTime() - Math.floor(r() * 8) * 3_600_000);
      if (published > now) continue;
      const id = `demo-${dayKey}-${subs.length}-${i}`;
      out.push({
        id,
        source: SOURCES[Math.floor(r() * SOURCES.length)],
        sourceRecordId: id,
        text,
        publishedAt: published.toISOString(),
        firstSeenAt: now.toISOString(),
        suburbHint: suburb,
        demo: true,
      });
    }
  }
  return out;
}
