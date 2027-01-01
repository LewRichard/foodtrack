import { useEffect, useRef, useState } from "react";
import { bmr, goalsFromProfile, tdee, type Activity, type GoalType, type Goals, type Profile } from "../../shared/nutrition.ts";
import { useI18n, type MessageKey } from "../i18n/index.ts";
import { todayKey, parseDateKey } from "../lib/dates.ts";
import { gramsFor, moveDivider, planDate, PRESET_IDS, PRESETS, presetOf, splitOf, type PresetId, type Split } from "../lib/goalsPlan.ts";
import { actions, latestWeight, useAppState } from "../lib/store.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { Lew } from "./Lew.tsx";

const ACTIVITIES: Activity[] = ["sedentary", "light", "moderate", "active", "very_active"];
const ACTIVITY_ICONS: Record<Activity, IconName> = { sedentary: "armchair", light: "footprints", moderate: "bike", active: "activity", very_active: "zap" };
const GOAL_TYPES: { id: GoalType; icon: IconName; tone: string }[] = [
  { id: "lose", icon: "trend-down", tone: "green" },
  { id: "maintain", icon: "scale", tone: "sky" },
  { id: "gain", icon: "trend-up", tone: "grape" },
];
const DEFAULT_PROFILE: Profile = { sex: "female", age: 30, heightCm: 168, weightKg: 68, activity: "light", goal: "maintain" };
const MACRO_COLORS = { protein: "var(--g-berry)", carbs: "var(--g-sky)", fat: "var(--g-grape)" };

type View = "plan" | "body" | "nutrition";

/** A weight with one decimal when it has one: 56 / 56,4. */
function useKg() {
  const { num } = useI18n();
  return (v: number) => {
    const r = Math.round(v * 10) / 10;
    return num(r, Number.isInteger(r) ? 0 : 1);
  };
}

export default function Goals({ onBack }: { onBack?: () => void }) {
  const [view, setView] = useState<View>("plan");
  const [note, setNote] = useState("");
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);
  useEffect(() => {
    if (!note) return;
    const id = setTimeout(() => setNote(""), 2200);
    return () => clearTimeout(id);
  }, [note]);

  if (view === "body") return <BodyView onBack={() => setView("plan")} onDone={() => setView("nutrition")} />;
  if (view === "nutrition")
    return (
      <NutritionView
        onBack={() => setView("plan")}
        onSaved={(msg) => {
          setNote(msg);
          setView("plan");
        }}
      />
    );
  return <PlanView onBack={onBack} note={note} onNote={setNote} onBody={() => setView("body")} onNutrition={() => setView("nutrition")} />;
}

function Head({ title, sub, onBack, step }: { title: string; sub: string; onBack?: () => void; step?: 1 | 2 }) {
  const { t } = useI18n();
  return (
    <header className="gl-head">
      {onBack && (
        <button className="gl-back" onClick={onBack} aria-label={t("common.back")}>
          <Icon name="chevron-left" size={22} strokeWidth={2.6} />
        </button>
      )}
      <div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      {step && (
        <span className="gl-steps" aria-hidden="true">
          <i className="on" />
          <i className="on" />
          <i className={step === 2 ? "on" : ""} />
        </span>
      )}
    </header>
  );
}

// ---- 1. The plan --------------------------------------------------------------------------------

function Donut({ split }: { split: Split }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <svg width="124" height="124" viewBox="0 0 124 124" aria-hidden="true">
      <g transform="rotate(-90 62 62)">
        {(["protein", "carbs", "fat"] as const).map((k) => {
          const len = (c * split[k]) / 100;
          const el = <circle key={k} cx="62" cy="62" r={r} fill="none" stroke={MACRO_COLORS[k]} strokeWidth="16" strokeDasharray={`${Math.max(0, len - 3)} ${c}`} strokeDashoffset={-offset} />;
          offset += len;
          return el;
        })}
      </g>
    </svg>
  );
}

