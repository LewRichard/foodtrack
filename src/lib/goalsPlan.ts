// The maths behind the Goals page: macro splits, eating-style presets and the weight plan.

import { tdee, type Goals, type Profile } from "../../shared/nutrition.ts";
import { addDays } from "./dates.ts";

/** Share of daily energy from protein, carbs and fat, in whole percent adding up to 100. */
export interface Split {
  protein: number;
  carbs: number;
  fat: number;
}

export const PRESETS = {
  balanced: { protein: 25, carbs: 50, fat: 25 },
  highProtein: { protein: 35, carbs: 40, fat: 25 },
  lowCarb: { protein: 30, carbs: 25, fat: 45 },
  keto: { protein: 20, carbs: 5, fat: 75 },
} as const satisfies Record<string, Split>;
export type PresetId = keyof typeof PRESETS;
export const PRESET_IDS = Object.keys(PRESETS) as PresetId[];

const KCAL = { protein: 4, carbs: 4, fat: 9 };

/** The split that grams of each macro make up (what the current goals amount to). */
export function splitOf(g: Pick<Goals, "protein" | "carbs" | "fat">): Split {
  const p = g.protein * KCAL.protein;
  const c = g.carbs * KCAL.carbs;
  const f = g.fat * KCAL.fat;
  const total = p + c + f;
  if (total <= 0) return { ...PRESETS.balanced };
  const protein = Math.round((p / total) * 100);
  const fat = Math.round((f / total) * 100);
  return { protein, carbs: 100 - protein - fat, fat };
}

/** Grams of each macro for a calorie goal and a split. */
export function gramsFor(calories: number, s: Split): Pick<Goals, "protein" | "carbs" | "fat"> {
  return {
    protein: Math.round((calories * s.protein) / 100 / KCAL.protein),
    carbs: Math.round((calories * s.carbs) / 100 / KCAL.carbs),
    fat: Math.round((calories * s.fat) / 100 / KCAL.fat),
  };
}

/** Which preset a split is, if any (within a point). */
export function presetOf(s: Split): PresetId | null {
  return PRESET_IDS.find((id) => ["protein", "carbs", "fat"].every((k) => Math.abs(PRESETS[id][k as keyof Split] - s[k as keyof Split]) <= 1)) ?? null;
}

/**
 * Moves one of the two dividers on the split bar. Divider 0 sits between protein and carbs,
 * divider 1 between carbs and fat; `at` is its position in percent. Each macro keeps at least `min`.
 */
export function moveDivider(s: Split, divider: 0 | 1, at: number, min = 5): Split {
  const pos = Math.round(at);
  if (divider === 0) {
    const protein = Math.min(Math.max(pos, min), 100 - s.fat - min);
    return { protein, carbs: 100 - protein - s.fat, fat: s.fat };
  }
  const boundary = Math.min(Math.max(pos, s.protein + min), 100 - min);
  return { protein: s.protein, carbs: boundary - s.protein, fat: 100 - boundary };
}

const KCAL_PER_KG = 7700;

/** Expected change in kg per week from eating `calories` a day with this body and activity. */
export function weeklyChange(p: Profile, calories: number): number {
  return ((calories - tdee(p)) * 7) / KCAL_PER_KG;
}

/**
 * When the target weight would be reached eating `calories` a day: a date, "reached", or null when
 * the plan isn't heading there (or would take more than two years).
 */
export function planDate(p: Profile, calories: number, currentKg: number, targetKg: number | null, today: string): string | "reached" | null {
  if (targetKg === null) return null;
  const remaining = targetKg - currentKg;
  if (Math.abs(remaining) < 0.3) return "reached";
  const perWeek = weeklyChange({ ...p, weightKg: currentKg }, calories);
  if (Math.abs(perWeek) < 0.05 || Math.sign(perWeek) !== Math.sign(remaining)) return null;
  const days = Math.ceil((remaining / perWeek) * 7);
  return days > 730 ? null : addDays(today, days);
}
