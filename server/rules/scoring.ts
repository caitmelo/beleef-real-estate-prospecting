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
  {
    type: "Selling privately",
    weight: 55,
    patterns: [
      /for sale by owner/i, /\bfsbo\b/i, /private(?:ly)? (?:house |home |property )?sale/i,
      /sell(?:ing)? (?:it |the house |the home )?privately/i,
      /(?:we(?:'re| are)|i(?:'m| am)) selling (?:our|my) (?:house|home|place|unit|apartment|townhouse|villa|property)/i,
      /(?:house|home|unit|apartment|townhouse|villa|duplex|property) for sale\b[^.]{0,60}\bno agents?\b/i,
      /\bno agents? please\b/i,
    ],
  },
  {
    type: "Agent recommendation",
    weight: 50,
    patterns: [
      /recommend(?:ations?|ed)?\b[^.?!]{0,40}\b(?:real estate |selling |property )?agents?\b/i,
      /(?:looking for|need|chasing|after) (?:a |an )?(?:good |local |great |reliable )?(?:real estate |selling )?agent\b[^.?!]{0,30}\bsell/i,
      /(?:which|best|good|honest) (?:local )?real estate agents?\b/i,
      /(?:property|house|home|market) appraisal/i,
      /what(?:'s| is) (?:my|our) (?:house|home|place|property|unit) worth/i,
    ],
  },
  { type: "Deceased estate", weight: 45, patterns: [/deceased estate/i, /estate of the late/i, /late (?:mother|father|mum|dad|parents?|nan|grandma|grandpa)'?s? (?:home|house|belongings|place)/i] },
  {
    type: "Preparing to sell",
    weight: 45,
    patterns: [
      /(?:getting|preparing|prepping) (?:the |our |my )?(?:house|home|place|unit) ready (?:to sell|for sale|for (?:the )?market)/i,
      /(?:declutter|renovat|paint|stag)\w* (?:before|to|so we can) sell/i,
      /thinking (?:of|about) selling/i,
      /(?:about to|going to|planning to|want to) (?:sell|list) (?:our|my|the) (?:house|home|place|unit|property)/i,
      /(?:going|putting it|putting the house) on the market/i,
    ],
  },
  { type: "Downsizing", weight: 40, patterns: [/downsiz/i, /moving (?:in)?to (?:a )?(?:retirement|aged care|nursing home|unit|apartment|smaller)/i, /empty nest/i, /retirement village/i] },
  { type: "Estate sale", weight: 40, patterns: [/(?<!deceased )estate sale/i, /house clearance/i, /home contents sale/i, /contents of (?:the|a) (?:entire )?(?:house|home)/i] },
  { type: "Moving", weight: 35, patterns: [/moving (?:sale|out|house|interstate|overseas|away|abroad|to (?:qld|queensland|vic|melbourne|perth|brisbane|the coast))/i, /relocat/i, /we(?:'re| are) moving/i, /leaving (?:sydney|the country|australia|nsw)/i] },
  { type: "Everything must go", weight: 30, patterns: [/everything must go/i, /all must go/i, /clearing out/i, /must go by/i] },
  { type: "Garage sale", weight: 20, patterns: [/garage sale/i, /yard sale/i, /moving sale/i, /\bsale\b[^.]{0,40}\bdriveway\b/i] },
];

/** Agency marketing (already-listed properties) is not an off-market seller signal. */
const AGENCY_MARKETING = /\b(?:just listed|open (?:home|house|for inspection)|auction (?:this|on|date)|for sale by (?:auction|expressions)|ray white|lj hooker|mcgrath|belle property|raine (?:&|and) horne|harcourts|century 21|laing \+ simmons|richardson (?:&|and) wrench|stone real estate|ausrealty|realestate\.com\.au\/property-|domain\.com\.au\/\d)/i;

/** Possible renter (moving out of a rental) — still shown, but scored lower. */
const RENTER = /\b(?:end of (?:our |my )?lease|breaking (?:our |my )?lease|rental|landlord|bond back|tenan(?:t|cy))\b/i;

export interface KeywordMatch {
  signalType: SignalType;
  matchedKeywords: SignalType[];
  baseWeight: number;
  possibleRenter: boolean;
}

export function detectKeywords(text: string): KeywordMatch | null {
  if (AGENCY_MARKETING.test(text)) return null;
  const hits = KEYWORD_RULES.filter((r) => r.patterns.some((p) => p.test(text)));
  if (!hits.length) return null;
  hits.sort((a, b) => b.weight - a.weight);
  return {
    signalType: hits[0].type,
    matchedKeywords: hits.map((h) => h.type),
    baseWeight: hits[0].weight,
    possibleRenter: RENTER.test(text),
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
  addressLevel?: "street" | "suburb";
  dateApprox?: boolean;
  possibleRenter?: boolean;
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

  if (i.dateApprox) {
    score += 5;
    reasons.push("Exact post date unknown (found within window) +5");
  } else {
    const recency = i.ageDays <= 2 ? 20 : i.ageDays <= 7 ? 12 : 5;
    score += recency;
    reasons.push(`Posted ${i.ageDays < 1 ? "today" : `${Math.floor(i.ageDays)}d ago`} +${recency}`);
  }

  if (i.addressLevel === "suburb") {
    score -= 10;
    reasons.push("No street address yet −10");
  }
  if (i.possibleRenter) {
    score -= 15;
    reasons.push("Mentions a lease/rental — may be a tenant −15");
  }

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

  score = Math.max(0, Math.min(100, score));
  let priority: Priority = score >= 65 ? "hot" : score >= 45 ? "warm" : "watch";
  if (i.listingStatus === "listed") {
    priority = "watch";
    reasons.push("Already listed for sale → watch only");
  }
  return { score, priority, reasons };
}

export const PRIORITY_RANK: Record<Priority, number> = { hot: 0, warm: 1, watch: 2 };