function PlanView({ onBack, note, onNote, onBody, onNutrition }: { onBack?: () => void; note: string; onNote: (s: string) => void; onBody: () => void; onNutrition: () => void }) {
  const { t, num, date: fmt } = useI18n();
  const kg = useKg();
  const state = useAppState();
  const { goals, targetWeight, weights } = state;
  const profile = state.profile ?? DEFAULT_PROFILE;
  const split = splitOf(goals);
  const points = Object.entries(weights).sort(([a], [b]) => a.localeCompare(b));
  const startKg = points.length ? points[0][1] : profile.weightKg;
  const currentKg = latestWeight(weights)?.kg ?? profile.weightKg;
  const today = todayKey();
  const eta = planDate(profile, goals.calories, currentKg, targetWeight, today);
  const span = targetWeight === null ? 0 : startKg - targetWeight;
  const progress = targetWeight === null ? 0 : span === 0 ? 1 : Math.min(1, Math.max(0, (startKg - currentKg) / span));
  const change = Math.round((currentKg - startKg) * 10) / 10;

  function chooseGoal(goal: GoalType) {
    if (goal === profile.goal && state.profile) return;
    const next = { ...profile, goal };
    const suggested = goalsFromProfile(next);
    actions.setProfile(next);
    actions.setGoals({ ...goals, calories: suggested.calories, protein: suggested.protein, carbs: suggested.carbs, fat: suggested.fat });
    onNote(t("gp.updated"));
  }

  let etaText: string;
  if (targetWeight === null) etaText = t("gp.noTarget");
  else if (eta === "reached") etaText = t("gp.reached");
  else if (eta) etaText = t("gp.eta", { kcal: num(goals.calories), kg: kg(targetWeight), when: fmt(parseDateKey(eta), { month: "long", year: "numeric" }) });
  else if (profile.goal === "maintain") etaText = t("gp.maintainNote", { kcal: num(goals.calories) });
  else etaText = t("gp.offTrack");

  return (
    <div className="page gl game">
      <Head title={t("goals.title")} sub={t("gp.planSub")} onBack={onBack} />

      <p className="gl-label">{t("gp.youWant")}</p>
      <div className="gl-goals" role="radiogroup" aria-label={t("gp.youWant")}>
        {GOAL_TYPES.map((g) => {
          const on = g.id === profile.goal;
          return (
            <button key={g.id} role="radio" aria-checked={on} className={`gl-goal c-${g.tone} ${on ? "on" : ""}`} onClick={() => chooseGoal(g.id)}>
              <span className="gl-goal-ic">
                <Icon name={g.icon} size={22} strokeWidth={2.8} />
              </span>
              <b>{t(`goal.${g.id}`)}</b>
              <small>{t(`gp.rate.${g.id}` as MessageKey)}</small>
              {on && (
                <span className="gl-tick" aria-hidden="true">
                  <Icon name="check" size={13} strokeWidth={3.4} />
                </span>
              )}
            </button>
          );
        })}
      </div>

      <section className="card g-chunk gl-kcal">
        <div className="gl-ring">
          <Donut split={split} />
          <b>
            {num(goals.calories)}
            <small>{t("gp.perDay")}</small>
          </b>
        </div>
        <div className="gl-macros">
          {(["protein", "carbs", "fat"] as const).map((k) => (
            <div key={k} className="gl-macro">
              <i style={{ background: MACRO_COLORS[k] }} />
              <b>{t(`nutrient.${k}`)}</b>
              <span>{num(goals[k])} g</span>
              <em>{split[k]}%</em>
            </div>
          ))}
        </div>
        <button className="gl-edit" onClick={onNutrition}>
          <Icon name="pen" size={14} strokeWidth={2.6} /> {t("gp.edit")}
        </button>
      </section>

      <section className="card g-chunk gl-road">
        <div className="gl-road-top">
          <b>{t("gp.road")}</b>
          {change !== 0 && <span>{change < 0 ? t("gp.lost", { kg: kg(-change) }) : t("gp.gained", { kg: kg(change) })}</span>}
        </div>
        {targetWeight !== null ? (
          <>
            <div className="gl-track">
              <span className="gl-line" />
              <span className="gl-fill" style={{ width: `${progress * 100}%` }} />
              <span className="gl-me" style={{ left: `${progress * 100}%` }}>
                <Lew pose={progress >= 1 ? "cheer" : "wave"} size={40} outfit={state.outfit} />
              </span>
              <span className="gl-flag">
                <Icon name="flag" size={18} strokeWidth={2.6} />
              </span>
            </div>
            <div className="gl-kg">
              <span>
                {t("gp.start")} <b>{kg(startKg)}</b>
              </span>
              <span>
                {t("gp.now")} <b>{kg(currentKg)} kg</b>
              </span>
              <span>
                {t("gp.target")} <b>{kg(targetWeight)}</b>
              </span>
            </div>
            <p className="gl-eta">{etaText}</p>
          </>
        ) : (
          <>
            <p className="muted small">{etaText}</p>
            <button className="btn" onClick={onBody}>
              <Icon name="flag" size={16} /> {t("gp.setTarget")}
            </button>
          </>
        )}
      </section>

      <div className="gl-body">
        <div>
          <small>{t("gp.ageShort")}</small>
          <b>{num(profile.age)}</b>
        </div>
        <div>
          <small>{t("gp.heightShort")}</small>
          <b>{num(profile.heightCm)}</b>
        </div>
        <div>
          <small>{t("gp.weightShort")}</small>
          <b>{kg(currentKg)}</b>
        </div>
        <div>
          <small>{t("gp.activityShort")}</small>
          <b>{t(`gp.act.${profile.activity}` as MessageKey)}</b>
        </div>
      </div>

      {note && (
        <p className="gl-note" role="status">
          <Icon name="check" size={16} strokeWidth={3} /> {note}
        </p>
      )}

      <button className="btn primary gl-cta" onClick={onBody}>
        <Icon name="pen" size={18} /> {t("gp.updateBody")}
      </button>
    </div>
  );
}

