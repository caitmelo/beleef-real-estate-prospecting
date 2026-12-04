import { describe, expect, it } from "vitest";
import { collectStrings, copy, sampleNotes } from "./leadsCopy";

const dash = /[\u002D\u2010\u2011\u2012\u2013\u2014\u2015]/;

describe("interface copy", () => {
  it("does not use hyphens or dashes", () => {
    const strings = [...collectStrings(copy), ...collectStrings(sampleNotes)];
    expect(strings.filter(value => dash.test(value))).toEqual([]);
  });
});
