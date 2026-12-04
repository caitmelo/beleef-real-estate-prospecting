/** Cards built only from fields returned by a public source. */

export type AddressPrecision = "full" | "street" | "suburb";

export interface LiveCard {
  id: string;
  address: string;
  precision: AddressPrecision;
  addressNote: string;
  suburb: string;
  why: string;
  dateLabel: string;
  sourceName: string;
  sourceUrl: string;
  script: string;
  note: string;
}

export interface SourceNote {
  name: string;
  state: "ok" | "empty" | "error";
  detail: string;
}

export interface LiveSearchResult {
  query: string[];
  surrounding: string[];
  cards: LiveCard[];
  sources: SourceNote[];
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function recentMonthLabels(now: Date, count = 3): string[] {
  const parts = new Intl.DateTimeFormat("en-AU", {
    timeZone: "Australia/Sydney",
    month: "numeric",
    year: "numeric",
  }).formatToParts(now);
  const bag = Object.fromEntries(parts.map(part => [part.type, part.value]));
  let month = Number(bag.month);
  let year = Number(bag.year);
  const labels: string[] = [];
  for (let i = 0; i < count; i += 1) {
    labels.push(`${MONTHS[month - 1]} ${year}`);
    month -= 1;
    if (month === 0) {
      month = 12;
      year -= 1;
    }
  }
  return labels;
}

export function formatIsoDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) return isoDate.trim();
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!month || month > 12) return isoDate.trim();
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

export function formatSalePrice(price: number): string | null {
  if (!Number.isFinite(price) || price < 10000) return null;
  return `$${Math.round(price).toLocaleString("en-AU")}`;
}

export function composeAddress(input: {
  number?: string;
  street?: string;
  suburb: string;
  postcode?: string;
}): { address: string; precision: AddressPrecision; addressNote: string } {
  const usable = (value?: string) => {
    const text = (value ?? "").replace(/\s+/g, " ").trim();
    if (!text || text.toLowerCase() === "null" || text.toLowerCase() === "undefined") return "";
    return text;
  };
  const number = usable(input.number);
  const street = titleCaseAddress(usable(input.street));
  const suburb = titleCaseAddress(input.suburb);
  const postcode = (input.postcode ?? "").trim();
  const place = postcode ? `${suburb} NSW ${postcode}` : `${suburb} NSW`;
  if (number && street && suburb && postcode) {
    return { address: `${number} ${street}, ${place}`, precision: "full", addressNote: "" };
  }
  if (street && suburb) {
    return {
      address: `${street}, ${place}`,
      precision: "street",
      addressNote: "Street only. The source did not publish a house number.",
    };
  }
  return {
    address: place,
    precision: "suburb",
    addressNote: "Suburb only. The source did not publish a street.",
  };
}

export function titleCaseAddress(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b([a-z])/g, letter => letter.toUpperCase())
    .replace(/\s+/g, " ")
    .trim();
}

export function approvalWhy(
  channel: "development application" | "complying development certificate" | "construction certificate",
  dateLabel: string,
  kinds: string[]
): string {
  const detail = kinds
    .map(kind => kind.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(" and ");
  const what = detail ? ` for ${detail}` : "";
  const blob = kinds.join(" ").toLowerCase();
  if (channel === "development application" && blob.includes("demolition")) {
    return `A demolition application was lodged on ${dateLabel}${what}.`;
  }
  if (channel === "development application" && blob.includes("subdivision")) {
    return `A subdivision application was lodged on ${dateLabel}${what}.`;
  }
  if (channel === "complying development certificate") {
    return `A complying development certificate was lodged on ${dateLabel}${what}.`;
  }
  if (channel === "construction certificate") {
    return `A construction certificate was lodged on ${dateLabel}${what}.`;
  }
  return `A development application was lodged on ${dateLabel}${what}.`;
}

export function daWhy(dateLabel: string, kinds: string[]): string {
  return approvalWhy("development application", dateLabel, kinds);
}

export function probateWhy(name: string, suburb: string, dateLabel: string, noticeType: string): string {
  return `A probate notice was published on ${dateLabel} for ${name}, late of ${suburb}. The notice is ${noticeType}. No street was published.`;
}

export function probateScript(name: string, suburb: string, dateLabel: string): string {
  return `Hello. I am from BELeEF. A public probate notice was published on ${dateLabel} for ${name}, late of ${suburb}. No street was published. If a home from this estate may be sold, would you like a short chat?`;
}

export function probateNote(name: string, suburb: string, dateLabel: string): string {
  return `Hello from BELeEF. A public probate notice was published on ${dateLabel} for ${name}, late of ${suburb}. No street was published. If a home from this estate may be sold, your local BELeEF agent can help.`;
}

export function saleWhy(address: string, price: string | null, dateLabel: string): string {
  const money = price ? ` for ${price}` : "";
  return `${address} sold${money} on ${dateLabel}.`;
}

export function daScript(address: string, why: string): string {
  return `Hello. I am from BELeEF. ${why} The address is ${address}. Would you like a short chat about your plans?`;
}

export function saleScript(street: string, why: string): string {
  return `Hello. I am from BELeEF. ${why} I am door knocking ${street} and the adjoining streets. Would you like a short chat about your home?`;
}

export function daNote(address: string, why: string): string {
  return `Hello from BELeEF. ${why} The property is ${address}. Your local BELeEF agent can help if you want to talk.`;
}

export function saleNote(street: string, why: string): string {
  return `Hello from BELeEF. ${why} This note is for homes on ${street} and the adjoining streets. Your local BELeEF agent can help if you want to talk.`;
}
