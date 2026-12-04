import { describe, expect, it } from "vitest";
import {
  approvalWhy,
  composeAddress,
  daScript,
  daWhy,
  formatIsoDate,
  formatSalePrice,
  probateWhy,
  saleScript,
  saleWhy,
} from "./liveCards";

const dash = /[\u002D\u2010\u2011\u2012\u2013\u2014\u2015]/;

describe("live card sentences", () => {
  it("uses the real date and price without adding a hyphen", () => {
    expect(formatIsoDate("2026-11-28")).toBe("28 November 2026");
    expect(formatSalePrice(1450000)).toBe("$1,450,000");
    const why = daWhy("28 November 2026", ["Dual occupancy"]);
    const sale = saleWhy("12 Smith Street, Parramatta NSW 2150", "$1,450,000", "20 November 2026");
    const lines = [why, sale, daScript("8 Uhrig Road, Lidcombe NSW 2141", why), saleScript("Smith Street", sale)];
    expect(lines.filter(line => dash.test(line))).toEqual([]);
    expect(why).toContain("28 November 2026");
    expect(sale).toContain("$1,450,000");
    const extra = [
      approvalWhy("complying development certificate", "1 October 2026", ["Demolition"]),
      approvalWhy("construction certificate", "1 October 2026", ["Subdivision"]),
      probateWhy("Michele Anne Alderton", "Parramatta", "23 November 2026", "Intended Distribution of an Estate"),
    ];
    expect(extra.filter(line => dash.test(line))).toEqual([]);
    const full = composeAddress({
      number: "4/44",
      street: "THOMAS STREET",
      suburb: "PARRAMATTA",
      postcode: "2150",
    });
    expect(full.precision).toBe("full");
    expect(full.address).toBe("4/44 Thomas Street, Parramatta NSW 2150");
    expect(full.addressNote).toBe("");
    const street = composeAddress({ street: "THOMAS STREET", suburb: "PARRAMATTA", postcode: "2150" });
    expect(street.precision).toBe("street");
    expect(street.addressNote).toContain("Street only");
    const suburb = composeAddress({ suburb: "PARRAMATTA" });
    expect(suburb.precision).toBe("suburb");
    expect(suburb.addressNote).toContain("Suburb only");
  });
});
