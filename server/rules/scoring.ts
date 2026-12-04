// Keyword detection, freshness and transparent lead scoring.
//
// Score (0–100) = signal strength + extra signals + recency + corroboration + listing check.
//   Hot  ≥ 65   Warm 45–64   Watch < 45
// Every point is explained in `priorityReasons` so an agent can see why a lead ranks where it does.
import type { ListingStatus, Priority, SignalType } from "../../shared/types";

interface KeywordRule {
  type: SignalType;
  weight: number;
  patterns: RegExp[];
}

export const KEYWORD_RULES: KeywordRule[] = [
  { type: "Deceased estate", weight: 45, patterns: [/deceased estate/i, /estate of the late/i, /late (?:mother|father|mum|dad|parents?)'?s? (?:home|house|belongings)/i] },
  { type: "Downsizing", weight: 40, patterns: [/downsiz/i, /moving (?:in)?to (?:a )?(?:retirement|aged care|unit|apartment|smaller)/i, /empty nest/i] },
  { type: "Estate sale", weight: 40, patterns: [/(?<!deceased )estate sale/i, /house clearance/i, /home contents sale/i] },
  { type: "Moving", weight: 35, patterns: [/moving (?:sale|out|house|interstate|overseas|away)/i, /relocat/i, /we(?:'re| are) moving/i, /leaving (?:sydney|the country|australia)/i] },
  { type: "Everything must go", weight: 30, patterns: [/everything must go/i, /all must go/i, /clearing out/i] },
  { type: "Garage sale", weight: 20, patterns: [/garage sale/i, /yard sale/i, /moving sale/i] },
];

export interface KeywordMatch {
  signalType: SignalType;
  matchedKeywords: SignalType[];
  baseWeight: number;
}

export function detectKeywords(text: string): KeywordMatch | null {
  const hits = KEYWORD_RULES.filter((r) => r.patterns.some((p) => p.test(text)));
  if (!hits.length) return null;
  hits.sort((a, b) => b.weight - a.weight);
  return {
    signalType: hits[0].type,
    matchedKeywords: hits.map((h) => h.type),
    baseWeight: hits[0].weight,
  };
}

export type Freshness =
  | { ok: true; ageDays: number }
  | { ok: false; reason: "missing" | "future" | "cold"; ageDays?: number };

/** Publication age check against the rolling window. Uses the ORIGINAL publish time, never fetch time. */
export function checkFreshness(publishedAt: string | undefined, now: Date, windowDays: number): Freshness {
  if (!publishedAt) return { ok: false, reason: "missing" };
  const t = Date.parse(publishedAt);
  if (Number.isNaN(t)) return { ok: false, reason: "missing" };
  const ageMs = now.getTime() - t;
  if (ageMs < -10 * 60 * 1000) return { ok: false, reason: "future" };
  const ageDays = Math.max(0, ageMs) / 86_400_000;
  if (ageDays > windowDays) return { ok: false, reason: "cold", ageDays };
  return { ok: true, ageDays };
}

export interface ScoreInput {
  baseWeight: number;
  signalType: SignalType;
  matchedKeywords: SignalType[];
  ageDays: number;
  sourceCount: number;
  listingStatus: ListingStatus;
}

export function scoreLead(i: ScoreInput): { score: number; priority: Priority; reasons: string[] } {
  const reasons: string[] = [];
  let score = i.baseWeight;
  reasons.push(`${i.signalType} signal +${i.baseWeight}`);

  const extras = Math.min(2, i.matchedKeywords.length - 1);
  if (extras > 0) {
    score += extras * 5;
    reasons.push(`${extras} extra signal${extras > 1 ? "s" : ""} +${extras * 5}`);
  }

  const recency = i.ageDays <= 2 ? 20 : i.ageDays <= 7 ? 12 : 5;
  score += recency;
  reasons.push(`Posted ${i.ageDays < 1 ? "today" : `${Math.floor(i.ageDays)}d ago`} +${recency}`);

  if (i.sourceCount > 1) {
    score += 10;
    reasons.push(`Seen in ${i.sourceCount} sources +10`);
  }

  if (i.listingStatus === "not_found") {
    score += 15;
    reasons.push("No active sale listing found +15");
  } else if (i.listingStatus === "unverified") {
    reasons.push("Listing not checked +0");
  }

  score = Math.min(100, score);
  let priority: Priority = score >= 65 ? "hot" : score >= 45 ? "warm" : "watch";
  if (i.listingStatus === "listed") {
    priority = "watch";
    reasons.push("Already listed for sale → watch only");
  }
  return { score, priority, reasons };
}

export const PRIORITY_RANK: Record<Priority, number> = { hot: 0, warm: 1, watch: 2 };
