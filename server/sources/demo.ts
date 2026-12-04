// DEMO source: generates realistic-looking sample posts so the whole pipeline
// can be tested without any credentials. Street names are invented. Every lead
// produced from this source is flagged `demo: true` and badged DEMO in the UI.
// Turn it off in Settings once a real source is connected.
import type { RawSignal } from "../../shared/types";

const SUBURBS: [string, string][] = [
  ["Hurstville", "2220"], ["Mortdale", "2223"], ["Penshurst", "2222"], ["Oatley", "2223"],
  ["Kogarah", "2217"], ["Bexley", "2207"], ["Peakhurst", "2210"], ["Blakehurst", "2221"],
  ["Beverly Hills", "2209"], ["Kingsgrove", "2208"], ["Sans Souci", "2219"], ["Carlton", "2218"],
  ["Ramsgate", "2217"], ["Riverwood", "2210"], ["Lugarno", "2210"], ["Connells Point", "2221"],
];
const STREETS = ["Wattlebird", "Ironbark", "Kurrajong", "Bottlebrush", "Lillypilly", "Banksia Grove", "Waratah Bloom", "Tallowwood", "Blueberry Ash", "Grevillea Park", "Saltbush", "Paperbark"];
const TYPES = ["St", "Ave", "Rd", "Pde", "Cres", "Pl"];

const TEMPLATES: { text: (a: string) => string; title: string }[] = [
  { title: "Deceased estate sale", text: (a) => `Deceased estate sale — ${a}. Furniture, tools, garden equipment and kitchenware from mum's house of 40 years. Sat & Sun 8am–2pm.` },
  { title: "Downsizing sale", text: (a) => `We're downsizing to an apartment after 30 years! Huge garage sale at ${a}. Dining setting, beds, outdoor furniture. Everything must go.` },
  { title: "Moving interstate", text: (a) => `Moving interstate — moving sale this Saturday at ${a}. Fridge, washing machine, kids bikes, plants.` },
  { title: "Garage sale", text: (a) => `Garage sale ${a} this weekend from 7am. Books, toys, homewares, bits and pieces.` },
  { title: "Everything must go", text: (a) => `Everything must go!! Clearing out the house at ${a} before we relocate overseas. Saturday only.` },
  { title: "Estate sale", text: (a) => `Estate sale: entire home contents sale at ${a}. Antiques, linen, crockery, piano.` },
];

// Deterministic PRNG so a given day produces the same demo posts.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

export function fetchDemo(now: Date): RawSignal[] {
  const out: RawSignal[] = [];
  // Produce posts for the last 20 days; each day contributes 2–4 posts.
  for (let d = 0; d < 20; d++) {
    const day = new Date(now.getTime() - d * 86_400_000);
    const dayKey = day.toISOString().slice(0, 10);
    const r = rng(Number(dayKey.replace(/-/g, "")));
    const n = 2 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const [suburb, pc] = SUBURBS[Math.floor(r() * SUBURBS.length)];
      const street = `${1 + Math.floor(r() * 140)} ${STREETS[Math.floor(r() * STREETS.length)]} ${TYPES[Math.floor(r() * TYPES.length)]}`;
      const variant = r();
      let address: string;
      if (variant < 0.12) address = `${suburb} area (address on the day)`; // no street address → candidate
      else if (variant < 0.2) address = `${street}, Gosford NSW 2250`; // outside Sydney → candidate
      else if (variant < 0.55) address = `${street}, ${suburb} NSW ${pc}`;
      else address = `${street}, ${suburb}`; // suburb only → postcode via lookup
      const t = TEMPLATES[Math.floor(r() * TEMPLATES.length)];
      const published = new Date(day.getTime() - Math.floor(r() * 8) * 3_600_000);
      if (published > now) continue;
      const id = `demo-${dayKey}-${i}`;
      out.push({
        id,
        source: "Demo feed",
        sourceRecordId: id,
        sourceUrl: undefined,
        title: t.title,
        text: t.text(address),
        publishedAt: published.toISOString(),
        firstSeenAt: now.toISOString(),
        demo: true,
      });
    }
  }
  return out;
}
