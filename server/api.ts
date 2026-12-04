import express, { type Request, type Response, type NextFunction } from "express";
import { nanoid } from "nanoid";
import type { ImportItem, Lead, LeadStatus, RawSignal, Settings, Status } from "../shared/types";
import { getDB, save } from "./store";
import { isRunning, localDate, runPipeline } from "./pipeline";
import { catchUp, nextRunAt, schedule } from "./scheduler";
import { auDate, leadsToCsv, sendDigest, smtpConfigured } from "./notify";
import { domainConfigured } from "./integrations";
import { serperConfigured } from "./sources/search";
import { apifyConfigured, APIFY_PRESETS, fillTemplate } from "./sources/apify";
import { ensureSuburbs, expandArea, searchSuburbs, suburbsReady } from "./suburbs";
import { PRIORITY_RANK } from "./rules/scoring";

export const api = express.Router();
api.use(express.json({ limit: "2mb" }));

function status(): Status {
  const db = getDB();
  return {
    settings: db.settings,
    nextRunAt: nextRunAt(),
    lastRun: db.runs[0] ?? null,
    running: isRunning(),
    inboxCount: db.inbox.length,
    integrations: {
      email: smtpConfigured(),
      domain: domainConfigured(),
      ingestToken: Boolean(process.env.INGEST_TOKEN),
      serper: serperConfigured(),
      apify: apifyConfigured(),
    },
    suburbs: suburbsReady(),
    areaSuburbs: expandArea(db.settings.area.suburbs, db.settings.area.includeSurrounding, db.settings.area.radiusKm).map((x) => ({
      name: x.suburb.name,
      postcode: x.suburb.postcode,
      distanceKm: x.distanceKm,
      selected: x.selected,
    })),
  };
}

api.get("/status", async (_req, res) => {
  await ensureSuburbs();
  res.json(status());
});

api.get("/suburbs", async (req, res) => {
  await ensureSuburbs();
  res.json(searchSuburbs(String(req.query.q ?? "")));
});

/** Preview which suburbs an area covers before saving it. */
api.post("/area-preview", async (req, res) => {
  await ensureSuburbs();
  const { suburbs, includeSurrounding, radiusKm } = req.body as Settings["area"];
  res.json(expandArea(suburbs ?? [], Boolean(includeSurrounding), Number(radiusKm) || 3).map((x) => ({ name: x.suburb.name, postcode: x.suburb.postcode, distanceKm: x.distanceKm, selected: x.selected })));
});

/** The day's list: leads from a run (latest by default), in ranked order. */
function listFor(runId?: string) {
  const db = getDB();
  const run = runId ? db.runs.find((r) => r.id === runId) : db.runs[0];
  if (!run) return { run: null, leads: [] as Lead[], newToday: [] as string[] };
  const leads = run.leadIds.map((id) => db.leads[id]).filter(Boolean);
  // "New today" = first collected on the same local day as this run (not just since the previous pull)
  const tz = db.settings.schedule.timezone;
  const newToday = leads.filter((l) => localDate(new Date(l.firstSeenAt), tz) === run.localDate).map((l) => l.id);
  return { run, leads, newToday };
}

api.get("/list", (req, res) => res.json(listFor(req.query.run as string | undefined)));

api.get("/list.csv", (req, res) => {
  const { run, leads, newToday } = listFor(req.query.run as string | undefined);
  const date = run ? auDate(run.startedAt).split("/").reverse().join("-") : "none";
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="beleef-leads-${date}.csv"`);
  res.send("﻿" + leadsToCsv(leads, newToday));
});

api.get("/leads", (_req, res) => {
  const leads = Object.values(getDB().leads).sort(
    (a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || b.score - a.score,
  );
  res.json(leads);
});

const STATUSES: LeadStatus[] = ["Ready for review", "Qualified", "Contacted", "Listed", "Cold", "Excluded"];
api.patch("/leads/:id", (req, res) => {
  const lead = getDB().leads[req.params.id];
  if (!lead) return res.status(404).json({ error: "Not found" });
  const { status: st, notes } = req.body as { status?: LeadStatus; notes?: string };
  if (st && STATUSES.includes(st)) lead.status = st;
  if (typeof notes === "string") lead.notes = notes.slice(0, 4000);
  save();
  res.json(lead);
});

api.get("/candidates", (_req, res) => res.json(getDB().candidates.slice(0, 200)));
api.get("/runs", (_req, res) => res.json(getDB().runs));

api.post("/run", async (_req, res) => {
  if (isRunning()) return res.status(409).json({ error: "A run is already in progress" });
  try {
    res.json(await runPipeline("manual"));
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

api.post("/test-email", async (_req, res) => {
  const db = getDB();
  const run = db.runs[0];
  if (!run) return res.status(400).json({ error: "Run the pipeline once first" });
  if (!db.settings.email.to) return res.status(400).json({ error: "Add an email address first" });
  res.json(await sendDigest(run, db.leads, db.settings));
});

function validSettings(s: Settings): string | null {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s.schedule?.time ?? "")) return "Time must be HH:MM (24h)";
  try {
    new Intl.DateTimeFormat("en-AU", { timeZone: s.schedule.timezone });
  } catch {
    return "Unknown timezone";
  }
  if (!(s.freshnessDays >= 1 && s.freshnessDays <= 60)) return "Freshness window must be 1–60 days";
  for (const f of s.sources?.feeds ?? []) if (!/^https?:\/\//.test(f.url)) return `Feed "${f.name}" needs an http(s) URL`;
  for (const k of ["gumtree", "facebookGroups", "facebookMarketplace"] as const) {
    const tpl = s.sources?.[k]?.inputTemplate;
    if (tpl) {
      try {
        fillTemplate(tpl, { queries: [], queriesWithSuburb: [], groupUrls: [], marketplaceUrls: [], days: 14, max: 10 });
      } catch {
        return `The ${k} input template isn't valid JSON`;
      }
    }
  }
  return null;
}

