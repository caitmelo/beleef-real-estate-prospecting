// One prospecting pull for the search area:
//   collect (demo · web search · Apify Gumtree/Facebook · feeds · imports)
//   → skip already-seen → seller keywords → freshness → location in area
//   → street-level (merged per property) or suburb-level lead → listing check → score
import { nanoid } from "nanoid";
import type { Candidate, Lead, RawSignal, Run, Settings, SourceRunResult, SuburbRef } from "../shared/types";
import { getDB, save, signalKey } from "./store";
import { fetchDemo } from "./sources/demo";
import { fetchFeed } from "./sources/feed";
import { searchSuburb, serperConfigured } from "./sources/search";
import { apifyConfigured, mapItem, runActor, SELLER_PHRASES } from "./sources/apify";
import { dedupeKeyFor, isGreaterSydneyPostcode, lookupSuburbPostcode, parseAddress } from "./rules/address";
import { checkFreshness, detectKeywords, KEYWORD_RULES, PRIORITY_RANK, scoreLead } from "./rules/scoring";
import { checkListing, geocodePostcode, resetListingCache } from "./integrations";
import { sendDigest } from "./notify";
import { ensureSuburbs, expandArea } from "./suburbs";

let running = false;
export const isRunning = () => running;

export function localDate(d: Date, tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

function excerpt(text: string, max = 240): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}

// ─── Search area ──────────────────────────────────────────────────────────────

export interface Area {
  suburbs: SuburbRef[]; // expanded (selected + surrounding)
  any: boolean; // no suburbs chosen → fall back to all of Greater Sydney
}

