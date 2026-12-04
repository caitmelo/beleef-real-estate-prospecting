// The daily prospecting run:
//   collect → skip already-seen → keyword match → freshness (14d) → address
//   → Greater Sydney → dedupe by property → listing check → score → day's list
import { nanoid } from "nanoid";
import type { Candidate, Lead, RawSignal, Run, SourceRunResult } from "../shared/types";
import { getDB, save, signalKey } from "./store";
import { fetchDemo } from "./sources/demo";
import { fetchFeed } from "./sources/feed";
import {
  dedupeKeyFor,
  findSuburbInText,
  isGreaterSydneyPostcode,
  lookupSuburbPostcode,
  parseAddress,
} from "./rules/address";
import { checkFreshness, detectKeywords, KEYWORD_RULES, PRIORITY_RANK, scoreLead } from "./rules/scoring";
import { checkListing, geocodePostcode, resetListingCache } from "./integrations";
import { sendDigest } from "./notify";

let running = false;
export const isRunning = () => running;

export function localDate(d: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

function excerpt(text: string, max = 220): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}

type Outcome =
  | { kind: "irrelevant" }
  | { kind: "cold" }
  | { kind: "candidate"; candidate: Candidate }
  | { kind: "lead"; lead: Lead; isNew: boolean };

/** Qualifies one new signal. Exported for tests. */
export async function qualify(sig: RawSignal, now: Date, opts: { freshnessDays: number; geocoder: boolean }): Promise<Outcome> {
  const db = getDB();
  const kw = detectKeywords(`${sig.title ?? ""} ${sig.text}`);
  const isImport = sig.source.startsWith("Import") || sig.source.startsWith("Webhook");
  const cand = (reason: Candidate["reason"], rawAddress?: string): Outcome => ({
    kind: "candidate",
    candidate: {
      id: nanoid(10),
      signalId: sig.id,
      source: sig.source,
      sourceUrl: sig.sourceUrl,
      excerpt: excerpt(sig.text),
      publishedAt: sig.publishedAt,
      reason,
      rawAddress,
      seenAt: now.toISOString(),
      demo: sig.demo,
    },
  });

  if (!kw) return isImport ? cand("No seller keyword") : { kind: "irrelevant" };

  const fresh = checkFreshness(sig.publishedAt, now, opts.freshnessDays);
  if (!fresh.ok) {
    if (fresh.reason === "cold") return { kind: "cold" };
    return cand(fresh.reason === "missing" ? "Missing publish date" : "Future publish date");
  }

  const parsed = parseAddress(sig.text);
  if (!parsed) return cand("No street address");

  let suburb = parsed.suburb;
  let postcode = parsed.postcode;
  let method: Lead["addressMethod"] = "postcode in post";
  if (!postcode) {
    const pc = lookupSuburbPostcode(suburb);
    const found = pc ? undefined : findSuburbInText(sig.text);
    if (pc) {
      postcode = pc;
      method = "suburb lookup";
    } else if (found) {
      suburb = found.suburb;
      postcode = found.postcode;
      method = "suburb lookup";
    } else if (suburb && opts.geocoder) {
      const g = await geocodePostcode(parsed.streetLine, suburb);
      if (g?.postcode) {
        postcode = g.postcode;
        method = "geocoder";
      }
    }
  } else if (!suburb) {
    suburb = findSuburbInText(sig.text)?.suburb;
  }
  if (!suburb || !postcode) return cand("No street address", parsed.raw);
  if (!isGreaterSydneyPostcode(postcode)) return cand("Outside Greater Sydney", parsed.raw);

  const dedupeKey = dedupeKeyFor(parsed.streetLine, postcode);
  const src = {
    source: sig.source,
    sourceRecordId: sig.sourceRecordId,
    sourceUrl: sig.sourceUrl,
    publishedAt: sig.publishedAt!,
    excerpt: excerpt(sig.text),
  };

  const existing = Object.values(db.leads).find((l) => l.dedupeKey === dedupeKey);
  if (existing) {
    if (!existing.sources.some((s) => s.source === src.source && s.sourceRecordId === src.sourceRecordId)) existing.sources.push(src);
    for (const k of kw.matchedKeywords) if (!existing.matchedKeywords.includes(k)) existing.matchedKeywords.push(k);
    if (Date.parse(src.publishedAt) > Date.parse(existing.publishedAt)) {
      existing.publishedAt = src.publishedAt;
      existing.evidenceExcerpt = src.excerpt;
    }
    if (existing.status === "Cold") existing.status = "Ready for review";
    return { kind: "lead", lead: existing, isNew: false };
  }

  const lead: Lead = {
    id: nanoid(10),
    dedupeKey,
    canonicalAddress: `${parsed.streetLine}, ${suburb} NSW ${postcode}`,
    streetLine: parsed.streetLine,
    suburb,
    postcode,
    state: "NSW",
    addressMethod: method,
    signalType: kw.signalType,
    matchedKeywords: [...kw.matchedKeywords],
    evidenceExcerpt: src.excerpt,
    sources: [src],
    publishedAt: src.publishedAt,
    firstSeenAt: now.toISOString(),
    eventDate: sig.eventDate,
    listingStatus: "unverified",
    score: 0,
    priority: "watch",
    priorityReasons: [],
    status: "Ready for review",
    notes: "",
    demo: sig.demo,
  };
  db.leads[lead.id] = lead;
  return { kind: "lead", lead, isNew: true };
}

