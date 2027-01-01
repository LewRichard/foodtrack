import { describe, expect, it } from "vitest";
import { gramsFor, moveDivider, planDate, PRESETS, presetOf, splitOf, weeklyChange } from "../src/lib/goalsPlan.ts";
import type { Profile } from "../shared/nutrition.ts";

const linh: Profile = { sex: "female", age: 24, heightCm: 160, weightKg: 56, activity: "light", goal: "lose" };

describe("macro splits", () => {
  it("turns grams into percent of energy and back", () => {
    const s = splitOf({ protein: 135, carbs: 203, fat: 50 });
    expect(s.protein + s.carbs + s.fat).toBe(100);
    expect(s).toEqual({ protein: 30, carbs: 45, fat: 25 });
    expect(gramsFor(1800, s)).toEqual({ protein: 135, carbs: 203, fat: 50 });
  });

  it("recognises presets", () => {
    expect(presetOf(PRESETS.keto)).toBe("keto");
    expect(presetOf({ protein: 36, carbs: 39, fat: 25 })).toBe("highProtein");
    expect(presetOf({ protein: 30, carbs: 45, fat: 25 })).toBeNull();
  });

  it("moves the dividers and keeps every macro at 5% or more", () => {
    const s = { protein: 30, carbs: 45, fat: 25 };
    expect(moveDivider(s, 0, 40)).toEqual({ protein: 40, carbs: 35, fat: 25 });
    expect(moveDivider(s, 0, 90)).toEqual({ protein: 70, carbs: 5, fat: 25 });
    expect(moveDivider(s, 1, 60)).toEqual({ protein: 30, carbs: 30, fat: 40 });
    expect(moveDivider(s, 1, 10)).toEqual({ protein: 30, carbs: 5, fat: 65 });
  });
});

describe("weight plan", () => {
  it("estimates the weekly change and the date the target is reached", () => {
    expect(weeklyChange(linh, 1300)).toBeLessThan(-0.3);
    const date = planDate(linh, 1300, 56, 52, "2027-01-01");
    expect(date).not.toBeNull();
    expect(date! > "2027-02-01" && date! < "2027-12-31").toBe(true);
  });

  it("says when it's reached or when the plan goes the other way", () => {
    expect(planDate(linh, 1300, 52.1, 52, "2027-01-01")).toBe("reached");
    expect(planDate(linh, 2600, 56, 52, "2027-01-01")).toBeNull();
    expect(planDate(linh, 1300, 56, null, "2027-01-01")).toBeNull();
  });
});
