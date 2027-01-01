import { useMemo, useState } from "react";
import { useI18n } from "../i18n/index.ts";
import {
  ACTIVITIES,
  activity,
  DEFAULT_WEIGHT_KG,
  exerciseKcal,
  sumExercise,
  type ActivityId,
  type Exercise,
  type Intensity,
} from "../lib/exercise.ts";
import { APPLE_HEALTH_ENABLED } from "../lib/health.ts";
import { haptic } from "../lib/motion.ts";
import { actions, latestWeight, newId, useAppState } from "../lib/store.ts";
import { Icon } from "./Icon.tsx";
import Sheet from "./Sheet.tsx";
import { TileIcon } from "./TileIcon.tsx";

// Logging workouts on the Diary: a card listing the day's exercises, and a sheet to add one with the
// calories burned worked out from the activity, time, effort and your weight.

const MINUTE_CHIPS = [15, 30, 45, 60, 90];
const INTENSITIES: Intensity[] = ["light", "moderate", "hard"];

/** The name shown for an exercise (its own name for "other"). */
export function useExerciseName() {
  const { t } = useI18n();
  return (e: Pick<Exercise, "type" | "name">) => (e.type === "other" && e.name ? e.name : t(`exercise.a.${e.type}`));
}

/** The Diary card: today's workouts, and the other active calories (Apple Health or typed in). */
export function ExerciseCard({ date, onEditOther }: { date: string; onEditOther: () => void }) {
  const { t, num } = useI18n();
  const state = useAppState();
  const nameOf = useExerciseName();
  const [adding, setAdding] = useState(false);
  const list = state.exercises[date] ?? [];
  const other = state.burned[date] ?? 0;
  const total = sumExercise(list) + other;

  return (
    <section className="card meal exercise-card">
      <div className="meal-head">
        <span className="tile tile-exercise" aria-hidden="true">
          <TileIcon kind="exercise" />
        </span>
        <div className="meal-title">
          <h3>{t("exercise.title")}</h3>
          <span className="muted">{total > 0 ? t("exercise.summary", { kcal: num(total) }) : t("exercise.none")}</span>
        </div>
        <button className="plus-btn" onClick={() => setAdding(true)} aria-label={t("exercise.add")}>
          <Icon name="plus" size={18} strokeWidth={2} />
        </button>
      </div>
      {list.map((e) => (
        <div key={e.id} className="entry ex-entry">
          <span className="ex-emoji" aria-hidden="true">
            {activity(e.type).emoji}
          </span>
          <span className="entry-main">
            <span className="entry-name">{nameOf(e)}</span>
            <span className="muted small">
              {e.manual ? t("exercise.minutesOnly", { n: num(e.minutes) }) : t("exercise.minutesAt", { n: num(e.minutes), level: t(`exercise.${e.intensity}`) })}
            </span>
          </span>
          <span className="entry-kcal">{num(e.kcal)}</span>
          <button
            className="ex-remove"
            onClick={() => {
              haptic();
              actions.removeExercise(date, e.id);
            }}
            aria-label={t("exercise.remove", { name: nameOf(e) })}
          >
            <Icon name="x" size={16} strokeWidth={2.6} />
          </button>
        </div>
      ))}
      {(other > 0 || list.length === 0) && (
        <button className="entry ex-other" onClick={onEditOther}>
          <span className="ex-emoji" aria-hidden="true">
            <Icon name="flame" size={20} strokeWidth={2.4} />
          </span>
          <span className="entry-main">
            <span className="entry-name">{t("exercise.other")}</span>
            <span className="muted small">{t("exercise.otherHint")}</span>
          </span>
          <span className="entry-kcal">{other > 0 ? num(other) : <Icon name="pen" size={16} />}</span>
        </button>
      )}
      {adding && <AddExercise date={date} onClose={() => setAdding(false)} />}
    </section>
  );
}

