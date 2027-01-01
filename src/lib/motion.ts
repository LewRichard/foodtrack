// Motion in the app: an on/off preference (which also follows the phone's "reduce motion"),
// numbers that count up, a light tap of haptic feedback, and which decorations suit today.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { isNative } from "./native.ts";

const reduceQuery = () => (typeof window === "undefined" ? undefined : window.matchMedia?.("(prefers-reduced-motion: reduce)"));

function subscribeReduce(cb: () => void) {
  const q = reduceQuery();
  q?.addEventListener?.("change", cb);
  return () => q?.removeEventListener?.("change", cb);
}

/** True when the phone asks for less motion. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReduce, () => Boolean(reduceQuery()?.matches), () => false);
}

/** Sets data-motion on <html> so styles can switch every animation off at once. */
export function applyMotion(on: boolean): void {
  if (typeof document !== "undefined") document.documentElement.dataset.motion = on ? "on" : "off";
}

let motionOn = true;
export function setMotionOn(on: boolean): void {
  motionOn = on;
}

/** Animates from the last shown value (0 the first time) to `target` over `ms`. */
export function useCountUp(target: number, ms = 900): number {
  const [shown, setShown] = useState(motionOn ? 0 : target);
  const from = useRef(motionOn ? 0 : target);
  useEffect(() => {
    if (!motionOn || typeof requestAnimationFrame === "undefined") {
      from.current = target;
      setShown(target);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / ms);
      const eased = 1 - Math.pow(1 - k, 3);
      const v = a + (target - a) * eased;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = target;
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      from.current = target;
    };
  }, [target, ms]);
  return shown;
}

/** A short tap on phones that support it (Android vibration, or the iPhone app's haptics). */
export function haptic(kind: "light" | "success" = "light"): void {
  if (!motionOn) return;
  if (isNative) {
    void import("@capacitor/haptics")
      .then(({ Haptics, ImpactStyle, NotificationType }) =>
        kind === "success" ? Haptics.notification({ type: NotificationType.Success }) : Haptics.impact({ style: ImpactStyle.Light }),
      )
      .catch(() => {});
    return;
  }
  try {
    navigator.vibrate?.(kind === "success" ? [12, 40, 18] : 10);
  } catch {
    // not supported
  }
}

// Lunar New Year (Tết) dates; the decorations show from a week before to a week after.
const TET: Record<number, string> = { 2027: "2027-02-06", 2028: "2028-01-26", 2029: "2029-02-13", 2030: "2030-02-03", 2031: "2031-01-23" };

export type Season = "tet" | "christmas" | null;

/** Festive decorations for the date (YYYY-MM-DD), if any. */
export function seasonFor(date: string): Season {
  const [y, m, d] = date.split("-").map(Number);
  if ((m === 12 && d >= 15 && d <= 26)) return "christmas";
  for (const year of [y, y + 1]) {
    const tet = TET[year];
    if (!tet) continue;
    const diff = (Date.parse(date) - Date.parse(tet)) / 86_400_000;
    if (diff >= -7 && diff <= 7) return "tet";
  }
  return null;
}

export type DayPart = "morning" | "day" | "evening" | "night";

export function dayPart(hour: number): DayPart {
  if (hour >= 5 && hour < 11) return "morning";
  if (hour >= 11 && hour < 17) return "day";
  if (hour >= 17 && hour < 22) return "evening";
  return "night";
}
