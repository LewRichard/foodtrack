import { describe, expect, it } from "vitest";
import { burnedByDay, burnedOn, cleanExercises, exerciseKcal, type Exercise } from "../src/lib/exercise.ts";

const ex = (kcal: number, id = String(kcal)): Exercise => ({ id, type: "walk", minutes: 30, intensity: "moderate", kcal, at: 0 });

describe("exercise calories", () => {
  it("uses MET, effort, weight and time, leaving out what you'd burn at rest", () => {
    expect(exerciseKcal("run", 30, "moderate", 60)).toBe(240); // (9 − 1) × 60 × 0.5
    expect(exerciseKcal("run", 30, "hard", 60)).toBe(321); // (11.7 − 1) × 60 × 0.5
    expect(exerciseKcal("walk", 60, "light", 80)).toBe(130); // (2.625 − 1) × 80
    expect(exerciseKcal("yoga", 45, "moderate", undefined)).toBe(94); // 70 kg by default (94.5, just under in floating point)
    expect(exerciseKcal("yoga", 10, "light", 50)).toBe(9);
    expect(exerciseKcal("nope", 60, "moderate", 70)).toBe(210); // unknown counts as "other"
    expect(exerciseKcal("run", -5, "moderate", 70)).toBe(0);
    expect(exerciseKcal("run", 9999, "moderate", 70)).toBe(5600); // capped at 10 hours
  });

  it("adds logged exercises to other active calories for the day", () => {
    const s = { burned: { "2026-12-30": 100, "2026-12-31": 50 }, exercises: { "2026-12-31": [ex(200), ex(120)], "2027-01-01": [ex(90)] } };
    expect(burnedOn(s, "2026-12-31")).toBe(370);
    expect(burnedOn(s, "2027-01-01")).toBe(90);
    expect(burnedOn(s, "2026-12-30")).toBe(100);
    expect(burnedOn({ burned: {} }, "2026-12-30")).toBe(0);
    expect(burnedByDay(s)).toEqual({ "2026-12-30": 100, "2026-12-31": 370, "2027-01-01": 90 });
    expect(burnedByDay(s)).toBe(burnedByDay(s)); // cached
  });

  it("cleans exercises from storage or the cloud", () => {
    expect(
      cleanExercises([
        { id: "a", type: "swim", minutes: 40.4, intensity: "hard", kcal: 410.6, at: 1, name: " x " },
        { id: "b", type: "made-up", minutes: -3, intensity: "crazy", kcal: "lots" },
        { type: "run" },
        "nope",
      ]),
    ).toEqual([
      { id: "a", type: "swim", minutes: 40, intensity: "hard", kcal: 411, at: 1, name: "x" },
      { id: "b", type: "other", minutes: 0, intensity: "moderate", kcal: 0, at: 0 },
    ]);
    expect(cleanExercises(null)).toEqual([]);
  });
});