// ---- 2. Body details ----------------------------------------------------------------------------

function Stepper({ label, value, unit, onChange, min, max, step = 1 }: { label: string; value: number; unit: string; onChange: (v: number) => void; min: number; max: number; step?: number }) {
  const { t, num } = useI18n();
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v * 10) / 10)));
  return (
    <div className="card g-chunk gl-stepper">
      <small>{label}</small>
      <div className="gl-stepper-row">
        <button className="gl-pm" onClick={() => set(value - step)} disabled={value <= min} aria-label={`${t("gp.less")} ${label}`}>
          <Icon name="minus" size={18} strokeWidth={3} />
        </button>
        <b>
          {num(value)}
          <em>{unit}</em>
        </b>
        <button className="gl-pm" onClick={() => set(value + step)} disabled={value >= max} aria-label={`${t("gp.more")} ${label}`}>
          <Icon name="plus" size={18} strokeWidth={3} />
        </button>
      </div>
    </div>
  );
}

/** A slider drawn as a ruler, with − and + for fine steps. */
function Ruler({ label, value, unit, onChange, min, max, step, major, digits = 0 }: { label: string; value: number; unit: string; onChange: (v: number) => void; min: number; max: number; step: number; major: number; digits?: number }) {
  const { t, num } = useI18n();
  const set = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v * 10) / 10)));
  const ticks: number[] = [];
  const minor = max - min > 90 ? 2 : 1;
  for (let v = Math.ceil(min / minor) * minor; v <= max; v += minor) ticks.push(v);
  return (
    <div className="card g-chunk gl-ruler">
      <div className="gl-ruler-top">
        <small>{label}</small>
        <span className="gl-ruler-val">
          <button onClick={() => set(value - step)} aria-label={`${t("gp.less")} ${label}`}>
            <Icon name="minus" size={14} strokeWidth={3} />
          </button>
          <b>
            {num(value, digits)}
            <em>{unit}</em>
          </b>
          <button onClick={() => set(value + step)} aria-label={`${t("gp.more")} ${label}`}>
            <Icon name="plus" size={14} strokeWidth={3} />
          </button>
        </span>
      </div>
      <div className="gl-scale">
        {ticks.map((v) => {
          const x = ((v - min) / (max - min)) * 100;
          const big = v % major === 0;
          return (
            <span key={v}>
              <i className={big ? "big" : ""} style={{ left: `${x}%` }} />
              {big && x > 3 && x < 97 && <em style={{ left: `${x}%` }}>{v}</em>}
            </span>
          );
        })}
        <b style={{ left: `${((value - min) / (max - min)) * 100}%` }} aria-hidden="true" />
        <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} aria-label={label} />
      </div>
    </div>
  );
}

