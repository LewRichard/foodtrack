import { useEffect, useRef, useState, type ReactNode } from "react";
import { useI18n, type MessageKey } from "../i18n/index.ts";
import { todayKey } from "../lib/dates.ts";
import { lewMood, type DayFacts } from "../lib/lewMood.ts";
import { Icon } from "./Icon.tsx";
import { Lew, type LewPose } from "./Lew.tsx";
import { haptic } from "../lib/motion.ts";

const TAP_LINES: MessageKey[] = ["bino.tap1", "bino.tap2", "bino.tap3", "bino.tap4", "bino.tap5", "bino.tap6"];

/** True late at night, when Bino dozes off. */
export function sleepyHour(hour = new Date().getHours()): boolean {
  return hour >= 23 || hour < 5;
}

/**
 * Bino you can tap: hops, gives a little buzz and says something. `onLine` receives the line
 * (or null when it fades) so the parent can show it in its own bubble.
 */
export function TapBino({ pose, size, outfit, onLine, className = "" }: { pose: LewPose; size: number; outfit?: string | null; onLine?: (line: string | null) => void; className?: string }) {
  const { t } = useI18n();
  const [hop, setHop] = useState(0);
  const last = useRef(-1);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  function tap() {
    let i = Math.floor(Math.random() * TAP_LINES.length);
    if (i === last.current) i = (i + 1) % TAP_LINES.length;
    last.current = i;
    setHop((n) => n + 1);
    haptic();
    onLine?.(t(TAP_LINES[i]));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onLine?.(null), 2800);
  }
  return (
    <button className={`lew-tap ${className}`} onClick={tap} aria-label={t("bino.tapLabel")}>
      <span key={hop} className={hop ? "lew-hop" : ""}>
        <Lew pose={pose} size={size} outfit={outfit} />
      </span>
    </button>
  );
}

/** Bino with a speech bubble: used for empty screens and Bino's reactions on the Diary. */
export function LewCard({
  pose = "wave",
  title,
  text,
  actions,
  onClose,
  className = "",
}: {
  pose?: LewPose;
  title?: string;
  text: string;
  actions?: ReactNode;
  onClose?: () => void;
  className?: string;
}) {
  const { t } = useI18n();
  const [line, setLine] = useState<string | null>(null);
  return (
    <section className={`lew-card ${className}`}>
      <TapBino pose={sleepyHour() && pose !== "cheer" ? "sleep" : pose} size={64} onLine={setLine} />
      <div className="lew-card-bubble">
        {onClose && (
          <button className="lew-card-close" onClick={onClose} aria-label={t("common.close")}>
            <Icon name="x" size={14} />
          </button>
        )}
        {title && <strong className="lew-card-title">{title}</strong>}
        <p key={line ?? "text"} className={line ? "lew-said" : ""}>
          {line ?? text}
        </p>
        {actions && <div className="lew-card-actions">{actions}</div>}
      </div>
    </section>
  );
}

// ---- Bino's reaction to today on the Diary --------------------------------------------------------

const DISMISS_KEY = "foodtrack:lewDismissed";

function dismissed(): string {
  try {
    return localStorage.getItem(DISMISS_KEY) ?? "";
  } catch {
    return "";
  }
}

/** Bino's one-line take on the day so far, with a shortcut when one helps. Hidden for the day once closed. */
export function LewToday({ facts, onScan, onCoach }: { facts: DayFacts; onScan: () => void; onCoach: () => void }) {
  const { t, num } = useI18n();
  const [hidden, setHidden] = useState(dismissed);
  const mood = lewMood(facts);
  if (!mood) return null;
  const key = `${todayKey()}:${mood.id}`;
  if (hidden === key) return null;
  const vars = Object.fromEntries(Object.entries(mood.vars).map(([k, v]) => [k, num(v)]));
  return (
    <LewCard
      className="lew-today"
      pose={mood.pose}
      text={t(`lew.mood.${mood.id}` as MessageKey, vars)}
      onClose={() => {
        try {
          localStorage.setItem(DISMISS_KEY, key);
        } catch {
          // not remembered
        }
        setHidden(key);
      }}
      actions={
        mood.action === "scan" ? (
          <button className="btn small-btn primary" onClick={onScan}>
            <Icon name="camera" size={16} /> {t("lew.action.scan")}
          </button>
        ) : mood.action === "coach" ? (
          <button className="btn small-btn" onClick={onCoach}>
            <Icon name="message" size={16} /> {t("lew.action.coach")}
          </button>
        ) : undefined
      }
    />
  );
}
