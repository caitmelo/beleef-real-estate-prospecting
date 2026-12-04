import * as cheerio from "cheerio";
import { hasStreetNumber } from "./rules";

export const SOURCE_ORIGIN = "https://www.garagesalefinder.net.au";
export const BROWSE_URL = `${SOURCE_ORIGIN}/browse/sydney-city-nsw-2000/50km`;
export const MAX_RECORDS = 60;
export interface SourceRecord {
  sourceKey: string; source: string; sourceUrl: string; title: string; description: string; suburb: string;
  rawAddress: string; publishedAt: number | null; publicationBasis: string; publicationEvidence: string; eventAt: number | null;
  protectedAddress: boolean; detailFetched?: boolean;
}
export function eventDate(text: string): number | null {
  const match = text.replace(/(\d)(?:st|nd|rd|th)\b/gi, "$1").match(/(\d{1,2})\s+([A-Za-z]+),?\s+(20\d{2})/);
  if (!match) return null;
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const month = months.indexOf(match[2].slice(0, 3).toLowerCase());
  if (month < 0) return null;
  // Event dates are calendar dates, represented at Sydney noon to avoid midnight/DST edge cases.
  const initial = Date.UTC(Number(match[3]), month, Number(match[1]), 1);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Australia/Sydney", hour: "2-digit", hourCycle: "h23" }).format(initial));
  return initial + (12 - hour) * 3_600_000;
}
export function parseIndex(html: string): SourceRecord[] {
  const $ = cheerio.load(html); const records: SourceRecord[] = [];
  $(".gs-container[data-gs-id]").each((_, element) => {
    const c = $(element); const id = c.attr("data-gs-id");
    if (!id || !/^\d+$/.test(id)) return;
    const rawTimestamp = c.attr("data-timestamp-added") ?? "";
    const publishedAt = /^\d{10}$/.test(rawTimestamp) ? Number(rawTimestamp) * 1000 : null;
    const relativeUrl = c.find('a[href*="/view/"]').first().attr("href") ?? `/view/${id}/`;
    const url = new URL(relativeUrl, SOURCE_ORIGIN);
    if (url.hostname.replace(/^www\./, "") !== "garagesalefinder.net.au" || !/^\/view\/\d+\//.test(url.pathname)) return;
    records.push({ sourceKey: `gsf:${id}`, source: "GarageSaleFinder", sourceUrl: url.href, title: c.find(".gs-title").text().trim().slice(0, 400), description: c.find(".gs-description-short").text().trim().slice(0, 12000), suburb: c.find(".gs-suburb").text().trim().replace(/,\s*NSW\s*$/i, ""), rawAddress: "", publishedAt, publicationBasis: publishedAt ? "source-timestamp" : "unverified", publicationEvidence: publishedAt ? `Public listing data-timestamp-added=${rawTimestamp} (Unix seconds)` : "Original listing timestamp unavailable", eventAt: eventDate(c.find(".gs-dates b").text()), protectedAddress: (c.attr("data-address-privacy") ?? "0") !== "0" });
  });
  return Array.from(new Map(records.map(record => [record.sourceKey, record])).values()).slice(0, MAX_RECORDS);
}
export function parseDetail(html: string, record: SourceRecord): SourceRecord {
  const $ = cheerio.load(html);
  const address = $(".gs-address-full").first().text().replace(/\s+/g, " ").trim().slice(0, 400);
  const visible = (el: ReturnType<typeof $>[number]) => $(el).parents().addBack().filter((_, node) => $(node).attr("hidden") !== undefined || /display\s*:\s*none|visibility\s*:\s*hidden/i.test($(node).attr("style") ?? "")).length === 0;
  const protectedAddress = $(".privacy-tag").filter((_, el) => visible(el) && /address privacy protection/i.test($(el).text())).length > 0 || $(".gs-address-full-container textsmall-light").filter((_, el) => visible(el) && /full address will be available/i.test($(el).text())).length > 0;
  const description = $(".gs-description-container").first().text().trim().slice(0, 12000);
  if (!$(".gs-description-container").length || !$(".gs-address-full").length) throw new Error("The source detail layout changed; address verification was not attempted.");
  return { ...record, description, rawAddress: address, protectedAddress, eventAt: eventDate($(".gs-dates-full").text()) ?? record.eventAt, detailFetched: true };
}
export function canFetchAddress(record: SourceRecord) { return !record.protectedAddress && hasStreetNumber(record.rawAddress); }
export async function fetchPublicHtml(url: string) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.hostname.replace(/^www\./, "") !== "garagesalefinder.net.au" || parsed.username || parsed.password || parsed.port) throw new Error("Unsupported public-source URL.");
  if (!(parsed.href === BROWSE_URL || /^\/view\/\d+(?:\/[a-z0-9-]*)?\/?$/.test(parsed.pathname))) throw new Error("Unsupported source path.");
  const response = await fetch(parsed.href, { redirect: "error", headers: { "User-Agent": "BELeEFProspecting/1.0 (public listing review; cached, limited collection)", Accept: "text/html" }, signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`Public source returned HTTP ${response.status}; no access restrictions were bypassed.`);
  if (!response.headers.get("content-type")?.includes("text/html")) throw new Error("Unexpected source content type.");
  const html = await response.text(); if (html.length > 2_000_000) throw new Error("Source page exceeds the collection size limit.");
  return html;
}