function BodyView({ onBack, onDone }: { onBack: () => void; onDone: () => void }) {
  const { t, num } = useI18n();
  const state = useAppState();
  const latest = latestWeight(state.weights);
  const [p, setP] = useState<Profile>(() => ({ ...(state.profile ?? DEFAULT_PROFILE), weightKg: latest?.kg ?? state.profile?.weightKg ?? DEFAULT_PROFILE.weightKg }));
  const [target, setTarget] = useState<number>(state.targetWeight ?? Math.round((p.goal === "lose" ? p.weightKg - 4 : p.goal === "gain" ? p.weightKg + 3 : p.weightKg) * 2) / 2);

  function save() {
    actions.setProfile(p);
    if (!latest || latest.kg !== p.weightKg) actions.setWeight(todayKey(), p.weightKg);
    actions.setTargetWeight(p.goal === "maintain" && target === p.weightKg ? null : target);
    const s = goalsFromProfile(p);
    const g = state.goals;
    actions.setGoals({ ...g, calories: s.calories, protein: s.protein, carbs: s.carbs, fat: s.fat });
    onDone();
  }

  return (
    <div className="page gl game">
      <Head title={t("gp.bodyTitle")} sub={t("gp.bodySub")} onBack={onBack} step={1} />

      <p className="gl-label">{t("goals.sex")}</p>
      <div className="gl-sex" role="radiogroup" aria-label={t("goals.sex")}>
        {(["female", "male"] as const).map((s) => (
          <button key={s} role="radio" aria-checked={p.sex === s} className={`gl-sex-btn ${p.sex === s ? "on" : ""}`} onClick={() => setP({ ...p, sex: s })}>
            <span>
              <Icon name={s} size={20} strokeWidth={2.6} />
            </span>
            {t(`goals.${s}`)}
          </button>
        ))}
      </div>

      <Stepper label={t("goals.age")} value={p.age} unit={t("gp.years")} min={13} max={100} onChange={(age) => setP({ ...p, age })} />
      <Ruler label={t("gp.heightL")} value={p.heightCm} unit="cm" min={130} max={210} step={1} major={10} onChange={(heightCm) => setP({ ...p, heightCm })} />
      <Ruler label={t("gp.weightL")} value={p.weightKg} unit="kg" min={30} max={160} step={0.1} major={20} digits={1} onChange={(weightKg) => setP({ ...p, weightKg })} />
      <Ruler label={t("gp.targetL")} value={target} unit="kg" min={30} max={160} step={0.5} major={20} digits={1} onChange={setTarget} />

      <p className="gl-label">{t("goals.activity")}</p>
      <div className="gl-acts" role="radiogroup" aria-label={t("goals.activity")}>
        {ACTIVITIES.map((a) => (
          <button key={a} role="radio" aria-checked={p.activity === a} className={`gl-act ${p.activity === a ? "on" : ""}`} onClick={() => setP({ ...p, activity: a })} title={t(`activity.${a}`)}>
            <span>
              <Icon name={ACTIVITY_ICONS[a]} size={21} strokeWidth={2.4} />
            </span>
            <b>{t(`gp.act.${a}` as MessageKey)}</b>
            <small>{t(`gp.actSub.${a}` as MessageKey)}</small>
          </button>
        ))}
      </div>

      <div className="gl-lew">
        <Lew pose="point" size={60} />
        <p>{t("gp.lewBurn", { bmr: num(Math.round(bmr(p) / 10) * 10), tdee: num(Math.round(tdee(p) / 10) * 10) })}</p>
      </div>

      <button className="btn primary gl-cta" onClick={save}>
        {t("gp.continue")}
      </button>
    </div>
  );
}

