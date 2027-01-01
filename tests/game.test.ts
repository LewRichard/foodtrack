import { describe, expect, it } from "vitest";
import { coinsEarned, dayGame, levelFor, lewStage, nextStageLevel, proteinCombo, totalXp, weekStart, weekXp, XP } from "../src/lib/game.ts";
import type { LogEntry } from "../src/lib/types.ts";
import { ALL_DONE_COINS, challengeReward } from "../src/lib/challenges.ts";

let n = 0;
const e = (date: string, meal: LogEntry["meal"], calories: number, protein: number, healthScore?: number): LogEntry => ({
  id: `e${++n}`, date, meal, name: "x", portion: "1", grams: 100, calories, protein, carbs: 10, fat: 5, fiber: 1, sugar: 1, sodium: 100, confidence: "high", loggedAt: n, source: "manual", healthScore,
});
const goals = { calories: 1800, protein: 100 };

describe("dayGame", () => {
  it("scores meals, healthy meals, protein, water, calories and the chest", () => {
    const day = [e("2026-12-01", "breakfast", 500, 30, 8), e("2026-12-01", "lunch", 700, 40), e("2026-12-01", "dinner", 600, 30, 9)];
    const g = dayGame(day, goals, 8, 0);
    expect(g).toMatchObject({ mainMeals: 3, chest: true, proteinOk: true, waterOk: true, onTarget: true });
    expect(g.xp).toBe(3 * XP.meal + 2 * XP.healthyMeal + XP.protein + XP.water + XP.onTarget + XP.chest);
  });

  it("gives nothing for an empty day and counts exercise against calories", () => {
    expect(dayGame([], goals, 0, 0).xp).toBe(0);
    const heavy = [e("2026-12-01", "lunch", 2200, 20)];
    expect(dayGame(heavy, goals, 0, 0).onTarget).toBe(false);
    expect(dayGame(heavy, goals, 0, 400).onTarget).toBe(true);
  });
});

describe("levels, stages and coins", () => {
  it("needs 100, 125, 150… XP per level", () => {
    expect(levelFor(0)).toEqual({ level: 1, into: 0, need: 100, pct: 0 });
    expect(levelFor(99).level).toBe(1);
    expect(levelFor(100)).toMatchObject({ level: 2, into: 0, need: 125 });
    expect(levelFor(100 + 125 + 60)).toMatchObject({ level: 3, into: 60 });
  });

  it("grows Lew with the level", () => {
    expect([1, 3, 6, 10, 15, 40].map(lewStage)).toEqual([0, 1, 2, 3, 4, 4]);
    expect(nextStageLevel(4)).toBe(6);
    expect(nextStageLevel(20)).toBeNull();
  });

  it("earns coins from chests and levels", () => {
    const s = { entries: ["breakfast", "lunch", "dinner"].map((m) => e("2026-12-01", m as LogEntry["meal"], 100, 5)), goals, water: {}, burned: {} };
    const ch = challengeReward("2026-12-01", { entries: s.entries, goals, water: 0, burned: 0 });
    expect(totalXp(s, "2026-12-01")).toBe(3 * XP.meal + XP.chest + ch.xp);
    expect(coinsEarned(s, "2026-12-01")).toBe(20 + (ch.allDone ? ALL_DONE_COINS : 0));
  });
});

describe("week and combos", () => {
  it("starts weeks on Monday and only counts this week", () => {
    expect(weekStart("2026-12-03")).toBe("2026-11-30"); // a Thursday
    expect(weekStart("2026-11-30")).toBe("2026-11-30");
    expect(weekStart("2026-12-06")).toBe("2026-11-30"); // Sunday
    const s = { entries: [e("2026-11-29", "lunch", 100, 5), e("2026-12-01", "lunch", 100, 5)], goals, water: {}, burned: {} };
    expect(weekXp(s, "2026-12-03")).toBe(XP.meal);
  });

  it("counts protein days in a row, forgiving an unfinished today", () => {
    const s = { entries: [e("2026-12-01", "lunch", 900, 100), e("2026-12-02", "lunch", 900, 100), e("2026-12-03", "lunch", 300, 10)], goals, water: {}, burned: {} };
    expect(proteinCombo(s, "2026-12-03")).toBe(2);
    expect(proteinCombo(s, "2026-12-02")).toBe(2);
  });
});

import { weeksBetween } from "../src/components/WeekStrip.tsx";

describe("weeksBetween", () => {
  it("lists Mondays from the first day's week to this week", () => {
    expect(weeksBetween("2026-12-17", "2027-01-01")).toEqual(["2026-12-14", "2026-12-21", "2026-12-28"]);
    expect(weeksBetween("2027-01-01", "2027-01-01")).toEqual(["2026-12-28"]);
  });

  it("caps how far back it goes", () => {
    expect(weeksBetween("1990-01-01", "2027-01-01")).toHaveLength(520);
  });
});

import { progressAt } from "../src/components/Camera.tsx";

describe("camera progress", () => {
  it("moves quickly at first, then slows and never reaches the end on its own", () => {
    expect(progressAt(0)).toBe(0);
    expect(progressAt(2500)).toBeGreaterThan(0.35);
    expect(progressAt(60000)).toBeLessThan(0.95);
    expect(progressAt(3000)).toBeGreaterThan(progressAt(1000));
  });
});
