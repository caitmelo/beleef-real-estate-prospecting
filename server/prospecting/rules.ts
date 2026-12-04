import type { Prospect } from "../../drizzle/schema";

export const FRESH_DAYS = 7;
export const DAY_MS = 86_400_000;
export const SYDNEY_LGAS = ["Bayside", "Blacktown", "Blue Mountains", "Burwood", "Camden", "Campbelltown", "Canada Bay", "Canterbury-Bankstown", "Cumberland", "Fairfield", "Georges River", "Hawkesbury", "The Hills Shire", "Hornsby", "Hunter's Hill", "Inner West", "Ku-ring-gai", "Lane Cove", "Liverpool", "Mosman", "North Sydney", "Northern Beaches", "Parramatta", "Penrith", "Randwick", "Ryde", "Strathfield", "Sutherland Shire", "Sydney", "Waverley", "Willoughby", "Wollondilly", "Woollahra"];
export const normalise = (value: string) => value.toLowerCase().normalize("NFKC").replace(/[^a-z0-9]/g, "");
export const normaliseLga = (value: string) => normalise(value.replace(/\b(?:city|council|municipality|of)\b/gi, "").replace(/hunters/gi, "hunter"));
export const isSydneyLga = (lga: string) => SYDNEY_LGAS.some(name => normaliseLga(name) === normaliseLga(lga));
export const isFresh = (publishedAt: number | null, now = Date.now()) => publishedAt !== null && Number.isFinite(publishedAt) && publishedAt > 0 && publishedAt <= now && now - publishedAt <= FRESH_DAYS * DAY_MS;
export const hasStreetNumber = (address: string) => /^(?:(?:unit\s+)?\d+[a-z]?\s*[/,]\s*)?\d+[a-z]?(?:-\d+[a-z]?)?\s+\S+/i.test(address.trim());

const SIGNALS = [
  { type: "moving", patterns: [/\bmoving overseas\b/i, /\bmoving (?:out|house|sale|away|interstate)\b/i, /\bwe(?:['’]re| are) moving\b/i, /\brelocat(?:ing|ion)\b/i], label: "Moving / relocation" },
  { type: "downsizing", patterns: [/\bdownsiz(?:e|ing)\b/i], label: "Downsizing" },
  { type: "estate-sale", patterns: [/\bdeceased estate\b/i, /\bestate sale\b/i], label: "Estate sale" },
  { type: "clearance", patterns: [/\beverything (?:must|has to) go\b/i, /\ball must go\b/i, /\bmust clear\b/i], label: "Clearance" },
];
export function classifySignal(text: string) {
  const matched = SIGNALS.flatMap(s => s.patterns.flatMap(pattern => { const match = text.match(pattern); return match ? [{ type: s.type, label: s.label, keyword: match[0] }] : []; }));
  const matchedKeywords = Array.from(new Set(matched.map(m => m.keyword)));
  return { signalType: matched[0]?.type ?? "garage-sale", matchedKeywords, signalReason: matched.length ? `${Array.from(new Set(matched.map(m => m.label))).join(" + ")} language in the source. Agent review required; no sale intent is inferred.` : "Garage-sale activity only. No explicit moving, downsizing or estate-sale language found." };
}

export function gate(row: Pick<Prospect, "publishedAt" | "publicationBasis" | "addressStatus" | "canonicalAddress" | "lga" | "stage" | "listingStatus">, now = Date.now()) {
  if (row.publishedAt === null || row.publicationBasis === "unverified") return "date-pending" as const;
  if (!isFresh(row.publishedAt, now)) return row.publishedAt > now ? "date-pending" as const : "cold" as const;
  if (row.stage === "dismissed") return "dismissed" as const;
  if (row.addressStatus === "outside-sydney") return "excluded" as const;
  if (row.addressStatus !== "verified" || !row.canonicalAddress || !row.lga || !isSydneyLga(row.lga)) return "address-pending" as const;
  if (row.listingStatus === "listed") return "listed" as const;
  return "eligible" as const;
}
export type Lead = Prospect & { sourceIds: number[]; sources: Array<{ id: number; source: string; url: string; title: string; publishedAt: number | null; publicationEvidence: string }>; signalStrength: "strong" | "activity" };
export function makeWorkspace(records: Prospect[], now = Date.now()) {
  const grouped = new Map<string, Lead>();
  const candidates: Array<Prospect & { gate: ReturnType<typeof gate> }> = [];
  for (const record of records) {
    const result = gate(record, now);
    if (result !== "eligible") { candidates.push({ ...record, gate: result }); continue; }
    const key = normalise(record.canonicalAddress!);
    const existing = grouped.get(key);
    const source = { id: record.id, source: record.source, url: record.sourceUrl, title: record.title, publishedAt: record.publishedAt, publicationEvidence: record.publicationEvidence };
    if (existing) { existing.sourceIds.push(record.id); existing.sources.push(source); existing.matchedKeywords = Array.from(new Set([...existing.matchedKeywords, ...record.matchedKeywords])); if (record.matchedKeywords.length) existing.signalStrength = "strong"; }
    else grouped.set(key, { ...record, sourceIds: [record.id], sources: [source], signalStrength: record.matchedKeywords.length ? "strong" : "activity" });
  }
  const leads = Array.from(grouped.values()).sort((a, b) => Number(b.signalStrength === "strong") - Number(a.signalStrength === "strong") || (b.publishedAt ?? 0) - (a.publishedAt ?? 0));
  return { leads, candidates, counts: { leads: leads.length, strong: leads.filter(l => l.signalStrength === "strong").length, pending: candidates.filter(c => ["date-pending", "address-pending"].includes(c.gate)).length, cold: candidates.filter(c => c.gate === "cold").length, reviewing: leads.filter(l => l.stage === "reviewing").length, contacted: leads.filter(l => l.stage === "contacted").length }, evaluatedAt: now, freshnessDays: FRESH_DAYS };
}
export const formatDate = (timestamp: number | null) => timestamp === null ? "" : new Intl.DateTimeFormat("en-GB", { timeZone: "Australia/Sydney", day: "2-digit", month: "2-digit", year: "numeric" }).format(timestamp);
export function csvValue(value: unknown) { let text = String(value ?? ""); if (/^[\s]*[=+@-]/.test(text)) text = "'" + text; return '"' + text.replace(/"/g, '""') + '"'; }
export function exportCsv(leads: Lead[]) {
  const header = ["Address", "Suburb", "Signal", "Matched evidence", "Original publication date", "Event date", "Source URLs", "Stage", "Listing status", "Listing evidence URL", "Notes"];
  return "\uFEFF" + [header, ...leads.map(l => [l.canonicalAddress, l.suburb, l.signalType, l.matchedKeywords.join("; "), formatDate(l.publishedAt), formatDate(l.eventAt), l.sources.map(s => s.url).join("; "), l.stage, l.listingStatus, l.listingEvidenceUrl, l.notes])].map(row => row.map(csvValue).join(",")).join("\r\n") + "\r\n";
}
