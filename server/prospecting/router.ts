import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { protectedProcedure, router } from "../_core/trpc";
import * as repo from "./repository";
import { collect, processSourceRecord, startCollection } from "./collector";
import { exportCsv, makeWorkspace, normalise } from "./rules";
import { BROWSE_URL, fetchPublicHtml, parseDetail, type SourceRecord } from "./source";

const sourceUrl = z.string().url().max(2000).refine(value => { try { const u = new URL(value); return u.protocol === "https:" && !u.username && !u.password && !u.port && ["garagesalefinder.net.au", "gumtree.com.au", "facebook.com", "www.facebook.com", "m.facebook.com"].includes(u.hostname.replace(/^www\./, "")); } catch { return false; } }, "Use a public GarageSaleFinder, Gumtree or Facebook source URL.");
const listingUrl = z.string().url().max(2000).refine(value => { const u = new URL(value); return u.protocol === "https:" && !u.username && !u.password && ["realestate.com.au", "domain.com.au", "property.com.au"].includes(u.hostname.replace(/^www\./, "")); }, "Use a property-provider evidence URL.");
const manualInput = z.object({ sourceUrl, title: z.string().trim().min(3).max(400), description: z.string().trim().min(20).max(12000), suburb: z.string().trim().min(2).max(120), address: z.string().trim().max(400), publishedAt: z.number().int().positive().max(4_102_444_800_000), eventAt: z.number().int().positive().nullable(), publicationVerified: z.literal(true), publicationEvidence: z.string().trim().min(8).max(300) });
async function owned(userId: number, id: number) { const row = await repo.recordFor(userId, id); if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Record not found in your workspace." }); return row; }

export const prospectingRouter = router({
  workspace: protectedProcedure.query(async ({ ctx }) => ({ ...makeWorkspace(await repo.recordsFor(ctx.user.id)), runs: await repo.runsFor(ctx.user.id), source: { name: "GarageSaleFinder", url: BROWSE_URL, coverage: "Sydney CBD + 50 km discovery radius, then verified Sydney council filtering", freshnessDays: 7, mode: "On-demand live collection", detailCacheHours: 24, indexCacheMinutes: 15 } })),
  scan: protectedProcedure.mutation(({ ctx }) => startCollection(ctx.user.id)),
  export: protectedProcedure.query(async ({ ctx }) => ({ filename: `beleef-leads-${new Date().toISOString().slice(0, 10)}.csv`, csv: exportCsv(makeWorkspace(await repo.recordsFor(ctx.user.id)).leads) })),
  update: protectedProcedure.input(z.object({ id: z.number().int().positive(), stage: z.enum(["new", "reviewing", "contacted", "dismissed"]).optional(), notes: z.string().max(6000).optional(), listingStatus: z.enum(["unverified", "listed", "not-found"]).optional(), listingEvidenceUrl: listingUrl.optional() })).mutation(async ({ ctx, input }) => {
    const row = await owned(ctx.user.id, input.id);
    if (input.listingStatus && input.listingStatus !== "unverified" && !input.listingEvidenceUrl) throw new TRPCError({ code: "BAD_REQUEST", message: "Provide a property-provider evidence URL for the manual listing check." });
    const all = await repo.recordsFor(ctx.user.id);
    const group = row.canonicalAddress ? all.filter(r => r.canonicalAddress && normalise(r.canonicalAddress) === normalise(row.canonicalAddress!)) : [row];
    const { id, ...fields } = input;
    for (const linked of group) await repo.updateRecord(ctx.user.id, linked.id, { ...fields, ...(input.listingStatus ? { listingCheckedAt: input.listingStatus === "unverified" ? null : Date.now(), listingEvidenceUrl: input.listingEvidenceUrl ?? null } : {}) });
    return { success: true };
  }),
  import: protectedProcedure.input(manualInput).mutation(async ({ ctx, input }) => {
    if (input.publishedAt > Date.now()) throw new TRPCError({ code: "BAD_REQUEST", message: "Original publication time cannot be in the future." });
    if (input.address && !input.description.toLowerCase().includes(input.address.split(",")[0].trim().toLowerCase())) throw new TRPCError({ code: "BAD_REQUEST", message: "The pasted source evidence must contain the street address you entered. Do not infer a number from a map." });
    const u = new URL(input.sourceUrl); u.hash = ""; for (const key of [...u.searchParams.keys()]) if (key.startsWith("utm_") || ["fbclid", "mibextid"].includes(key)) u.searchParams.delete(key);
    const sourceKey = "import:" + createHash("sha256").update(u.href).digest("hex");
    const existing = (await repo.recordsFor(ctx.user.id)).find(r => r.sourceKey === sourceKey);
    const record: SourceRecord = { sourceKey, source: u.hostname.includes("facebook") ? "Facebook import" : u.hostname.includes("gumtree") ? "Gumtree import" : "Source import", sourceUrl: u.href, title: input.title, description: input.description, suburb: input.suburb, rawAddress: input.address, publishedAt: input.publishedAt, publicationBasis: "agent-confirmed", publicationEvidence: input.publicationEvidence, eventAt: input.eventAt, protectedAddress: false };
    // First source publication time is immutable on repeat imports; fetching again cannot make an old post fresh.
    if (existing?.publishedAt) { record.publishedAt = existing.publishedAt; record.publicationEvidence = existing.publicationEvidence; }
    const row = await processSourceRecord(record, existing); row.userId = ctx.user.id;
    await repo.saveRecord(row); return { success: true, addressStatus: row.addressStatus, message: row.addressReason };
  }),
  recheck: protectedProcedure.input(z.object({ id: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const existing = await owned(ctx.user.id, input.id);
    if (!existing.sourceKey.startsWith("gsf:")) throw new TRPCError({ code: "BAD_REQUEST", message: "Imported posts cannot be fetched automatically. Review the original source and import new evidence instead." });
    if (Date.now() - existing.lastCheckedAt < 60_000) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Wait one minute before requesting another explicit source recheck." });
    const source: SourceRecord = { ...existing, protectedAddress: existing.addressStatus === "protected" };
    const refreshed = parseDetail(await fetchPublicHtml(existing.sourceUrl), source);
    const row = await processSourceRecord(refreshed, existing); row.userId = ctx.user.id;
    await repo.saveRecord(row); await repo.cachePut(`detail:${existing.sourceKey}`, refreshed);
    return { success: true, message: row.addressReason };
  }),
});
