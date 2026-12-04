import { and, desc, eq, lt } from "drizzle-orm";
import { prospects, sourceCache, collectionRuns, type InsertProspect } from "../../drizzle/schema";
import { getDb } from "../db";

export async function database() { const db = await getDb(); if (!db) throw new Error("Prospecting database is unavailable."); return db; }
export async function recordsFor(userId: number) { return (await database()).select().from(prospects).where(eq(prospects.userId, userId)).orderBy(desc(prospects.publishedAt)); }
export async function recordFor(userId: number, id: number) { return (await (await database()).select().from(prospects).where(and(eq(prospects.userId, userId), eq(prospects.id, id))).limit(1))[0]; }
export async function saveRecord(row: InsertProspect) {
  const db = await database();
  const { userId, sourceKey, firstSeenAt, ...updates } = row;
  await db.insert(prospects).values(row).onDuplicateKeyUpdate({ set: updates });
}
export async function updateRecord(userId: number, id: number, updates: Partial<InsertProspect>) {
  const { id: ignored, userId: ignoredUser, sourceKey: ignoredKey, ...safe } = updates;
  await (await database()).update(prospects).set(safe).where(and(eq(prospects.userId, userId), eq(prospects.id, id)));
}
export async function cached<T>(key: string, maxAge: number) {
  const rows = await (await database()).select().from(sourceCache).where(eq(sourceCache.key, key)).limit(1);
  if (rows[0] && Date.now() - rows[0].fetchedAt <= maxAge) return rows[0].payload as T;
  return null;
}
export async function cachePut(key: string, payload: unknown) {
  const now = Date.now();
  await (await database()).insert(sourceCache).values({ key, payload, fetchedAt: now }).onDuplicateKeyUpdate({ set: { payload, fetchedAt: now } });
}
export async function expireInterrupted(userId: number) {
  const now = Date.now();
  await (await database()).update(collectionRuns).set({ state: "failed", finishedAt: now, message: "Collection was interrupted by a server restart or exceeded its time limit. Saved records are retained; start a new scan." }).where(and(eq(collectionRuns.userId, userId), eq(collectionRuns.state, "running"), lt(collectionRuns.startedAt, now - 15 * 60_000)));
}
export async function runsFor(userId: number) { await expireInterrupted(userId); return (await database()).select().from(collectionRuns).where(eq(collectionRuns.userId, userId)).orderBy(desc(collectionRuns.startedAt)).limit(30); }
export async function newRun(userId: number) {
  const [result] = await (await database()).insert(collectionRuns).values({ userId, state: "running", startedAt: Date.now(), message: "Fetching public Sydney listings…" });
  return result.insertId;
}
export async function updateRun(id: number, fields: Partial<typeof collectionRuns.$inferInsert>) { await (await database()).update(collectionRuns).set(fields).where(eq(collectionRuns.id, id)); }
