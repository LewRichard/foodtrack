// Bino's daily challenges: three a day (one easy, one medium, one hard), the same for everyone on
// a given date, scored straight from the diary so progress needs no extra taps and follows the account.

import { sumNutrients, type Goals } from "../../shared/nutrition.ts";
import type { LogEntry } from "./types.ts";

export type ChallengeId =
  | "breakfast"
  | "photo"
  | "fiveItems"
  | "water"
  | "allMeals"
  | "healthyMeal"
  | "fiber"
  | "protein"
  | "onTarget"
  | "lowSugar"
  | "lowSodium";

export interface DayData {
  entries: readonly LogEntry[];
  goals: Pick<Goals, "calories" | "protein"> & Partial<Goals>;
  water: number;
  burned: number;
}

export interface ChallengeState {
  id: ChallengeId;
  tier: 1 | 2 | 3;
  xp: number;
  value: number; // progress so far
  target: number; // what completes it
  done: boolean;
  limit: boolean; // a "stay under" challenge: judged once at least two main meals are logged
}

const TIERS: Record<1 | 2 | 3, ChallengeId[]> = {
  1: ["breakfast", "photo", "fiveItems"],
  2: ["water", "allMeals", "healthyMeal", "fiber"],
  3: ["protein", "onTarget", "lowSugar", "lowSodium"],
};
const XP_BY_TIER = { 1: 10, 2: 20, 3: 30 } as const;
export const ALL_DONE_COINS = 15;

/** A small, stable hash of the date so everyone gets the same challenges on the same day. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Today's three challenges, easy to hard. */
export function challengesFor(date: string): ChallengeId[] {
  const h = hash(date);
  return ([1, 2, 3] as const).map((tier, i) => TIERS[tier][(h >>> (i * 5)) % TIERS[tier].length]);
}

const mainMealsLogged = (entries: readonly LogEntry[]) => new Set(entries.filter((e) => e.meal !== "snack").map((e) => e.meal)).size;

function score(id: ChallengeId, d: DayData): Pick<ChallengeState, "value" | "target" | "done" | "limit"> {
  const total = sumNutrients(d.entries);
  const main = mainMealsLogged(d.entries);
  const ratio = (value: number, target: number) => ({ value, target, done: target > 0 && value >= target, limit: false });
  const under = (value: number, max: number) => ({ value, target: max, done: main >= 2 && value <= max, limit: true });
  switch (id) {
    case "breakfast":
      return ratio(d.entries.some((e) => e.meal === "breakfast") ? 1 : 0, 1);
    case "photo":
      return ratio(d.entries.some((e) => e.source === "scan") ? 1 : 0, 1);
    case "fiveItems":
      return ratio(d.entries.length, 5);
    case "water":
      return ratio(d.water, 8);
    case "allMeals":
      return ratio(main, 3);
    case "healthyMeal":
      return ratio(d.entries.some((e) => (e.healthScore ?? 0) >= 8) ? 1 : 0, 1);
    case "fiber":
      return ratio(Math.round(total.fiber), Math.max(15, Math.round((d.goals.fiber ?? 25) * 0.8)));
    case "protein":
      return ratio(Math.round(total.protein), Math.round(d.goals.protein * 0.9));
    case "onTarget": {
      const eaten = total.calories - d.burned;
      const ok = d.entries.length > 0 && eaten >= d.goals.calories * 0.9 && eaten <= d.goals.calories * 1.1;
      return { value: Math.round(Math.max(0, eaten)), target: d.goals.calories, done: ok && main >= 2, limit: false };
    }
    case "lowSugar":
      return under(Math.round(total.sugar), d.goals.sugar ?? 50);
    case "lowSodium":
      return under(Math.round(total.sodium), d.goals.sodium ?? 2300);
  }
}

/** The day's challenges with progress. */
export function evaluateChallenges(date: string, d: DayData): ChallengeState[] {
  return challengesFor(date).map((id, i) => {
    const tier = (i + 1) as 1 | 2 | 3;
    return { id, tier, xp: XP_BY_TIER[tier], ...score(id, d) };
  });
}

/** XP the day's finished challenges are worth, and whether all three are done. */
export function challengeReward(date: string, d: DayData): { xp: number; allDone: boolean } {
  const list = evaluateChallenges(date, d);
  return { xp: list.filter((c) => c.done).reduce((n, c) => n + c.xp, 0), allDone: list.every((c) => c.done) };
}
