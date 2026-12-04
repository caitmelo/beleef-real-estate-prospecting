import { int, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: int("id").autoincrement().primaryKey(),
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// TODO: Add your tables here

// Prospecting data is scoped to the authenticated user. Cache stores public source fields only.
import { bigint, double, json, uniqueIndex, index } from "drizzle-orm/mysql-core";

export const prospects = mysqlTable("prospects", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  sourceKey: varchar("sourceKey", { length: 190 }).notNull(),
  source: varchar("source", { length: 40 }).notNull(),
  sourceUrl: text("sourceUrl").notNull(),
  title: varchar("title", { length: 400 }).notNull(),
  description: text("description").notNull(),
  suburb: varchar("suburb", { length: 120 }).notNull(),
  rawAddress: varchar("rawAddress", { length: 400 }).notNull().default(""),
  canonicalAddress: varchar("canonicalAddress", { length: 400 }),
  publishedAt: bigint("publishedAt", { mode: "number" }),
  publicationBasis: varchar("publicationBasis", { length: 40 }).notNull(),
  publicationEvidence: varchar("publicationEvidence", { length: 300 }).notNull().default(""),
  eventAt: bigint("eventAt", { mode: "number" }),
  addressStatus: varchar("addressStatus", { length: 40 }).notNull().default("pending"),
  addressReason: varchar("addressReason", { length: 400 }).notNull().default(""),
  verifiedAt: bigint("verifiedAt", { mode: "number" }),
  latitude: double("latitude"),
  longitude: double("longitude"),
  lga: varchar("lga", { length: 120 }),
  signalType: varchar("signalType", { length: 40 }).notNull(),
  matchedKeywords: json("matchedKeywords").$type<string[]>().notNull(),
  signalReason: text("signalReason").notNull(),
  stage: varchar("stage", { length: 30 }).notNull().default("new"),
  listingStatus: varchar("listingStatus", { length: 30 }).notNull().default("unverified"),
  listingEvidenceUrl: text("listingEvidenceUrl"),
  listingCheckedAt: bigint("listingCheckedAt", { mode: "number" }),
  notes: text("notes"),
  firstSeenAt: bigint("firstSeenAt", { mode: "number" }).notNull(),
  lastCheckedAt: bigint("lastCheckedAt", { mode: "number" }).notNull(),
}, table => [
  uniqueIndex("prospect_user_source").on(table.userId, table.sourceKey),
  index("prospect_user_date").on(table.userId, table.publishedAt),
]);

export const sourceCache = mysqlTable("prospecting_source_cache", {
  key: varchar("cacheKey", { length: 190 }).primaryKey(),
  payload: json("payload").$type<unknown>().notNull(),
  fetchedAt: bigint("fetchedAt", { mode: "number" }).notNull(),
});

export const collectionRuns = mysqlTable("prospecting_runs", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  state: varchar("state", { length: 20 }).notNull(),
  source: varchar("source", { length: 40 }).notNull().default("GarageSaleFinder"),
  startedAt: bigint("startedAt", { mode: "number" }).notNull(),
  finishedAt: bigint("finishedAt", { mode: "number" }),
  discovered: int("discovered").notNull().default(0),
  processed: int("processed").notNull().default(0),
  verified: int("verified").notNull().default(0),
  cached: int("cached").notNull().default(0),
  cold: int("cold").notNull().default(0),
  errors: int("errors").notNull().default(0),
  message: text("message").notNull(),
}, table => [index("run_user_time").on(table.userId, table.startedAt)]);

export type Prospect = typeof prospects.$inferSelect;
export type InsertProspect = typeof prospects.$inferInsert;
export type CollectionRun = typeof collectionRuns.$inferSelect;
