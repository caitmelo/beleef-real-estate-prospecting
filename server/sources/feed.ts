// RSS / Atom feed source. Add any feed you are authorised to read in Settings
// (e.g. a community noticeboard, a council events feed, or an RSS bridge for a
// group you administer). Items are passed through the same qualification rules.
import { XMLParser } from "fast-xml-parser";
import type { FeedSourceConfig, RawSignal } from "../../shared/types";

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@" });

function text(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string" || typeof v === "number") return String(v);
  if (typeof v === "object" && "#text" in (v as Record<string, unknown>)) return String((v as Record<string, unknown>)["#text"]);
  return "";
}

function stripHtml(s: string): string {
  return s.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
}

function toIso(v: string): string | undefined {
  const t = Date.parse(v);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

export async function fetchFeed(cfg: FeedSourceConfig, now: Date): Promise<RawSignal[]> {
  const res = await fetch(cfg.url, {
    headers: { "User-Agent": "BELeEF-Prospecting/1.0 (+daily lead digest)", Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const doc = parser.parse(await res.text());

  type Item = Record<string, unknown>;
  const rssItems: Item[] = [doc?.rss?.channel?.item ?? []].flat();
  const atomItems: Item[] = [doc?.feed?.entry ?? []].flat();
  const source = `Feed: ${cfg.name}`;

  const mapped = [
    ...rssItems.map((it) => ({
      id: text(it.guid) || text(it.link),
      link: text(it.link),
      title: stripHtml(text(it.title)),
      body: stripHtml(text(it.description) || text(it["content:encoded"])),
      date: text(it.pubDate) || text(it["dc:date"]),
    })),
    ...atomItems.map((it) => {
      const link = [it.link].flat()[0] as Record<string, string> | string | undefined;
      const href = typeof link === "string" ? link : link?.["@href"] ?? "";
      return {
        id: text(it.id) || href,
        link: href,
        title: stripHtml(text(it.title)),
        body: stripHtml(text(it.summary) || text(it.content)),
        date: text(it.published) || text(it.updated),
      };
    }),
  ];

  return mapped
    .filter((m) => m.id && (m.title || m.body))
    .map((m) => ({
      id: `${cfg.id}-${m.id}`,
      source,
      sourceRecordId: m.id,
      sourceUrl: m.link || undefined,
      title: m.title,
      text: [m.title, m.body].filter(Boolean).join(" — "),
      publishedAt: m.date ? toIso(m.date) : undefined,
      firstSeenAt: now.toISOString(),
    }));
}
