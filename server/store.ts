// Minimal JSON-file store. Everything lives in DATA_DIR (default ./data),
// which is git-ignored so lead data never lands in the repository.
import fs from "node:fs";
import path from "node:path";
import type { Candidate, Lead, RawSignal, Run, Settings } from "../shared/types";
import { APIFY_PRESETS } from "./sources/apify";

export interface DB {
  version: 1;
  settings: Settings;
  signals: Record<string, RawSignal>; // keyed by source + sourceRecordId
  leads: Record<string, Lead>; // keyed by lead id
  candidates: Candidate[];
  runs: Run[]; // newest first
  inbox: RawSignal[]; // imported/webhook items waiting for the next run
}

export const DEFAULT_SETTINGS: Settings = {
  area: { suburbs: [], includeSurrounding: true, radiusKm: 3 },
  schedule: {
    enabled: true,
    time: "12:00",
    timezone: "Australia/Sydney",
    catchUpMissedRun: true,
  },
  freshnessDays: 14,
  sources: {
    demo: { enabled: true },
    webSearch: { enabled: true, maxQueriesPerRun: 60 },
    gumtree: { ...APIFY_PRESETS.gumtree },
    facebookGroups: { ...APIFY_PRESETS.facebookGroups, groupUrls: [] },
    facebookMarketplace: { ...APIFY_PRESETS.facebookMarketplace },
    feeds: [],
  },
  geocoder: { enabled: false },
  email: { enabled: false, to: "", minPriority: "warm" },
};

const DATA_DIR = path.resolve(process.env.DATA_DIR || "data");
const FILE = path.join(DATA_DIR, "store.json");

let db: DB | null = null;

function fresh(): DB {
  return {
    version: 1,
    settings: structuredClone(DEFAULT_SETTINGS),
    signals: {},
    leads: {},
    candidates: [],
    runs: [],
    inbox: [],
  };
}

export function getDB(): DB {
  if (db) return db;
  try {
    const parsed = JSON.parse(fs.readFileSync(FILE, "utf8")) as DB;
    const base = fresh();
    db = {
      ...base,
      ...parsed,
      settings: {
        ...base.settings,
        ...parsed.settings,
        schedule: { ...base.settings.schedule, ...parsed.settings?.schedule },
        area: { ...base.settings.area, ...parsed.settings?.area },
        sources: { ...base.settings.sources, ...parsed.settings?.sources },
        geocoder: { ...base.settings.geocoder, ...parsed.settings?.geocoder },
        email: { ...base.settings.email, ...parsed.settings?.email },
      },
    };
  } catch {
    db = fresh();
  }
  return db!;
}

export function save(): void {
  if (!db) return;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, FILE);
}

/** Test helper: replace the in-memory DB without touching disk. */
export function _setDB(next: DB | null): void {
  db = next;
}

export function newDB(): DB {
  return fresh();
}

export function signalKey(source: string, sourceRecordId: string): string {
  return `${source}::${sourceRecordId}`;
}
