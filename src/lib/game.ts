// The game layer: XP, levels, coins, Bino's growth and the weekly race. Everything is worked out
// from the diary itself (meals, water, goals), so it follows the account to every device and
// can't drift out of step. Only coins spent on Bino's outfits are stored separately.

import { sumNutrients, type Goals } from "../../shared/nutrition.ts";
import { addDays, todayKey } from "./dates.ts";
import { MEAL_TYPES, type LogEntry, type MealType } from "./types.ts";
import { ALL_DONE_COINS, challengeReward } from "./challenges.ts";

export const XP = {
  meal: 10, // each meal slot logged (breakfast, lunch, dinner, snack)
  healthyMeal: 5, // a logged meal whose health score is 8 or more
  protein: 20, // protein goal reached (90%+)
  water: 10, // 8 glasses
  onTarget: 20, // calories within 90–110% of the goal
  chest: 15, // breakfast, lunch and dinner all logged
} as const;

export const CHEST_COINS = 20;
export const LEVEL_COINS = 10;
export const WATER_GOAL = 8;
const MAIN_MEALS: MealType[] = ["breakfast", "lunch", "dinner"];

export interface DayGame {
  xp: number;
  meals: Record<MealType, boolean>;
  mainMeals: number; // how many of breakfast, lunch, dinner are logged
  chest: boolean;
  proteinOk: boolean;
  waterOk: boolean;
  onTarget: boolean;
  challengeXp: number; // from the day's challenges (when the date is known)
  challengesDone: boolean; // all three of the day's challenges finished
}

export interface GameInput {
  entries: readonly LogEntry[];
  goals: Pick<Goals, "calories" | "protein"> & Partial<Goals>;
  water: Readonly<Record<string, number>>;
  burned: Readonly<Record<string, number>>;
}

/** What one day earned. With the date, the day's challenges count too. */
export function dayGame(entries: readonly LogEntry[], goals: GameInput["goals"], water = 0, burned = 0, date?: string): DayGame {
  const meals = Object.fromEntries(MEAL_TYPES.map((m) => [m, entries.some((e) => e.meal === m)])) as Record<MealType, boolean>;
  const total = sumNutrients(entries);
  const eaten = total.calories - burned;
  const mainMeals = MAIN_MEALS.filter((m) => meals[m]).length;
  const chest = mainMeals === 3;
  const proteinOk = entries.length > 0 && goals.protein > 0 && total.protein >= goals.protein * 0.9;
  const waterOk = water >= WATER_GOAL;
  const onTarget = entries.length > 0 && goals.calories > 0 && eaten >= goals.calories * 0.9 && eaten <= goals.calories * 1.1;
  const healthy = MEAL_TYPES.filter((m) => entries.some((e) => e.meal === m && (e.healthScore ?? 0) >= 8)).length;
  const xp =
    MEAL_TYPES.filter((m) => meals[m]).length * XP.meal +
    healthy * XP.healthyMeal +
    (proteinOk ? XP.protein : 0) +
    (waterOk ? XP.water : 0) +
    (onTarget ? XP.onTarget : 0) +
    (chest ? XP.chest : 0);
  const challenges = date ? challengeReward(date, { entries, goals, water, burned }) : { xp: 0, allDone: false };
  return { xp: xp + challenges.xp, meals, mainMeals, chest, proteinOk, waterOk, onTarget, challengeXp: challenges.xp, challengesDone: challenges.allDone };
}

function byDate(entries: readonly LogEntry[]): Map<string, LogEntry[]> {
  const map = new Map<string, LogEntry[]>();
  for (const e of entries) {
    const list = map.get(e.date);
    if (list) list.push(e);
    else map.set(e.date, [e]);
  }
  return map;
}

function days(s: GameInput, upTo = todayKey()): string[] {
  const set = new Set<string>([...s.entries.map((e) => e.date), ...Object.keys(s.water)]);
  return [...set].filter((d) => d <= upTo).sort();
}

/** Every day's result, oldest first. */
export function allDays(s: GameInput, upTo = todayKey()): { date: string; game: DayGame }[] {
  const grouped = byDate(s.entries);
  return days(s, upTo).map((date) => ({ date, game: dayGame(grouped.get(date) ?? [], s.goals, s.water[date] ?? 0, s.burned[date] ?? 0, date) }));
}

export function totalXp(s: GameInput, upTo = todayKey()): number {
  return allDays(s, upTo).reduce((n, d) => n + d.game.xp, 0);
}

/** XP needed to go from `level` to the next one: 100, 125, 150… */
export function xpForLevel(level: number): number {
  return 100 + 25 * (level - 1);
}

export interface LevelInfo {
  level: number;
  into: number; // XP gained in this level
  need: number; // XP this level takes
  pct: number; // 0–100
}

export function levelFor(xp: number): LevelInfo {
  let level = 1;
  let rest = Math.max(0, Math.floor(xp));
  while (rest >= xpForLevel(level)) {
    rest -= xpForLevel(level);
    level++;
  }
  const need = xpForLevel(level);
  return { level, into: rest, need, pct: Math.round((rest / need) * 100) };
}

/** Bino grows with your level: seed, sprout, sapling, leafy, in bloom. */
export const LEW_STAGES = ["seed", "sprout", "sapling", "leafy", "bloom"] as const;
export type LewStage = (typeof LEW_STAGES)[number];
const STAGE_FROM = [1, 3, 6, 10, 15]; // level each stage starts at

export function lewStage(level: number): number {
  let stage = 0;
  STAGE_FROM.forEach((from, i) => {
    if (level >= from) stage = i;
  });
  return stage;
}

/** Level at which the next stage starts, or null in bloom. */
export function nextStageLevel(level: number): number | null {
  return STAGE_FROM.find((from) => from > level) ?? null;
}

export function coinsEarned(s: GameInput, upTo = todayKey()): number {
  const days = allDays(s, upTo);
  const chests = days.filter((d) => d.game.chest).length;
  const challenges = days.filter((d) => d.game.challengesDone).length;
  return chests * CHEST_COINS + challenges * ALL_DONE_COINS + (levelFor(totalXp(s, upTo)).level - 1) * LEVEL_COINS;
}

/** Monday of the week that contains `day`. */
export function weekStart(day = todayKey()): string {
  const [y, m, d] = day.split("-").map(Number);
  const weekday = (new Date(y, m - 1, d).getDay() + 6) % 7; // Monday = 0
  return addDays(day, -weekday);
}

export function weekXp(s: GameInput, today = todayKey()): number {
  const from = weekStart(today);
  return allDays(s, today)
    .filter((d) => d.date >= from)
    .reduce((n, d) => n + d.game.xp, 0);
}

/** Days in a row (ending today, or yesterday if today isn't done yet) that reached the protein goal. */
export function proteinCombo(s: GameInput, today = todayKey()): number {
  const grouped = byDate(s.entries);
  const ok = (d: string) => dayGame(grouped.get(d) ?? [], s.goals, s.water[d] ?? 0, s.burned[d] ?? 0).proteinOk;
  let day = ok(today) ? today : addDays(today, -1);
  let n = 0;
  while (ok(day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}

// ---- Bino's outfits, bought with coins -------------------------------------------------------------

export const OUTFITS = [
  { id: "hat", price: 60 }, // conical hat
  { id: "beanie", price: 80 },
  { id: "bow", price: 100 },
  { id: "glasses", price: 120 },
  { id: "crown", price: 300 },
] as const;
export type OutfitId = (typeof OUTFITS)[number]["id"];

export function isOutfit(id: unknown): id is OutfitId {
  return OUTFITS.some((o) => o.id === id);
}
