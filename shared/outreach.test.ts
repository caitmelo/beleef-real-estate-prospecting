import { describe, expect, it } from "vitest";
import { buildDemoRun } from "./demoRecords";
import { callScript, letterboxNote } from "./outreach";
import { expandSuburbs, leadsForSuburbs, suburbFromQuery, suggestSuburbs } from "./suburbs";

const dash = /[\u002D\u2010\u2011\u2012\u2013\u2014\u2015]/;
const NOW = new Date("2026-12-04T01:00:00.000Z");

describe("suburb search", () => {
  const run = buildDemoRun(NOW, "startup", "run_search");

  it("suggests suburbs as you type and search can use the first match", () => {
    expect(suggestSuburbs("bond")).toContain("Bondi");
    expect(suggestSuburbs("bond")).toContain("Bondi Beach");
    expect(suburbFromQuery("hur")).toBe("Hurstville");
    expect(suburbFromQuery("Hurstville")).toBe("Hurstville");
  });

  it("adds neighbouring suburbs only when asked", () => {
    expect(expandSuburbs(["Hurstville"], false)).toEqual(["Hurstville"]);
    expect(expandSuburbs(["Penshurst"], true)).toContain("Hurstville");
    const nearby = leadsForSuburbs(run.leads, ["Penshurst"], true).map(
      lead => lead.suburb
    );
    expect(nearby).toContain("Hurstville");
    expect(nearby).not.toContain("Bondi");
    const direct = leadsForSuburbs(run.leads, ["Hurstville", "Bondi"], false);
    expect(direct.map(lead => lead.suburb).sort()).toEqual([
      "Bondi",
      "Hurstville",
    ]);
  });
});

describe("scripts", () => {
  it("writes a call script and a letterbox note without hyphens", () => {
    const run = buildDemoRun(NOW, "startup", "run_script");
    const strings = run.leads.flatMap(lead => [
      callScript(lead),
      letterboxNote(lead),
    ]);
    expect(strings.length).toBeGreaterThan(0);
    expect(strings.filter(value => dash.test(value))).toEqual([]);
    expect(strings.every(value => value.includes("fictional sample"))).toBe(
      true
    );
  });
});
