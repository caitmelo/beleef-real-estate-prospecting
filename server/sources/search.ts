// Live web search via Serper (Google results API, serper.dev — 2,500 free searches to start).
// For each suburb in the search area it runs two Google searches restricted to the
// last N days across Gumtree, Facebook (public posts/groups/events), GarageSaleFinder
// and similar sites: one for sale events, one for direct selling intent.
import type { RawSignal } from "../../shared/types";

const SALE_TERMS = ['"garage sale"', '"moving sale"', '"deceased estate"', '"estate sale"', "downsizing", '"everything must go"', '"moving interstate"', '"moving overseas"'];
const INTENT_TERMS = ['"recommend a real estate agent"', '"real estate agent recommendations"', '"selling our house"', '"selling our home"', '"sell privately"', '"for sale by owner"', '"no agents"', '"thinking of selling"', '"appraisal"'];
const SALE_SITES = ["gumtree.com.au", "facebook.com", "garagesalefinder.com.au", "garagesaletrail.com.au", "allevents.in"];
const INTENT_SITES = ["facebook.com", "gumtree.com.au", "reddit.com", "productreview.com.au"];

export function serperConfigured() {
  return Boolean(process.env.SERPER_API_KEY);
}

export function buildQueries(suburb: string): { kind: "sale" | "intent"; q: string }[] {
  const site = (s: string[]) => `(${s.map((x) => `site:${x}`).join(" OR ")})`;
  return [
    { kind: "sale", q: `"${suburb}" (${SALE_TERMS.join(" OR ")}) ${site(SALE_SITES)}` },
    { kind: "intent", q: `"${suburb}" (${INTENT_TERMS.join(" OR ")}) ${site(INTENT_SITES)}` },
  ];
}

/** "3 days ago", "2 weeks ago", "Nov 28, 2026", "28 Nov 2026" → ISO */
export function parseResultDate(s: string | undefined, now: Date): string | undefined {
  if (!s) return undefined;
  const rel = s.match(/(\d+)\s+(minute|hour|day|week|month)s?\s+ago/i);
  if (rel) {
    const n = Number(rel[1]);
    const unit = { minute: 60e3, hour: 3600e3, day: 86400e3, week: 7 * 86400e3, month: 30 * 86400e3 }[rel[2].toLowerCase() as "day"];
    return new Date(now.getTime() - n * unit).toISOString();
  }
  if (/yesterday/i.test(s)) return new Date(now.getTime() - 86400e3).toISOString();
  // Date-only strings ("Nov 28, 2026") are Sydney dates: pin to midday Sydney so the day never shifts.
  const t = Date.parse(s.includes(":") ? s : `${s} 12:00 GMT+1100`);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

interface SerperOrganic {
  title?: string;
  link?: string;
  snippet?: string;
  date?: string;
}

export async function searchSuburb(suburb: string, days: number, now: Date): Promise<{ signals: RawSignal[]; queries: number }> {
  const signals: RawSignal[] = [];
  let queries = 0;
  for (const { q } of buildQueries(suburb)) {
    queries++;
    const res = await fetch(process.env.SERPER_ENDPOINT || "https://google.serper.dev/search", {
      method: "POST",
      headers: { "X-API-KEY": process.env.SERPER_API_KEY!, "Content-Type": "application/json" },
      body: JSON.stringify({ q, gl: "au", hl: "en", num: 20, tbs: `qdr:d${days}` }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`Serper HTTP ${res.status}${res.status === 403 || res.status === 401 ? " (check SERPER_API_KEY / credits)" : ""}`);
    const json = (await res.json()) as { organic?: SerperOrganic[] };
    for (const r of json.organic ?? []) {
      if (!r.link) continue;
      const host = (() => {
        try {
          return new URL(r.link).hostname.replace(/^www\./, "");
        } catch {
          return "web";
        }
      })();
      const label = host.includes("facebook") ? "Facebook" : host.includes("gumtree") ? "Gumtree" : host;
      signals.push({
        id: `web-${r.link}`,
        source: `Web search · ${label}`,
        sourceRecordId: r.link,
        sourceUrl: r.link,
        title: r.title,
        text: [r.title, r.snippet].filter(Boolean).join(" — "),
        publishedAt: parseResultDate(r.date, now),
        firstSeenAt: now.toISOString(),
        searchWindowDays: days,
        suburbHint: suburb,
      });
    }
  }
  return { signals, queries };
}
