import { describe, expect, it } from "vitest";
import { dayPart, seasonFor } from "../src/lib/motion.ts";

describe("decorations for the day", () => {
  it("shows Tết a week either side of Lunar New Year and Christmas from mid-December", () => {
    expect(seasonFor("2027-02-06")).toBe("tet");
    expect(seasonFor("2027-01-31")).toBe("tet");
    expect(seasonFor("2027-02-14")).toBeNull();
    expect(seasonFor("2026-12-24")).toBe("christmas");
    expect(seasonFor("2026-12-27")).toBeNull();
    expect(seasonFor("2027-07-01")).toBeNull();
  });

  it("splits the day into morning, day, evening and night", () => {
    expect([6, 12, 19, 23, 2].map(dayPart)).toEqual(["morning", "day", "evening", "night", "night"]);
  });
});
