// Exercise logging: calories burned are estimated from each activity's MET (the Compendium of
// Physical Activities), your weight and how long and how hard you went.
//
//   kcal = (MET × intensity − 1) × weight kg × hours
//
// The "− 1" leaves out what your body burns at rest anyway, which your calorie goal already counts.

export type Intensity = "light" | "moderate" | "hard";

export const ACTIVITIES = [
  { id: "walk", emoji: "🚶", met: 3.5 },
  { id: "run", emoji: "🏃", met: 9 },
  { id: "cycle", emoji: "🚴", met: 7 },
  { id: "gym", emoji: "🏋️", met: 5 },
  { id: "swim", emoji: "🏊", met: 7 },
  { id: "hiit", emoji: "🔥", met: 8 },
  { id: "yoga", emoji: "🧘", met: 2.8 },
  { id: "football", emoji: "⚽", met: 7 },
  { id: "badminton", emoji: "🏸", met: 5.5 },
  { id: "basketball", emoji: "🏀", met: 6.5 },
  { id: "tennis", emoji: "🎾", met: 7.3 },
  { id: "pickleball", emoji: "🏓", met: 4.5 },
  { id: "volleyball", emoji: "🏐", met: 4 },
  { id: "dance", emoji: "💃", met: 5.5 },
  { id: "jumprope", emoji: "🪢", met: 11 },
  { id: "hike", emoji: "🥾", met: 6 },
  { id: "boxing", emoji: "🥊", met: 7.8 },
  { id: "pilates", emoji: "🤸", met: 3 },
  { id: "stairs", emoji: "🪜", met: 8 },
  { id: "other", emoji: "⭐", met: 4 },
] as const;

export type ActivityId = (typeof ACTIVITIES)[number]["id"];

export const INTENSITY: Record<Intensity, number> = { light: 0.75, moderate: 1, hard: 1.3 };
export const DEFAULT_WEIGHT_KG = 70;
const MAX_MINUTES = 600;

export interface Exercise {
  id: string;
  type: ActivityId;
  minutes: number;
  intensity: Intensity;
  kcal: number;
  /** When the person typed in the calories themselves (e.g. from a watch). */
  manual?: boolean;
  /** Their own name for "other". */
  name?: string;
  at: number; // epoch ms when logged
}

export function activity(id: string) {
  return ACTIVITIES.find((a) => a.id === id) ?? ACTIVITIES[ACTIVITIES.length - 1];
}

/** Estimated calories burned, rounded to a whole number (never negative). */
export function exerciseKcal(type: string, minutes: number, intensity: Intensity, weightKg: number | undefined): number {
  const kg = weightKg && weightKg >= 20 && weightKg <= 400 ? weightKg : DEFAULT_WEIGHT_KG;
  const mins = Math.min(MAX_MINUTES, Math.max(0, minutes || 0));
  const met = activity(type).met * INTENSITY[intensity];
  return Math.max(0, Math.round((met - 1) * kg * (mins / 60)));
}

export const sumExercise = (list: readonly Exercise[] | undefined) => (list ?? []).reduce((s, e) => s + e.kcal, 0);

/** An exercise from storage or the cloud, cleaned up (null when unusable). */
export function cleanExercise(value: unknown): Exercise | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== "string" || !v.id) return null;
  const type = activity(String(v.type)).id;
  const intensity: Intensity = v.intensity === "light" || v.intensity === "hard" ? v.intensity : "moderate";
  const minutes = Math.min(MAX_MINUTES, Math.max(0, Math.round(Number(v.minutes) || 0)));
  const kcal = Math.min(10000, Math.max(0, Math.round(Number(v.kcal) || 0)));
  const out: Exercise = { id: v.id.slice(0, 64), type, minutes, intensity, kcal, at: Number(v.at) || 0 };
  if (v.manual === true) out.manual = true;
  if (typeof v.name === "string" && v.name.trim()) out.name = v.name.trim().slice(0, 40);
  return out;
}

export function cleanExercises(value: unknown): Exercise[] {
  return Array.isArray(value) ? value.slice(0, 50).map(cleanExercise).filter((e): e is Exercise => e !== null) : [];
}

// ---- Calories burned in a day ------------------------------------------------------------------------------

interface BurnSource {
  burned: Readonly<Record<string, number>>; // other active calories (Apple Health or typed in)
  exercises?: Readonly<Record<string, readonly Exercise[]>>;
}

/** Everything burned that day: logged exercises plus other active calories. */
export function burnedOn(s: BurnSource, date: string): number {
  return (s.burned[date] ?? 0) + sumExercise(s.exercises?.[date]);
}

const cache = new WeakMap<object, { exercises: unknown; value: Record<string, number> }>();

/** burnedOn for every day, as one map (cached, so it's cheap to call on every render). */
export function burnedByDay(s: BurnSource): Record<string, number> {
  const hit = cache.get(s.burned);
  if (hit && hit.exercises === s.exercises) return hit.value;
  const value: Record<string, number> = { ...s.burned };
  for (const [date, list] of Object.entries(s.exercises ?? {})) value[date] = (value[date] ?? 0) + sumExercise(list);
  cache.set(s.burned, { exercises: s.exercises, value });
  return value;
}