function rescore(lead: Lead, now: Date, windowDays: number): boolean {
  const fresh = checkFreshness(lead.publishedAt, now, windowDays);
  if (!fresh.ok) {
    if (["Ready for review", "Listed"].includes(lead.status)) lead.status = "Cold";
    return false;
  }
  // Strongest signal across every source for this property
  const strongest = KEYWORD_RULES.find((r) => lead.matchedKeywords.includes(r.type)) ?? KEYWORD_RULES[KEYWORD_RULES.length - 1];
  const baseWeight = strongest.weight;
  lead.signalType = strongest.type;
  const { score, priority, reasons } = scoreLead({
    baseWeight,
    signalType: lead.signalType,
    matchedKeywords: lead.matchedKeywords,
    ageDays: fresh.ageDays,
    sourceCount: new Set(lead.sources.map((s) => s.source)).size,
    listingStatus: lead.listingStatus,
  });
  lead.score = score;
  lead.priority = priority;
  lead.priorityReasons = reasons;
  if (lead.listingStatus === "listed" && lead.status === "Ready for review") lead.status = "Listed";
  return lead.status !== "Excluded" && lead.status !== "Cold";
}

export async function runPipeline(trigger: Run["trigger"], now = new Date()): Promise<Run> {
  if (running) throw new Error("A run is already in progress");
  running = true;
  const db = getDB();
  const s = db.settings;
  const run: Run = {
    id: nanoid(10),
    trigger,
    startedAt: now.toISOString(),
    localDate: localDate(now, s.schedule.timezone),
    counts: { fetched: 0, newSignals: 0, alreadySeen: 0, newLeads: 0, updatedLeads: 0, candidates: 0, cold: 0, listOnDay: 0, hot: 0 },
    sourceResults: [],
    leadIds: [],
    newLeadIds: [],
    errors: [],
  };

  try {
    resetListingCache();
    // 1. Collect
    const collected: RawSignal[] = [];
    const record = (r: SourceRunResult) => run.sourceResults.push(r);
    if (s.sources.demo.enabled) {
      const items = fetchDemo(now);
      collected.push(...items);
      record({ source: "Demo feed", ok: true, fetched: items.length });
    }
    for (const feed of s.sources.feeds.filter((f) => f.enabled)) {
      try {
        const items = await fetchFeed(feed, now);
        collected.push(...items);
        record({ source: `Feed: ${feed.name}`, ok: true, fetched: items.length });
      } catch (e) {
        const msg = (e as Error).message;
        record({ source: `Feed: ${feed.name}`, ok: false, fetched: 0, error: msg });
        run.errors.push(`Feed "${feed.name}" failed: ${msg}`);
      }
    }
    if (db.inbox.length) {
      record({ source: "Imports & webhook", ok: true, fetched: db.inbox.length });
      collected.push(...db.inbox);
      db.inbox = [];
    }
    run.counts.fetched = collected.length;

    // 2. Qualify only signals we have not seen before (no re-processing, original publish time kept)
    const touched = new Set<string>();
    for (const sig of collected) {
      const key = signalKey(sig.source, sig.sourceRecordId);
      if (db.signals[key]) {
        run.counts.alreadySeen++;
        continue;
      }
      db.signals[key] = sig;
      run.counts.newSignals++;
      const out = await qualify(sig, now, { freshnessDays: s.freshnessDays, geocoder: s.geocoder.enabled });
      if (out.kind === "cold") run.counts.cold++;
      else if (out.kind === "candidate") {
        db.candidates.unshift(out.candidate);
        run.counts.candidates++;
      } else if (out.kind === "lead") {
        touched.add(out.lead.id);
        if (out.isNew) run.newLeadIds.push(out.lead.id);
      }
    }
    run.counts.newLeads = run.newLeadIds.length;
    run.counts.updatedLeads = [...touched].filter((id) => !run.newLeadIds.includes(id)).length;
    db.candidates = db.candidates.slice(0, 500);

    // 3. Re-score every lead; fresh ones get a listing check (at most once per 20h)
    const live: typeof db.leads[string][] = [];
    for (const lead of Object.values(db.leads)) {
      const freshNow = checkFreshness(lead.publishedAt, now, s.freshnessDays).ok;
      if (freshNow && lead.status !== "Excluded") {
        const last = lead.listingCheckedAt ? Date.parse(lead.listingCheckedAt) : 0;
        if (now.getTime() - last > 20 * 3_600_000) {
          const res = await checkListing(lead.streetLine, lead.suburb, lead.postcode);
          lead.listingStatus = res.status;
          lead.listingNote = res.note;
          lead.listingSourceUrl = res.url;
          lead.listingCheckedAt = now.toISOString();
        }
      }
      if (rescore(lead, now, s.freshnessDays)) live.push(lead);
    }

    live.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || b.score - a.score);
    run.leadIds = live.map((l) => l.id);
    run.counts.listOnDay = live.length;
    run.counts.hot = live.filter((l) => l.priority === "hot").length;
  } catch (e) {
    run.errors.push((e as Error).message);
  } finally {
    run.finishedAt = new Date().toISOString();
    db.runs.unshift(run);
    db.runs = db.runs.slice(0, 120);
    save();
    running = false;
  }

  // 4. Deliver (email digest, if configured)
  if (s.email.enabled && s.email.to) {
    run.emailed = await sendDigest(run, db.leads, s);
    save();
  }
  return run;
}