// ---- 3. Nutrition targets -----------------------------------------------------------------------

function NutritionView({ onBack, onSaved }: { onBack: () => void; onSaved: (msg: string) => void }) {
  const { t, num } = useI18n();
  const { goals } = useAppState();
  const [draft, setDraft] = useState<Goals>(goals);
  const [split, setSplit] = useState<Split>(() => splitOf(goals));
  const [custom, setCustom] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const dragging = useRef<0 | 1 | null>(null);
  const preset = custom ? null : presetOf(split);

  function apply(calories: number, s: Split) {
    setSplit(s);
    setDraft((d) => ({ ...d, calories, ...gramsFor(calories, s) }));
  }

  function pointAt(e: React.PointerEvent) {
    const r = bar.current!.getBoundingClientRect();
    return ((e.clientX - r.left) / r.width) * 100;
  }

  function onDown(which: 0 | 1) {
    return (e: React.PointerEvent) => {
      (e.target as Element).setPointerCapture?.(e.pointerId);
      dragging.current = which;
      setCustom(true);
    };
  }

  function onMove(e: React.PointerEvent) {
    if (dragging.current === null) return;
    apply(draft.calories, moveDivider(split, dragging.current, pointAt(e)));
  }

  function onKey(which: 0 | 1) {
    return (e: React.KeyboardEvent) => {
      const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
      if (!d) return;
      e.preventDefault();
      setCustom(true);
      const at = which === 0 ? split.protein : split.protein + split.carbs;
      apply(draft.calories, moveDivider(split, which, at + d));
    };
  }

  const limits: { key: "fiber" | "sugar" | "sodium"; icon: IconName; label: MessageKey; kind: MessageKey; unit: string; step: number; tone: string; max: number }[] = [
    { key: "fiber", icon: "leaf", label: "nutrient.fiber", kind: "gp.atLeast", unit: "g", step: 1, tone: "green", max: 80 },
    { key: "sugar", icon: "droplet", label: "nutrient.sugar", kind: "gp.atMost", unit: "g", step: 5, tone: "orange", max: 200 },
    { key: "sodium", icon: "waves", label: "nutrient.sodium", kind: "gp.atMost", unit: "mg", step: 100, tone: "sky", max: 6000 },
  ];

  return (
    <div className="page gl game">
      <Head title={t("gp.nutTitle")} sub={t("gp.nutSub")} onBack={onBack} step={2} />

      <section className="card g-chunk gl-cal">
        <div>
          <small>{t("gp.caloriesDay")}</small>
          <b>
            {num(draft.calories)}
            <em>kcal</em>
          </b>
        </div>
        <div className="gl-cal-pm">
          <button className="gl-pm" onClick={() => apply(Math.max(1000, draft.calories - 50), split)} aria-label={`${t("gp.less")} kcal`}>
            <Icon name="minus" size={18} strokeWidth={3} />
          </button>
          <button className="gl-pm" onClick={() => apply(Math.min(6000, draft.calories + 50), split)} aria-label={`${t("gp.more")} kcal`}>
            <Icon name="plus" size={18} strokeWidth={3} />
          </button>
        </div>
      </section>

      <p className="gl-label">{t("gp.style")}</p>
      <div className="gl-presets" role="radiogroup" aria-label={t("gp.style")}>
        {PRESET_IDS.map((id: PresetId) => (
          <button
            key={id}
            role="radio"
            aria-checked={preset === id}
            className={preset === id ? "on" : ""}
            onClick={() => {
              setCustom(false);
              apply(draft.calories, { ...PRESETS[id] });
            }}
          >
            {t(`gp.preset.${id}` as MessageKey)}
          </button>
        ))}
        <button role="radio" aria-checked={preset === null} className={preset === null ? "on" : ""} onClick={() => setCustom(true)}>
          {t("gp.preset.custom")}
        </button>
      </div>

      <section className="card g-chunk gl-split">
        <div className="gl-bar" ref={bar} onPointerMove={onMove} onPointerUp={() => (dragging.current = null)} onPointerCancel={() => (dragging.current = null)}>
          <i style={{ flex: split.protein, background: MACRO_COLORS.protein }}>{split.protein >= 10 && `${split.protein}%`}</i>
          <i style={{ flex: split.carbs, background: MACRO_COLORS.carbs }}>{split.carbs >= 10 && `${split.carbs}%`}</i>
          <i style={{ flex: split.fat, background: MACRO_COLORS.fat }}>{split.fat >= 10 && `${split.fat}%`}</i>
          {([0, 1] as const).map((which) => (
            <button
              key={which}
              className="gl-knob"
              style={{ left: `${which === 0 ? split.protein : split.protein + split.carbs}%` }}
              onPointerDown={onDown(which)}
              onKeyDown={onKey(which)}
              role="slider"
              aria-valuemin={5}
              aria-valuemax={95}
              aria-valuenow={which === 0 ? split.protein : split.protein + split.carbs}
              aria-label={t("gp.dragHint")}
            />
          ))}
        </div>
        <div className="gl-split-row">
          {(["protein", "carbs", "fat"] as const).map((k) => (
            <div key={k}>
              <b style={{ color: MACRO_COLORS[k] }}>{num(draft[k])} g</b>
              <small>{t(`nutrient.${k}`)}</small>
            </div>
          ))}
        </div>
        <p className="muted tiny center">{t("gp.dragHint")}</p>
      </section>

      <p className="gl-label">{t("gp.limits")}</p>
      <section className="card g-chunk gl-limits">
        {limits.map((l) => (
          <div key={l.key} className="gl-limit">
            <span className={`gl-limit-ic c-${l.tone}`}>
              <Icon name={l.icon} size={18} strokeWidth={2.5} />
            </span>
            <div>
              <b>{t(l.label)}</b>
              <small>{t(l.kind)}</small>
            </div>
            <div className="gl-limit-val">
              <button onClick={() => setDraft({ ...draft, [l.key]: Math.max(0, draft[l.key] - l.step) })} aria-label={`${t("gp.less")} ${t(l.label)}`}>
                <Icon name="minus" size={14} strokeWidth={3} />
              </button>
              <b>
                {num(draft[l.key])}
                <em>{l.unit}</em>
              </b>
              <button onClick={() => setDraft({ ...draft, [l.key]: Math.min(l.max, draft[l.key] + l.step) })} aria-label={`${t("gp.more")} ${t(l.label)}`}>
                <Icon name="plus" size={14} strokeWidth={3} />
              </button>
            </div>
          </div>
        ))}
      </section>

      <p className="gl-tip">
        <Icon name="lightbulb" size={18} strokeWidth={2.4} /> <span>{t(`gp.tip.${preset ?? "custom"}` as MessageKey)}</span>
      </p>

      <button
        className="btn primary gl-cta"
        onClick={() => {
          actions.setGoals(draft);
          onSaved(t("common.saved"));
        }}
      >
        <Icon name="check" size={18} strokeWidth={3} /> {t("goals.saveTargets")}
      </button>
    </div>
  );
}