api.put("/settings", (req, res) => {
  const db = getDB();
  const next = req.body as Settings;
  const err = validSettings(next);
  if (err) return res.status(400).json({ error: err });
  const apifyCfg = (c: Settings["sources"]["gumtree"] | undefined, preset: Settings["sources"]["gumtree"]) => ({
    enabled: Boolean(c?.enabled),
    actorId: (c?.actorId || preset.actorId).trim(),
    inputTemplate: c?.inputTemplate?.trim() || preset.inputTemplate,
  });
  db.settings = {
    area: {
      suburbs: (next.area?.suburbs ?? []).slice(0, 30).map((x) => ({ name: x.name, postcode: x.postcode, lat: Number(x.lat) || 0, lng: Number(x.lng) || 0, lga: x.lga })),
      includeSurrounding: Boolean(next.area?.includeSurrounding),
      radiusKm: Math.min(20, Math.max(1, Number(next.area?.radiusKm) || 3)),
    },
    schedule: { ...next.schedule },
    freshnessDays: Math.round(next.freshnessDays),
    sources: {
      demo: { enabled: Boolean(next.sources.demo.enabled) },
      webSearch: {
        enabled: Boolean(next.sources.webSearch?.enabled),
        maxQueriesPerRun: Math.min(500, Math.max(2, Math.round(Number(next.sources.webSearch?.maxQueriesPerRun) || 60))),
      },
      gumtree: apifyCfg(next.sources.gumtree, APIFY_PRESETS.gumtree),
      facebookGroups: {
        ...apifyCfg(next.sources.facebookGroups, APIFY_PRESETS.facebookGroups),
        groupUrls: (next.sources.facebookGroups?.groupUrls ?? []).map((u) => u.trim()).filter((u) => /^https:\/\/(www\.|m\.)?facebook\.com\/groups\//.test(u)),
      },
      facebookMarketplace: apifyCfg(next.sources.facebookMarketplace, APIFY_PRESETS.facebookMarketplace),
      feeds: next.sources.feeds.map((f) => ({ id: f.id || nanoid(8), name: f.name.trim() || "Feed", url: f.url.trim(), enabled: Boolean(f.enabled) })),
    },
    geocoder: { enabled: Boolean(next.geocoder.enabled) },
    email: { enabled: Boolean(next.email.enabled), to: next.email.to.trim(), minPriority: next.email.minPriority },
  };
  save();
  schedule();
  res.json(status());
});

/** Clears demo data (signals, leads, candidates) — handy once real sources are on. */
api.post("/clear-demo", (_req, res) => {
  const db = getDB();
  for (const [k, sig] of Object.entries(db.signals)) if (sig.demo) delete db.signals[k];
  for (const [k, l] of Object.entries(db.leads)) if (l.demo) delete db.leads[k];
  db.candidates = db.candidates.filter((c) => !c.demo);
  for (const r of db.runs) {
    r.leadIds = r.leadIds.filter((id) => db.leads[id]);
    r.newLeadIds = r.newLeadIds.filter((id) => db.leads[id]);
  }
  save();
  res.json({ ok: true });
});

function toSignals(items: ImportItem[], sourcePrefix: "Import" | "Webhook"): RawSignal[] {
  const now = new Date().toISOString();
  return items
    .filter((i) => typeof i?.text === "string" && i.text.trim())
    .slice(0, 500)
    .map((i) => {
      const t = i.publishedAt ? Date.parse(i.publishedAt) : NaN;
      const id = i.url?.trim() || nanoid(12);
      return {
        id: nanoid(10),
        source: `${sourcePrefix}: ${(i.source || "Manual").slice(0, 60)}`,
        sourceRecordId: id,
        sourceUrl: i.url && /^https?:\/\//.test(i.url) ? i.url : undefined,
        text: i.text.slice(0, 5000),
        publishedAt: Number.isNaN(t) ? undefined : new Date(t).toISOString(),
        eventDate: i.eventDate,
        firstSeenAt: now,
      };
    });
}

/** Manual import from the dashboard (paste posts you've found). */
api.post("/import", async (req, res) => {
  const { items, runNow } = req.body as { items: ImportItem[]; runNow?: boolean };
  const sigs = toSignals(items ?? [], "Import");
  getDB().inbox.push(...sigs);
  save();
  if (runNow && !isRunning()) {
    const run = await runPipeline("manual");
    return res.json({ queued: sigs.length, run });
  }
  res.json({ queued: sigs.length });
});

/** Webhook for automation tools (Zapier, Make, Apify…). Requires INGEST_TOKEN. */
function requireToken(req: Request, res: Response, next: NextFunction) {
  const token = process.env.INGEST_TOKEN;
  if (!token) return res.status(503).json({ error: "Webhook disabled: set INGEST_TOKEN on the server" });
  if (req.get("authorization") !== `Bearer ${token}`) return res.status(401).json({ error: "Bad token" });
  next();
}
api.post("/ingest", requireToken, (req, res) => {
  const body = req.body as ImportItem | ImportItem[] | { items: ImportItem[] };
  const items = Array.isArray(body) ? body : "items" in body ? body.items : [body];
  const sigs = toSignals(items, "Webhook");
  getDB().inbox.push(...sigs);
  save();
  res.json({ queued: sigs.length, note: "Processed in the next daily run" });
});

export function startScheduler(): void {
  schedule();
  void catchUp();
}