export function buildArea(s: Settings): Area {
  const expanded = expandArea(s.area.suburbs, s.area.includeSurrounding, s.area.radiusKm).map((x) => x.suburb);
  return { suburbs: expanded, any: expanded.length === 0 };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

export function inArea(area: Area, suburb: string | undefined, postcode: string | undefined): boolean {
  if (area.any) return isGreaterSydneyPostcode(postcode) || Boolean(lookupSuburbPostcode(suburb));
  if (!suburb) return false;
  const n = norm(suburb);
  return area.suburbs.some((s) => norm(s.name) === n && (!postcode || s.postcode === postcode));
}

/** Longest area suburb name mentioned in the text (word-bounded). */
export function findAreaSuburb(area: Area, text: string): SuburbRef | undefined {
  const t = ` ${norm(text)} `;
  let best: SuburbRef | undefined;
  for (const s of area.suburbs) {
    if (t.includes(` ${norm(s.name)} `) && (!best || s.name.length > best.name.length)) best = s;
  }
  return best;
}

const OTHER_STATE = /\b(?:VIC|Victoria|QLD|Queensland|WA|Western Australia|SA|South Australia|TAS|Tasmania|NT|Northern Territory)\b/;

// ─── Qualification ────────────────────────────────────────────────────────────

type Outcome =
  | { kind: "irrelevant" }
  | { kind: "cold" }
  | { kind: "candidate"; candidate: Candidate }
  | { kind: "lead"; lead: Lead; isNew: boolean };

export interface QualifyOpts {
  freshnessDays: number;
  geocoder: boolean;
  area: Area;
}

export async function qualify(sig: RawSignal, now: Date, opts: QualifyOpts): Promise<Outcome> {
  const db = getDB();
  const fullText = `${sig.title && !sig.text.includes(sig.title) ? sig.title + " " : ""}${sig.text}`;
  const kw = detectKeywords(fullText);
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

  // Freshness: exact original date when we have it; search results without a date are
  // known to be inside the window (the search itself was date-limited).
  let publishedAt = sig.publishedAt;
  let dateApprox = false;
  const fresh = checkFreshness(publishedAt, now, opts.freshnessDays);
  if (!fresh.ok) {
    if (fresh.reason === "cold") return { kind: "cold" };
    if (fresh.reason === "missing" && sig.searchWindowDays && sig.searchWindowDays <= opts.freshnessDays) {
      publishedAt = sig.firstSeenAt;
      dateApprox = true;
    } else return cand(fresh.reason === "missing" ? "Missing publish date" : "Future publish date");
  }

  // Location
  const parsed = parseAddress(fullText);
  let suburb: string | undefined;
  let postcode: string | undefined;
  let method: Lead["addressMethod"] = "postcode in post";

  if (parsed?.suburb) {
    suburb = parsed.suburb;
    postcode = parsed.postcode;
    if (!postcode) {
      const inAreaMatch = opts.area.suburbs.find((s) => norm(s.name) === norm(suburb!));
      postcode = inAreaMatch?.postcode ?? lookupSuburbPostcode(suburb);
      method = "suburb lookup";
    }
    if (!postcode && opts.geocoder && parsed) {
      const g = await geocodePostcode(parsed.streetLine, suburb);
      if (g?.postcode) { postcode = g.postcode; method = "geocoder"; }
    }
  }
  // Address suburb missing or not recognised → look for an area suburb in the text / source location
  if (!suburb || !postcode || !inArea(opts.area, suburb, postcode)) {
    const fromLoc = sig.locationText ? findAreaSuburb(opts.area, sig.locationText) : undefined;
    const fromText = findAreaSuburb(opts.area, fullText);
    const hit = fromLoc ?? fromText;
    if (hit && !(parsed?.postcode && parsed.postcode !== hit.postcode && parsed.suburb && norm(parsed.suburb) !== norm(hit.name))) {
      suburb = hit.name;
      postcode = hit.postcode;
      method = fromLoc ? "source location" : parsed?.postcode ? "postcode in post" : "suburb lookup";
    } else if (opts.area.any && !suburb) {
      return cand("Location unclear", parsed?.raw);
    }
  }

  if (!suburb || !postcode) return cand("Location unclear", parsed?.raw);
  if (!inArea(opts.area, suburb, postcode)) return cand("Outside search area", parsed?.raw ?? `${suburb} ${postcode}`);
  if (OTHER_STATE.test(`${fullText} ${sig.locationText ?? ""}`) && !/\bNSW\b/i.test(fullText)) return cand("Outside search area", suburb);

  const src = { source: sig.source, sourceRecordId: sig.sourceRecordId, sourceUrl: sig.sourceUrl, publishedAt: publishedAt!, excerpt: excerpt(fullText) };
  const streetLevel = Boolean(parsed) && (!parsed!.suburb || norm(parsed!.suburb) === norm(suburb));

  if (streetLevel && parsed) {
    const dedupeKey = dedupeKeyFor(parsed.streetLine, postcode);
    const existing = Object.values(db.leads).find((l) => l.dedupeKey === dedupeKey);
    if (existing) {
      if (!existing.sources.some((s) => s.source === src.source && s.sourceRecordId === src.sourceRecordId)) existing.sources.push(src);
      for (const k of kw.matchedKeywords) if (!existing.matchedKeywords.includes(k)) existing.matchedKeywords.push(k);
      if (Date.parse(src.publishedAt) > Date.parse(existing.publishedAt)) {
        existing.publishedAt = src.publishedAt;
        existing.dateApprox = dateApprox;
        existing.evidenceExcerpt = src.excerpt;
      }
      if (existing.status === "Cold") existing.status = "Ready for review";
      return { kind: "lead", lead: existing, isNew: false };
    }
  }

  const lead: Lead = {
    id: nanoid(10),
    dedupeKey: streetLevel && parsed ? dedupeKeyFor(parsed.streetLine, postcode) : `post|${sig.source}|${sig.sourceRecordId}`,
    addressLevel: streetLevel ? "street" : "suburb",
    canonicalAddress: streetLevel && parsed ? `${parsed.streetLine}, ${suburb} NSW ${postcode}` : `${suburb} NSW ${postcode}`,
    streetLine: streetLevel ? parsed?.streetLine : undefined,
    suburb,
    postcode,
    state: "NSW",
    addressMethod: method,
    dateApprox,
    signalType: kw.signalType,
    matchedKeywords: [...kw.matchedKeywords],
    possibleRenter: kw.possibleRenter,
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
  const strongest = KEYWORD_RULES.find((r) => lead.matchedKeywords.includes(r.type)) ?? KEYWORD_RULES[KEYWORD_RULES.length - 1];
  lead.signalType = strongest.type;
  const { score, priority, reasons } = scoreLead({
    baseWeight: strongest.weight,
    signalType: lead.signalType,
    matchedKeywords: lead.matchedKeywords,
    ageDays: fresh.ageDays,
    sourceCount: new Set(lead.sources.map((s) => s.source)).size,
    listingStatus: lead.listingStatus,
    addressLevel: lead.addressLevel ?? "street",
    dateApprox: lead.dateApprox,
    possibleRenter: lead.possibleRenter,
  });
  lead.score = score;
  lead.priority = priority;
  lead.priorityReasons = reasons;
  if (lead.listingStatus === "listed" && lead.status === "Ready for review") lead.status = "Listed";
  return lead.status !== "Excluded" && lead.status !== "Cold";
}

// ─── Collection ───────────────────────────────────────────────────────────────

async function collect(s: Settings, area: Area, now: Date, run: Run): Promise<RawSignal[]> {
  const out: RawSignal[] = [];
  const record = (r: SourceRunResult) => run.sourceResults.push(r);
  const attempt = async (name: string, fn: () => Promise<RawSignal[]>) => {
    try {
      const items = await fn();
      out.push(...items);
      record({ source: name, ok: true, fetched: items.length });
    } catch (e) {
      const msg = (e as Error).message;
      record({ source: name, ok: false, fetched: 0, error: msg });
      run.errors.push(`${name}: ${msg}`);
    }
  };
  // Selected suburbs first, then surrounding ones by distance
  const searchList = area.suburbs.map((x) => x.name);
  const days = s.freshnessDays;

  if (s.sources.demo.enabled) await attempt("Demo", async () => fetchDemo(now, area.suburbs));

  if (s.sources.webSearch.enabled && serperConfigured() && searchList.length) {
    await attempt("Web search (Google via Serper)", async () => {
      const items: RawSignal[] = [];
      let used = 0;
      for (const sub of searchList) {
        if (used + 2 > s.sources.webSearch.maxQueriesPerRun) {
          run.errors.push(`Web search stopped at ${used} searches (limit per pull). ${searchList.length - searchList.indexOf(sub)} suburbs not searched — raise the limit in Settings.`);
          break;
        }
        const r = await searchSuburb(sub, days, now);
        used += r.queries;
        items.push(...r.signals);
      }
      return items;
    });
  }

  if (apifyConfigured() && searchList.length) {
    const queriesWithSuburb = searchList.slice(0, 15).flatMap((sub) => SELLER_PHRASES.map((p) => `${p} ${sub}`));
    const marketplaceUrls = SELLER_PHRASES.slice(0, 5).map((p) => ({ url: `https://www.facebook.com/marketplace/sydney/search?query=${encodeURIComponent(p)}&daysSinceListed=${days}` }));
    const vars = {
      queries: SELLER_PHRASES,
      queriesWithSuburb,
      marketplaceUrls,
      groupUrls: s.sources.facebookGroups.groupUrls.map((url) => ({ url })),
      days,
      max: 100,
    };
    const apifySources = [
      ["Gumtree (Apify)", s.sources.gumtree],
      ["Facebook groups (Apify)", s.sources.facebookGroups],
      ["Facebook Marketplace (Apify)", s.sources.facebookMarketplace],
    ] as const;
    for (const [name, cfg] of apifySources) {
      if (!cfg.enabled) continue;
      if (name.startsWith("Facebook groups") && !s.sources.facebookGroups.groupUrls.length) {
        record({ source: name, ok: false, fetched: 0, error: "No group URLs added" });
        continue;
      }
      await attempt(name, async () => (await runActor(cfg, vars)).map((it) => mapItem(it, name.replace(" (Apify)", ""), now)).filter((x): x is RawSignal => Boolean(x)));
    }
  }

  for (const feed of s.sources.feeds.filter((f) => f.enabled)) await attempt(`Feed: ${feed.name}`, () => fetchFeed(feed, now));

  const db = getDB();
  if (db.inbox.length) {
    record({ source: "Imports & webhook", ok: true, fetched: db.inbox.length });
    out.push(...db.inbox);
    db.inbox = [];
  }
  return out;
}

export async function runPipeline(trigger: Run["trigger"], now = new Date()): Promise<Run> {
  if (running) throw new Error("A pull is already in progress");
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
    areaLabel: "",
  };

  try {
    await ensureSuburbs();
    resetListingCache();
    const area = buildArea(s);
    run.areaLabel = area.any
      ? "Greater Sydney (no suburbs chosen)"
      : `${s.area.suburbs.map((x) => x.name).join(", ")}${area.suburbs.length > s.area.suburbs.length ? ` + ${area.suburbs.length - s.area.suburbs.length} nearby` : ""}`;

    const collected = await collect(s, area, now, run);
    run.counts.fetched = collected.length;

    const touched = new Set<string>();
    for (const sig of collected) {
      const key = signalKey(sig.source, sig.sourceRecordId);
      if (db.signals[key]) {
        run.counts.alreadySeen++;
        continue;
      }
      db.signals[key] = sig;
      run.counts.newSignals++;
      const out = await qualify(sig, now, { freshnessDays: s.freshnessDays, geocoder: s.geocoder.enabled, area });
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

    // Re-score every lead in the area; street-level ones get a listing check (≤ once per 20h)
    const live: Lead[] = [];
    for (const lead of Object.values(db.leads)) {
      if (!lead.addressLevel) lead.addressLevel = "street"; // records from older versions
      const freshNow = checkFreshness(lead.publishedAt, now, s.freshnessDays).ok;
      if (freshNow && lead.status !== "Excluded" && lead.addressLevel === "street" && lead.streetLine) {
        const last = lead.listingCheckedAt ? Date.parse(lead.listingCheckedAt) : 0;
        if (now.getTime() - last > 20 * 3_600_000) {
          const res = await checkListing(lead.streetLine, lead.suburb, lead.postcode);
          lead.listingStatus = res.status;
          lead.listingNote = res.note;
          lead.listingSourceUrl = res.url;
          lead.listingCheckedAt = now.toISOString();
        }
      }
      if (rescore(lead, now, s.freshnessDays) && inArea(area, lead.suburb, lead.postcode)) live.push(lead);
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

  if (s.email.enabled && s.email.to) {
    run.emailed = await sendDigest(run, db.leads, s);
    save();
  }
  return run;
}
