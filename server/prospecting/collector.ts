import { createHash } from "node:crypto";
import type { Prospect, InsertProspect } from "../../drizzle/schema";
import { verifyAddress, type AddressResult } from "./address";
import { classifySignal, isFresh } from "./rules";
import { BROWSE_URL, fetchPublicHtml, parseDetail, parseIndex, type SourceRecord } from "./source";
import * as repo from "./repository";

const MINUTE = 60_000;
const DAY = 86_400_000;
let indexInFlight: Promise<SourceRecord[]> | null = null;
export async function sourceIndex() {
  const fromCache = await repo.cached<SourceRecord[]>("gsf:index:50km", 15 * MINUTE);
  if (fromCache) return { records: fromCache, cached: true };
  if (!indexInFlight) indexInFlight = (async () => { const html = await fetchPublicHtml(BROWSE_URL); const records = parseIndex(html); if (!records.length && !/doesn't seem to be any sales|0 results/i.test(html)) throw new Error("Public listing layout changed or access failed. No data was fabricated."); await repo.cachePut("gsf:index:50km", records); return records; })().finally(() => { indexInFlight = null; });
  return { records: await indexInFlight, cached: false };
}
async function detail(record: SourceRecord) {
  const hit = await repo.cached<SourceRecord>(`detail:${record.sourceKey}`, record.protectedAddress ? 2 * 60 * MINUTE : DAY);
  if (hit) return { record: { ...record, ...hit, publishedAt: record.publishedAt, publicationEvidence: record.publicationEvidence }, cached: true };
  const parsed = parseDetail(await fetchPublicHtml(record.sourceUrl), record);
  await repo.cachePut(`detail:${record.sourceKey}`, parsed);
  return { record: parsed, cached: false };
}
async function cachedAddress(address: string, suburb: string) {
  const key = "address:" + createHash("sha256").update(`${address}|${suburb}`.toLowerCase()).digest("hex");
  const hit = await repo.cached<AddressResult>(key, 7 * DAY);
  if (hit?.addressStatus === "verified") return hit;
  const result = await verifyAddress(address, suburb);
  if (result.addressStatus === "verified") await repo.cachePut(key, result);
  return result;
}
export function preservePublication(source: SourceRecord, existing?: Prospect): SourceRecord {
  return existing?.publishedAt != null ? { ...source, publishedAt: existing.publishedAt, publicationBasis: existing.publicationBasis, publicationEvidence: existing.publicationEvidence } : source;
}
function sourceFields(source: SourceRecord) {
  const { protectedAddress, detailFetched, ...fields } = source;
  return fields;
}
export async function processSourceRecord(input: SourceRecord, existing?: Prospect): Promise<InsertProspect> {
  const source = preservePublication(input, existing);
  let verification: AddressResult;
  if (source.protectedAddress) verification = { addressStatus: "protected", addressReason: "The publisher hides the full address. No private number was inferred from map coordinates.", canonicalAddress: null, latitude: null, longitude: null, lga: null, verifiedAt: null };
  else if (existing?.addressStatus === "verified" && existing.rawAddress === source.rawAddress && existing.suburb === source.suburb && existing.verifiedAt && Date.now() - existing.verifiedAt < 7 * DAY) verification = { addressStatus: existing.addressStatus, addressReason: existing.addressReason, canonicalAddress: existing.canonicalAddress, latitude: existing.latitude, longitude: existing.longitude, lga: existing.lga, verifiedAt: existing.verifiedAt };
  else verification = await cachedAddress(source.rawAddress, source.suburb);
  const signal = classifySignal(`${source.title}\n${source.description}`);
  return { userId: existing?.userId ?? 0, ...sourceFields(source), ...signal, ...verification, firstSeenAt: existing?.firstSeenAt ?? Date.now(), lastCheckedAt: Date.now(), stage: existing?.stage ?? "new", listingStatus: existing?.listingStatus ?? "unverified", notes: existing?.notes ?? null, listingCheckedAt: existing?.listingCheckedAt ?? null, listingEvidenceUrl: existing?.listingEvidenceUrl ?? null };
}
export async function collect(userId: number, runId: number) {
  let errors = 0, processed = 0, verified = 0, cached = 0, cold = 0;
  try {
    const index = await sourceIndex(); if (index.cached) cached++;
    const originals = await repo.recordsFor(userId); const byKey = new Map(originals.map(row => [row.sourceKey, row]));
    const records = index.records;
    await repo.updateRun(runId, { discovered: records.length, message: `Found ${records.length} public listings. Checking publication dates and visible addresses…` });
    for (const incoming of records) {
      const existing = byKey.get(incoming.sourceKey);
      const summary = preservePublication(incoming, existing);
      if (!isFresh(summary.publishedAt)) {
        if (summary.publishedAt != null && summary.publishedAt <= Date.now()) cold++;
        // Preserve source-only candidates without fetching old detail pages or paying for geocoding.
        if (!existing) await repo.saveRecord({ ...sourceFields(summary), ...classifySignal(`${summary.title}\n${summary.description}`), userId, addressStatus: summary.protectedAddress ? "protected" : "pending", addressReason: "Outside the verified seven-day window; full detail was not re-scraped.", firstSeenAt: Date.now(), lastCheckedAt: Date.now(), stage: "new", listingStatus: "unverified" });
        else await repo.updateRecord(userId, existing.id, { lastCheckedAt: Date.now() });
      } else {
        try {
          const found = await detail(summary); if (found.cached) cached++;
          const row = await processSourceRecord(found.record, existing); row.userId = userId;
          await repo.saveRecord(row); if (row.addressStatus === "verified") verified++;
          if (row.addressStatus === "unavailable") errors++;
        } catch {
          errors++;
          if (existing) await repo.updateRecord(userId, existing.id, { lastCheckedAt: Date.now() });
          else await repo.saveRecord({ ...sourceFields(summary), ...classifySignal(`${summary.title}\n${summary.description}`), userId, addressStatus: summary.protectedAddress ? "protected" : "pending", addressReason: "Source detail could not be retrieved. Saved as a candidate; no address was guessed.", firstSeenAt: Date.now(), lastCheckedAt: Date.now(), stage: "new", listingStatus: "unverified" });
        }
      }
      processed++;
      await repo.updateRun(runId, { processed, verified, cached, cold, errors, message: `Checked ${processed}/${records.length} listings. ${verified} source addresses verified.` });
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    await repo.updateRun(runId, { state: errors ? "partial" : "completed", finishedAt: Date.now(), processed, verified, cached, cold, errors, message: `Scan ${errors ? "completed with source/verification errors" : "complete"}. ${verified} addresses verified; ${cold} listings outside the seven-day window. ${cached} cache hits. Listing-market status still requires agent review.` });
  } catch (error) {
    await repo.updateRun(runId, { state: "failed", finishedAt: Date.now(), errors: errors + 1, message: error instanceof Error && error.message.startsWith("Public") ? error.message : "Source collection could not complete. Previously saved records are retained; no empty result was treated as success." });
  }
}
const active = new Map<number, number>();
type Ticket = { runId: number; reused: boolean };
const reservations = new Map<number, Promise<Ticket>>();
export function startCollection(userId: number): Promise<Ticket> {
  const pending = reservations.get(userId);
  if (pending) return pending.then(ticket => ({ ...ticket, reused: true }));
  const task = (async () => {
    const activeId = active.get(userId);
    if (activeId) return { runId: activeId, reused: true };
    const runs = await repo.runsFor(userId);
    const running = runs.find(run => run.state === "running");
    if (running) return { runId: running.id, reused: true };
    const latest = runs[0];
    if (latest && Date.now() - latest.startedAt < 15 * MINUTE && latest.state !== "failed") return { runId: latest.id, reused: true };
    const runId = await repo.newRun(userId);
    active.set(userId, runId);
    void collect(userId, runId).catch(() => repo.updateRun(runId, { state: "failed", finishedAt: Date.now(), message: "Collection failed; saved records are retained." }).catch(() => undefined)).finally(() => active.delete(userId));
    return { runId, reused: false };
  })().finally(() => reservations.delete(userId));
  reservations.set(userId, task);
  return task;
}
