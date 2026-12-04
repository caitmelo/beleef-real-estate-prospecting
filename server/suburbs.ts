// NSW suburb directory: names, postcodes and centre points, used for the suburb
// picker and the "include surrounding suburbs" radius.
//
// Data: community-maintained Australian postcode list by Matthew Proctor
// (github.com/matthewproctor/australianpostcodes). It has no explicit licence,
// so it is NOT committed to this repo — it's downloaded on first run into DATA_DIR.
import fs from "node:fs";
import path from "node:path";
import type { SuburbRef } from "../shared/types";
import { SYDNEY_SUBURBS } from "./rules/sydneySuburbs";

const SOURCE_URL = "https://raw.githubusercontent.com/matthewproctor/australianpostcodes/master/australian_postcodes.csv";
const FILE = () => path.join(path.resolve(process.env.DATA_DIR || "data"), "nsw-suburbs-v3.json");

let directory: SuburbRef[] | null = null;
let loading: Promise<void> | null = null;
let lastError: string | null = null;

// Australia Post delivery points that aren't real suburbs
const NOT_A_SUBURB = /\b(?:dc|bc|msc|mc|lpo|po|westfield|delivery cent(?:re|er)|mail cent(?:re|er)|business cent(?:re|er)|post office|private bag|parcel|university|hospital|shopping|plaza|centrepoint|stockland|airport)\b/i;

function titleCase(s: string) {
  return s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bMc([a-z])/g, (_m, c) => `Mc${c.toUpperCase()}`);
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

export function buildFromCsv(csv: string): SuburbRef[] {
  const lines = csv.split(/\r?\n/);
  const head = parseCsvLine(lines[0]);
  const idx = (k: string) => head.indexOf(k);
  const [iPc, iLoc, iState, iLat, iLng, iType, iLga, iLatP, iLngP] = ["postcode", "locality", "state", "lat", "long", "type", "lgaregion", "Lat_precise", "Long_precise"].map(idx);
  const seen = new Map<string, SuburbRef>();
  for (const line of lines.slice(1)) {
    if (!line) continue;
    const r = parseCsvLine(line);
    if (r[iState] !== "NSW" || r[iType] !== "Delivery Area") continue;
    // Prefer the locality's own centre; fall back to the postcode centre
    const lat = Number(r[iLatP] || r[iLat]);
    const lng = Number(r[iLngP] || r[iLng]);
    if (!lat || !lng) continue;
    const name = titleCase(r[iLoc]);
    if (NOT_A_SUBURB.test(name)) continue;
    const key = `${name}|${r[iPc]}`;
    if (!seen.has(key)) seen.set(key, { name, postcode: r[iPc], lat, lng, lga: r[iLga] || undefined });
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Fallback when the download isn't available: Sydney suburbs without coordinates. */
function fallback(): SuburbRef[] {
  return Object.entries(SYDNEY_SUBURBS).map(([n, pc]) => ({ name: titleCase(n), postcode: pc, lat: 0, lng: 0 }));
}

export function ensureSuburbs(): Promise<void> {
  if (directory) return Promise.resolve();
  if (loading) return loading;
  loading = (async () => {
    try {
      directory = JSON.parse(fs.readFileSync(FILE(), "utf8"));
      return;
    } catch {
      /* not cached yet */
    }
    try {
      const res = await fetch(SOURCE_URL, { signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const list = buildFromCsv(await res.text());
      if (list.length < 1000) throw new Error("suburb list looked incomplete");
      fs.mkdirSync(path.dirname(FILE()), { recursive: true });
      fs.writeFileSync(FILE(), JSON.stringify(list));
      directory = list;
      console.log(`[suburbs] downloaded ${list.length} NSW suburbs`);
    } catch (e) {
      lastError = (e as Error).message;
      console.warn(`[suburbs] couldn't download NSW suburb list (${lastError}); using built-in Sydney list without the surrounding-suburbs radius`);
      directory = fallback();
    } finally {
      loading = null;
    }
  })();
  return loading;
}

export function suburbsReady() {
  return { ready: Boolean(directory), count: directory?.length ?? 0, hasCoordinates: Boolean(directory?.some((s) => s.lat)), error: lastError };
}

/** Test helper */
export function _setSuburbs(list: SuburbRef[] | null) {
  directory = list;
}

export function allSuburbs(): SuburbRef[] {
  return directory ?? fallback();
}

export function searchSuburbs(q: string, limit = 12): SuburbRef[] {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  const list = allSuburbs();
  const isPc = /^\d{3,4}$/.test(s);
  const starts = list.filter((x) => (isPc ? x.postcode.startsWith(s) : x.name.toLowerCase().startsWith(s)));
  const contains = isPc ? [] : list.filter((x) => !x.name.toLowerCase().startsWith(s) && x.name.toLowerCase().includes(s));
  return [...starts, ...contains].slice(0, limit);
}

function km(a: SuburbRef, b: SuburbRef) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const suburbKey = (s: Pick<SuburbRef, "name" | "postcode">) => `${s.name.toLowerCase()}|${s.postcode}`;

/** The selected suburbs plus (optionally) every suburb whose centre is within radiusKm of one of them. */
export function expandArea(selected: SuburbRef[], includeSurrounding: boolean, radiusKm: number): { suburb: SuburbRef; distanceKm: number; selected: boolean }[] {
  const out = new Map<string, { suburb: SuburbRef; distanceKm: number; selected: boolean }>();
  for (const s of selected) out.set(suburbKey(s), { suburb: s, distanceKm: 0, selected: true });
  if (includeSurrounding) {
    for (const cand of allSuburbs()) {
      if (!cand.lat || out.has(suburbKey(cand))) continue;
      let best = Infinity;
      for (const s of selected) if (s.lat) best = Math.min(best, km(s, cand));
      if (best <= radiusKm) out.set(suburbKey(cand), { suburb: cand, distanceKm: Math.round(best * 10) / 10, selected: false });
    }
  }
  return [...out.values()].sort((a, b) => a.distanceKm - b.distanceKm || a.suburb.name.localeCompare(b.suburb.name));
}