export function AddExercise({ date, onClose }: { date: string; onClose: () => void }) {
  const { t, num } = useI18n();
  const state = useAppState();
  const nameOf = useExerciseName();
  const [type, setType] = useState<ActivityId | null>(null);
  const [minutes, setMinutes] = useState(30);
  const [intensity, setIntensity] = useState<Intensity>("moderate");
  const [name, setName] = useState("");
  const [manual, setManual] = useState(false);
  const [manualKcal, setManualKcal] = useState("");

  const weight = latestWeight(state.weights)?.kg ?? state.profile?.weightKg;
  const estimate = type ? exerciseKcal(type, minutes, intensity, weight) : 0;
  const kcal = manual ? Math.max(0, Math.min(10000, Math.round(Number(manualKcal) || 0))) : estimate;

  // The last few different workouts, to log again in one tap.
  const recent = useMemo(() => {
    const all = Object.values(state.exercises)
      .flat()
      .sort((a, b) => b.at - a.at);
    const seen = new Set<string>();
    const out: Exercise[] = [];
    for (const e of all) {
      const key = `${e.type}:${e.name ?? ""}:${e.minutes}:${e.intensity}`;
      if (seen.has(key) || e.manual) continue;
      seen.add(key);
      out.push(e);
      if (out.length === 3) break;
    }
    return out;
  }, [state.exercises]);

  function save(e: Omit<Exercise, "id" | "at">) {
    actions.addExercise(date, { ...e, id: newId(), at: Date.now() });
    haptic();
    onClose();
  }

  if (!type) {
    return (
      <Sheet title={t("exercise.pick")} onClose={onClose}>
        {recent.length > 0 && (
          <div className="stack tight">
            <span className="label">{t("exercise.recent")}</span>
            <div className="ex-recent">
              {recent.map((e) => {
                const k = exerciseKcal(e.type, e.minutes, e.intensity, weight);
                return (
                  <button
                    key={e.id}
                    className="chip-btn"
                    onClick={() => save({ type: e.type, minutes: e.minutes, intensity: e.intensity, kcal: k, ...(e.name ? { name: e.name } : {}) })}
                  >
                    {activity(e.type).emoji} {nameOf(e)} · {t("exercise.minutesOnly", { n: num(e.minutes) })} · {num(k)} kcal
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div className="ex-grid">
          {ACTIVITIES.map((a) => (
            <button key={a.id} className="ex-tile" onClick={() => setType(a.id)}>
              <span aria-hidden="true">{a.emoji}</span>
              <small>{t(`exercise.a.${a.id}`)}</small>
            </button>
          ))}
        </div>
      </Sheet>
    );
  }

  const a = activity(type);
  return (
    <Sheet title={t("exercise.add")} onClose={onClose}>
      <div className="ex-picked">
        <span className="ex-big" aria-hidden="true">
          {a.emoji}
        </span>
        {type === "other" ? (
          <input value={name} maxLength={40} placeholder={t("exercise.otherName")} onChange={(e) => setName(e.target.value)} autoFocus />
        ) : (
          <strong>{t(`exercise.a.${type}`)}</strong>
        )}
        <button className="link small" onClick={() => setType(null)}>
          {t("exercise.change")}
        </button>
      </div>

      <div className="stack tight">
        <span className="label">{t("exercise.minutes")}</span>
        <div className="ex-minutes">
          <button className="plus-btn ghost" onClick={() => setMinutes((m) => Math.max(5, m - 5))} aria-label="−5">
            <Icon name="minus" size={18} strokeWidth={2.4} />
          </button>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={600}
            value={minutes || ""}
            onChange={(e) => setMinutes(Math.min(600, Math.max(0, Math.round(Number(e.target.value) || 0))))}
            aria-label={t("exercise.minutes")}
          />
          <button className="plus-btn ghost" onClick={() => setMinutes((m) => Math.min(600, m + 5))} aria-label="+5">
            <Icon name="plus" size={18} strokeWidth={2.4} />
          </button>
        </div>
        <div className="ex-chips">
          {MINUTE_CHIPS.map((m) => (
            <button key={m} className={`chip-btn ${minutes === m ? "active" : ""}`} onClick={() => setMinutes(m)}>
              {t("exercise.minutesOnly", { n: m })}
            </button>
          ))}
        </div>
      </div>

      {!manual && (
        <div className="stack tight">
          <span className="label">{t("exercise.intensity")}</span>
          <div className="ex-levels" role="radiogroup" aria-label={t("exercise.intensity")}>
            {INTENSITIES.map((level) => (
              <button key={level} role="radio" aria-checked={intensity === level} className={intensity === level ? "active" : ""} onClick={() => setIntensity(level)}>
                <b>{t(`exercise.${level}`)}</b>
                <small>{t(`exercise.${level}Hint`)}</small>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="ex-result">
        <Icon name="flame" size={28} strokeWidth={2.4} />
        {manual ? (
          <input
            type="number"
            inputMode="numeric"
            min={0}
            value={manualKcal}
            placeholder={String(estimate)}
            onChange={(e) => setManualKcal(e.target.value)}
            aria-label={t("exercise.manualLabel")}
            autoFocus
          />
        ) : (
          <strong>{t("exercise.estimate", { kcal: num(estimate) })}</strong>
        )}
        <span className="muted small">
          {manual ? t("exercise.manualHint") : weight ? t("exercise.basedOn", { kg: num(weight, 1) }) : t("exercise.defaultWeight", { kg: DEFAULT_WEIGHT_KG })}
        </span>
        <button className="link small" onClick={() => setManual(!manual)}>
          {manual ? t("exercise.useEstimate") : t("exercise.manual")}
        </button>
      </div>

      {APPLE_HEALTH_ENABLED && state.health.connected && <p className="muted small">{t("exercise.healthNote")}</p>}

      <button
        className="btn primary"
        disabled={minutes <= 0 || kcal <= 0}
        onClick={() => save({ type, minutes, intensity, kcal, ...(manual ? { manual: true } : {}), ...(type === "other" && name.trim() ? { name: name.trim() } : {}) })}
      >
        {t("exercise.save", { kcal: num(kcal) })}
      </button>
      <p className="muted tiny center">{t("exercise.how")}</p>
    </Sheet>
  );
}
