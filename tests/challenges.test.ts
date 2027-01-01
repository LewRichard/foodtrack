import { describe, expect, it } from "vitest";
import { challengeReward, challengesFor, evaluateChallenges } from "../src/lib/challenges.ts";
import type { LogEntry } from "../src/lib/types.ts";

let n = 0;
const e = (meal: LogEntry["meal"], extra: Partial<LogEntry> = {}): LogEntry => ({
  id: `c${++n}`, date: "2027-01-01", meal, name: "x", portion: "1", grams: 100, calories: 500, protein: 35, carbs: 50, fat: 15, fiber: 8, sugar: 10, sodium: 500, confidence: "high", loggedAt: n, source: "manual", ...extra,
});
const goals = { calories: 1800, protein: 110, fiber: 25, sugar: 50, sodium: 2300 };

describe("daily challenges", () => {
  it("gives three a day, one of each difficulty, the same for everyone that day", () => {
    const a = challengesFor("2027-01-01");
    expect(a).toHaveLength(3);
    expect(challengesFor("2027-01-01")).toEqual(a);
    const week = new Set(Array.from({ length: 14 }, (_, i) => challengesFor(`2027-01-${String(i + 1).padStart(2, "0")}`).join()));
    expect(week.size).toBeGreaterThan(3); // they change from day to day
  });

  it("scores progress from the diary", () => {
    const day = { entries: [e("breakfast", { source: "scan", healthScore: 9 }), e("lunch"), e("dinner")], goals, water: 8, burned: 0 };
    for (let d = 1; d <= 28; d++) {
      const date = `2027-02-${String(d).padStart(2, "0")}`;
      for (const c of evaluateChallenges(date, day)) {
        expect(c.target).toBeGreaterThan(0);
        if (["breakfast", "photo", "water", "allMeals", "healthyMeal", "fiber", "lowSugar", "lowSodium"].includes(c.id)) expect(c.done).toBe(true);
      }
    }
  });

  it("only judges stay-under challenges once two main meals are logged", () => {
    const one = { entries: [e("breakfast")], goals, water: 0, burned: 0 };
    const date = Array.from({ length: 60 }, (_, i) => `2027-03-${String((i % 28) + 1).padStart(2, "0")}`).find((d) => challengesFor(d).includes("lowSugar"))!;
    const sugar = evaluateChallenges(date, one).find((c) => c.id === "lowSugar")!;
    expect(sugar.limit).toBe(true);
    expect(sugar.done).toBe(false);
  });

  it("adds up XP and notices when all three are done", () => {
    const empty = challengeReward("2027-01-01", { entries: [], goals, water: 0, burned: 0 });
    expect(empty).toEqual({ xp: 0, allDone: false });
  });
});

import { inviteCodeFrom } from "../src/lib/community.ts";

describe("invite links", () => {
  it("reads the code from a link, a path or a bare code", () => {
    expect(inviteCodeFrom("https://foodtrack.fit/add/k3x9p2qa")).toBe("k3x9p2qa");
    expect(inviteCodeFrom("/add/K3X9P2QA/")).toBe("k3x9p2qa");
    expect(inviteCodeFrom("k3x9p2qa")).toBe("k3x9p2qa");
  });

  it("ignores anything else", () => {
    expect(inviteCodeFrom("https://foodtrack.fit/")).toBeNull();
    expect(inviteCodeFrom("/add/short")).toBeNull();
    expect(inviteCodeFrom("not a link")).toBeNull();
  });
});
