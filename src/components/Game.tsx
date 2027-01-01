import { lazy, Suspense, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { sumNutrients } from "../../shared/nutrition.ts";
import { useI18n, type MessageKey } from "../i18n/index.ts";
import { streak } from "../lib/achievements.ts";
import { addDays, todayKey } from "../lib/dates.ts";
import {
  CHEST_COINS,
  coinsEarned,
  dayGame,
  levelFor,
  LEW_STAGES,
  lewStage,
  nextStageLevel,
  OUTFITS,
  proteinCombo,
  totalXp,
  WATER_GOAL,
  weekStart,
  weekXp,
  type GameInput,
} from "../lib/game.ts";
import { actions, entriesForDate, onLogged, useAppState, type AppState } from "../lib/store.ts";
import { MEAL_ICONS, type LogEntry, type MealType } from "../lib/types.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { Lew, type LewPose } from "./Lew.tsx";
import Sheet from "./Sheet.tsx";
import { sleepyHour, TapBino } from "./LewCard.tsx";
import { useChallengeTitle } from "./Challenges.tsx";
import { ALL_DONE_COINS, evaluateChallenges, type ChallengeState } from "../lib/challenges.ts";
import { useCountUp } from "../lib/motion.ts";
import { recentMealPhoto } from "../lib/shareCard.ts";
import type { ShareSource } from "./ShareCard.tsx";
import { burnedByDay, burnedOn } from "../lib/exercise.ts";

const ShareCardSheet = lazy(() => import("./ShareCard.tsx"));

const inputOf = (s: Pick<AppState, "entries" | "goals" | "water" | "burned" | "exercises">): GameInput => ({ entries: s.entries, goals: s.goals, water: s.water, burned: burnedByDay(s) });

/** Everything the game screens show, worked out from the diary. */
export function useGame(date = todayKey()) {
  const state = useAppState();
  return useMemo(() => {
    const input = inputOf(state);
    const xp = totalXp(input);
    const level = levelFor(xp);
    const day = entriesForDate(state, date);
    return {
      xp,
      level,
      stage: lewStage(level.level),
      nextStage: nextStageLevel(level.level),
      coins: Math.max(0, coinsEarned(input) - state.coinsSpent),
      day: dayGame(day, state.goals, state.water[date] ?? 0, burnedOn(state, date), date),
      water: state.water[date] ?? 0,
      week: weekXp(input),
      combo: proteinCombo(input),
      streak: streak(state),
      outfit: state.outfit,
    };
  }, [state, date]);
}

// ---- Today's journey ----------------------------------------------------------------------------

const NODE_COLORS: Record<MealType, [string, string]> = {
  breakfast: ["var(--g-sun)", "var(--g-sun-d)"],
  lunch: ["var(--g-green)", "var(--g-green-d)"],
  dinner: ["var(--g-orange)", "var(--g-orange-d)"],
  snack: ["var(--g-grape)", "var(--g-grape-d)"],
};

/** The day as a road: a stop for each meal, a water stop and a chest at the end. */
export function Journey({ date, onAdd, onOpenPet }: { date: string; onAdd: (meal: MealType) => void; onOpenPet: () => void }) {
  const { t, num } = useI18n();
  const g = useGame(date);
  const coinsShown = useCountUp(g.coins);
  const levelPct = useCountUp(g.level.pct, 1100);
  const order: MealType[] = ["breakfast", "lunch", "dinner", "snack"];
  const next = order.find((m) => !g.day.meals[m]) ?? null;
  const row1: MealType[] = ["breakfast", "lunch", "dinner"];

  const mealNode = (m: MealType, x: number, y: number) => {
    const done = g.day.meals[m];
    const [c, d] = NODE_COLORS[m];
    return (
      <button
        key={m}
        className={`j-node ${done ? "done" : next === m ? "next" : "todo"}`}
        style={{ left: `${x}%`, top: y, ["--c" as string]: c, ["--d" as string]: d }}
        onClick={() => onAdd(m)}
        aria-label={`${t(`meal.${m}`)}: ${done ? t("game.done") : t("game.logIt")}`}
      >
        <span className="j-disc">{done ? <Icon name="check" size={26} strokeWidth={3.2} /> : <Icon name={MEAL_ICONS[m]} size={24} strokeWidth={2.4} />}</span>
        <b>{t(`meal.${m}`)}</b>
      </button>
    );
  };

  return (
    <section className="card journey game">
      <header className="j-head">
        <button className="j-lew" onClick={onOpenPet} aria-label={t("game.openPet")}>
          <Lew pose={g.day.mainMeals === 3 ? "cheer" : "wave"} size={44} outfit={g.outfit} />
        </button>
        <div className="j-title">
          <strong>{t("game.journey")}</strong>
          <span className="j-level">
            {t("game.level", { n: num(g.level.level) })} · {num(g.level.into)}/{num(g.level.need)} XP
          </span>
          <span className="g-bar">
            <i style={{ width: `${levelPct}%` }} />
          </span>
        </div>
        <button className="g-coins" onClick={onOpenPet} aria-label={t("game.coins", { n: num(g.coins) })}>
          <Icon name="coin" size={18} strokeWidth={2.4} /> {num(Math.round(coinsShown))}
        </button>
      </header>
      <div className="j-map">
        <svg className="j-road" viewBox="0 0 300 150" preserveAspectRatio="none" aria-hidden="true">
          <path d="M40 38 H260 C300 38 300 116 260 116 H40" fill="none" stroke="var(--g-road)" strokeWidth="16" strokeLinecap="round" />
          <path d="M40 38 H260 C300 38 300 116 260 116 H40" fill="none" stroke="var(--surface)" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="2 10" />
        </svg>
        {row1.map((m, i) => mealNode(m, 13 + i * 37, 6))}
        {mealNode("snack", 87, 92)}
        <button className={`j-node water ${g.day.waterOk ? "done" : ""}`} style={{ left: "50%", top: 92 }} onClick={() => actions.setWater(date, g.water + 1)} aria-label={t("today.addWater")}>
          <span className="j-glass">
            <i style={{ height: `${Math.min(100, (g.water / WATER_GOAL) * 100)}%` }} />
          </span>
          <b>{num(g.water)}/{WATER_GOAL}</b>
        </button>
        <div className={`j-node chest ${g.day.chest ? "open" : g.day.mainMeals === 2 ? "ready" : ""}`} style={{ left: "13%", top: 92 }}>
          <Chest open={g.day.chest} />
          <b>{g.day.chest ? `+${CHEST_COINS}` : `${g.day.mainMeals}/3`}</b>
        </div>
      </div>
      <p className="j-foot muted small">
        {g.day.xp > 0 ? t("game.todayXp", { n: num(g.day.xp) }) : t("game.startHint")}
      </p>
    </section>
  );
}

function Chest({ open, size = 48 }: { open: boolean; size?: number }) {
  return (
    <svg width={size} height={size * 0.85} viewBox="0 0 66 56" aria-hidden="true">
      {open ? (
        <>
          <path d="M8 6 Q33 -8 58 6 L62 20 H4z" fill="#E59A3A" />
          <rect x="4" y="24" width="58" height="28" rx="6" fill="#C9822B" />
          <rect x="10" y="20" width="46" height="8" rx="3" fill="#FFE07A" />
          <circle cx="24" cy="18" r="5" fill="#FFD25C" stroke="#C98A00" strokeWidth="2" />
          <circle cx="40" cy="16" r="5" fill="#FFD25C" stroke="#C98A00" strokeWidth="2" />
        </>
      ) : (
        <>
          <rect x="4" y="22" width="58" height="30" rx="6" fill="var(--g-chest)" />
          <path d="M4 26 Q33 0 62 26 V30 H4z" fill="var(--g-chest-lid)" />
          <rect x="4" y="28" width="58" height="6" fill="var(--g-chest-band)" />
          <rect x="27" y="24" width="12" height="16" rx="3" fill="var(--g-chest-lock)" />
        </>
      )}
    </svg>
  );
}

// ---- Bino the pet --------------------------------------------------------------------------------

const STAGE_LABEL: Record<(typeof LEW_STAGES)[number], MessageKey> = {
  seed: "game.stage.seed",
  sprout: "game.stage.sprout",
  sapling: "game.stage.sapling",
  leafy: "game.stage.leafy",
  bloom: "game.stage.bloom",
};

function StageIcon({ i, on }: { i: number; on: boolean }) {
  const g = on ? "#2BB35A" : "var(--g-off)";
  const shapes = [
    <ellipse key="s" cx="20" cy="26" rx="8" ry="6" fill={on ? "#C9822B" : "var(--g-off)"} />,
    <g key="p">
      <path d="M20 30 V18" stroke={g} strokeWidth="3" strokeLinecap="round" />
      <path d="M20 20 q-9 -2 -10 -9 q8 0 10 7z M20 18 q8 -3 9 -10 q-8 0 -9 8z" fill={g} />
    </g>,
    <g key="y">
      <circle cx="20" cy="22" r="11" fill={g} />
      <path d="M20 11 V6" stroke={g} strokeWidth="3" strokeLinecap="round" />
    </g>,
    <g key="l">
      <circle cx="20" cy="23" r="12" fill={g} />
      <path d="M20 11 q-7 -8 -13 -4 q4 7 13 4z M20 11 q7 -8 13 -4 q-4 7 -13 4z" fill={on ? "#4BE07A" : "var(--g-off)"} />
    </g>,
    <g key="b">
      <circle cx="20" cy="24" r="12" fill={g} />
      {[0, 72, 144, 216, 288].map((a) => (
        <circle key={a} cx={20 + 6 * Math.cos((a * Math.PI) / 180)} cy={8 + 6 * Math.sin((a * Math.PI) / 180)} r="4" fill={on ? "#FF7EB6" : "var(--g-off)"} />
      ))}
    </g>,
  ];
  return (
    <svg width="34" height="34" viewBox="0 0 40 40" aria-hidden="true">
      {shapes[i]}
    </svg>
  );
}

function petMood(g: ReturnType<typeof useGame>, hour: number): { pose: LewPose; key: MessageKey; icon: IconName } {
  if (sleepyHour(hour)) return { pose: "sleep", key: "game.mood.sleepy", icon: "sparkles" };
  if (g.day.onTarget && g.day.proteinOk) return { pose: "cheer", key: "game.mood.great", icon: "heart" };
  if (g.day.mainMeals === 0 && hour >= 11) return { pose: "think", key: "game.mood.hungry", icon: "utensils" };
  if (g.water < 3 && hour >= 14) return { pose: "think", key: "game.mood.thirsty", icon: "droplet" };
  if (g.day.mainMeals >= 2) return { pose: "cheer", key: "game.mood.happy", icon: "heart" };
  return { pose: "wave", key: "game.mood.ok", icon: "sparkles" };
}

export function LewPet({ onBack, onScan, onCoach }: { onBack: () => void; onScan: () => void; onCoach: () => void }) {
  const { t, num } = useI18n();
  const state = useAppState();
  const g = useGame();
  const [shop, setShop] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [cards, setCards] = useState<ShareSource[] | null>(null);

  function weekCards(): ShareSource[] {
    const today = todayKey();
    const from = weekStart(today);
    let days = 0;
    let challenges = 0;
    for (let d = from; d <= today; d = addDays(d, 1)) {
      const entries = entriesForDate(state, d);
      if (entries.length) days++;
      challenges += evaluateChallenges(d, { entries, goals: state.goals, water: state.water[d] ?? 0, burned: burnedOn(state, d) }).filter((c) => c.done).length;
    }
    const list: ShareSource[] = [{ kind: "week", xp: g.week, days, challenges, streak: g.streak.current }];
    list.push({ kind: "level", level: g.level.level, stage: t(STAGE_LABEL[LEW_STAGES[g.stage]]) });
    if (g.streak.current >= 2) list.push({ kind: "streak", days: g.streak.current });
    return list;
  }
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  const mood = petMood(g, new Date().getHours());
  const eaten = sumNutrients(entriesForDate(state, todayKey()));
  const left = Math.max(0, Math.round(state.goals.calories - eaten.calories + burnedOn(state, todayKey())));
  const need = (icon: IconName, label: string, value: string, pct: number, color: string) => (
    <div className="pet-need">
      <span className="pet-need-ic" style={{ ["--c" as string]: color }}>
        <Icon name={icon} size={17} strokeWidth={2.6} />
      </span>
      <div>
        <b>{label}</b>
        <span className="g-bar" style={{ ["--c" as string]: color }}>
          <i style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
        </span>
        <span className="pet-need-val">{value}</span>
      </div>
    </div>
  );

  return (
    <div className="page pet game">
      <header className="coach-head">
        <button className="icon-btn" onClick={onBack} aria-label={t("common.back")}>
          <Icon name="chevron-left" size={22} />
        </button>
        <div className="coach-title">
          <strong>{t("game.petTitle")}</strong>
          <span className="muted small">{t("game.petSubtitle")}</span>
        </div>
        <span className="g-coins static">
          <Icon name="coin" size={18} strokeWidth={2.4} /> {num(g.coins)}
        </span>
        <button className="gl-back pet-share" onClick={() => setCards(weekCards())} aria-label={t("share.cardTitle")}>
          <Icon name="send" size={19} strokeWidth={2.4} />
        </button>
      </header>

      <section className="pet-room">
        <span className="pet-window" aria-hidden="true" />
        <span className="pet-shelf" aria-hidden="true" />
        <span className="pet-rug" aria-hidden="true" />
        <div className="pet-lew">
          <TapBino pose={mood.pose} size={170} outfit={g.outfit} onLine={setSaid} />
        </div>
        <span className="pet-mood" key={said ?? mood.key}>
          <Icon name={said ? "message" : mood.icon} size={16} strokeWidth={2.4} /> {said ?? t(mood.key)}
        </span>
        <span className="pet-level">
          {t("game.level", { n: num(g.level.level) })} · {t(STAGE_LABEL[LEW_STAGES[g.stage]])}
        </span>
      </section>

      <section className="card g-chunk pet-growth">
        <div className="row between">
          <strong>{t("game.growing")}</strong>
          <span className="muted small">{g.nextStage ? t("game.nextStage", { n: num(g.nextStage) }) : t("game.fullyGrown")}</span>
        </div>
        <div className="pet-stages" style={{ ["--p" as string]: `${(g.stage / 4) * 100}%` }}>
          {LEW_STAGES.map((s, i) => (
            <span key={s} className={`pet-stage ${i <= g.stage ? "on" : ""} ${i === g.stage ? "cur" : ""}`} title={t(STAGE_LABEL[s])}>
              <StageIcon i={i} on={i <= g.stage} />
            </span>
          ))}
        </div>
        <span className="g-bar">
          <i style={{ width: `${g.level.pct}%` }} />
        </span>
        <span className="muted small">
          {num(g.level.into)}/{num(g.level.need)} XP · {t("game.weekXp", { n: num(g.week) })}
        </span>
      </section>

      <section className="pet-needs">
        {need("zap", t("game.need.energy"), t("game.kcalLeft", { n: num(left) }), state.goals.calories ? (left / state.goals.calories) * 100 : 0, "var(--g-orange)")}
        {need("leaf", t("nutrient.protein"), `${num(Math.round(eaten.protein))}/${num(state.goals.protein)} g`, state.goals.protein ? (eaten.protein / state.goals.protein) * 100 : 0, "var(--g-green)")}
        {need("droplet", t("game.need.water"), `${num(g.water)}/${WATER_GOAL}`, (g.water / WATER_GOAL) * 100, "var(--g-sky)")}
        {need("flame", t("game.need.streak"), num(g.streak.current), Math.min(100, (g.streak.current / 7) * 100), "var(--g-berry)")}
      </section>

      <section className="pet-actions">
        <button className="pet-act" style={{ ["--c" as string]: "var(--g-orange)", ["--d" as string]: "var(--g-orange-d)" }} onClick={onScan}>
          <span>
            <Icon name="camera" size={26} strokeWidth={2.4} />
          </span>
          {t("game.act.feed")}
        </button>
        <button className="pet-act" style={{ ["--c" as string]: "var(--g-sky)", ["--d" as string]: "var(--g-sky-d)" }} onClick={() => actions.setWater(todayKey(), g.water + 1)}>
          <span>
            <Icon name="droplet" size={26} strokeWidth={2.4} />
          </span>
          {t("game.act.water")}
        </button>
        <button className="pet-act" style={{ ["--c" as string]: "var(--g-grape)", ["--d" as string]: "var(--g-grape-d)" }} onClick={() => setShop(true)}>
          <span>
            <Icon name="shirt" size={24} strokeWidth={2.4} />
          </span>
          {t("game.act.outfits")}
        </button>
        <button className="pet-act" style={{ ["--c" as string]: "var(--g-green)", ["--d" as string]: "var(--g-green-d)" }} onClick={onCoach}>
          <span>
            <Icon name="message" size={24} strokeWidth={2.4} />
          </span>
          {t("game.act.chat")}
        </button>
      </section>

      <p className="muted small center pet-how">{t("game.howXp")}</p>
      {shop && <OutfitShop coins={g.coins} onClose={() => setShop(false)} />}
      {cards && (
        <Suspense fallback={null}>
          <ShareCardSheet sources={cards} outfit={g.outfit} onClose={() => setCards(null)} />
        </Suspense>
      )}
    </div>
  );
}

function OutfitShop({ coins, onClose }: { coins: number; onClose: () => void }) {
  const { t, num } = useI18n();
  const { outfits, outfit } = useAppState();
  return (
    <Sheet title={t("game.shopTitle")} onClose={onClose}>
      <p className="muted small">{t("game.shopBody", { n: num(coins) })}</p>
      <div className="shop-grid game">
        <button className={`shop-item ${outfit === null ? "wearing" : ""}`} onClick={() => actions.wearOutfit(null)}>
          <Lew pose="wave" size={64} />
          <b>{t("game.outfit.none")}</b>
          <span className="shop-tag">{outfit === null ? t("game.wearing") : t("game.wear")}</span>
        </button>
        {OUTFITS.map((o) => {
          const owned = outfits.includes(o.id);
          const wearing = outfit === o.id;
          const afford = coins >= o.price;
          return (
            <button
              key={o.id}
              className={`shop-item ${wearing ? "wearing" : ""} ${!owned && !afford ? "locked" : ""}`}
              disabled={!owned && !afford}
              onClick={() => (owned ? actions.wearOutfit(wearing ? null : o.id) : actions.buyOutfit(o.id, o.price))}
            >
              <Lew pose="wave" size={64} outfit={o.id} />
              <b>{t(`game.outfit.${o.id}` as MessageKey)}</b>
              <span className="shop-tag">
                {wearing ? t("game.wearing") : owned ? t("game.wear") : (
                  <>
                    <Icon name="coin" size={14} strokeWidth={2.4} /> {num(o.price)}
                  </>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

// ---- The moment after logging ---------------------------------------------------------------------

interface Win {
  meal: MealType;
  items: LogEntry[];
  xp: number;
  score: number | null;
  streak: number;
  combo: number;
  levelUp: number | null;
  chestNow: boolean;
  mainMeals: number;
  challenges: ChallengeState[]; // challenges this food just finished
  challengesAllDone: boolean; // and with them, all three for today
  todayChallenges: ChallengeState[]; // all of today's challenges, after this food
}

// Whether the celebration is on screen, so other pop-ups (new badges) wait until it closes.
let celebrating = false;
const celebratingListeners = new Set<() => void>();
function setCelebrating(on: boolean) {
  if (celebrating === on) return;
  celebrating = on;
  celebratingListeners.forEach((l) => l());
}
export function useCelebrating(): boolean {
  return useSyncExternalStore(
    (l) => {
      celebratingListeners.add(l);
      return () => {
        celebratingListeners.delete(l);
      };
    },
    () => celebrating,
  );
}

/** Shows a celebration whenever food is logged for today on this device. Rendered once by App. */
export function CelebrationHost({ onShare, onMoment }: { onShare?: (items: LogEntry[]) => void; onMoment?: (photo: string, items: LogEntry[]) => void }) {
  const [win, setWin] = useState<Win | null>(null);
  useEffect(() => {
    setCelebrating(win !== null);
  }, [win]);
  useEffect(
    () => () => {
      setCelebrating(false);
    },
    [],
  );
  useEffect(
    () =>
      onLogged((added, before) => {
        const today = todayKey();
        const items = added.filter((e) => e.date === today);
        if (!items.length) return;
        const after = { ...before, entries: [...before.entries, ...added] };
        const dayBefore = dayGame(entriesForDate(before, today), before.goals, before.water[today] ?? 0, burnedOn(before, today), today);
        const dayAfter = dayGame(entriesForDate(after, today), after.goals, after.water[today] ?? 0, burnedOn(after, today), today);
        const lvBefore = levelFor(totalXp(inputOf(before))).level;
        const lvAfter = levelFor(totalXp(inputOf(after))).level;
        const scores = items.map((e) => e.healthScore).filter((s): s is number => typeof s === "number" && s > 0);
        const dayData = (s: AppState) => ({ entries: entriesForDate(s, today), goals: s.goals, water: s.water[today] ?? 0, burned: burnedOn(s, today) });
        const chBefore = evaluateChallenges(today, dayData(before));
        const chAfter = evaluateChallenges(today, dayData(after));
        const justDone = chAfter.filter((c, i) => c.done && !chBefore[i].done);
        setWin({
          challenges: justDone,
          todayChallenges: chAfter,
          challengesAllDone: justDone.length > 0 && chAfter.every((c) => c.done),
          meal: items[0].meal,
          items,
          xp: Math.max(0, dayAfter.xp - dayBefore.xp),
          score: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
          streak: streak(after).current,
          combo: proteinCombo(inputOf(after)),
          levelUp: lvAfter > lvBefore ? lvAfter : null,
          chestNow: dayAfter.chest && !dayBefore.chest,
          mainMeals: dayAfter.mainMeals,
        });
      }),
    [],
  );
  return win ? <Celebration win={win} onClose={() => setWin(null)} onShare={onShare ? () => onShare(win.items) : undefined} onMoment={onMoment ? (photo) => onMoment(photo, win.items) : undefined} /> : null;
}

const CONFETTI = Array.from({ length: 30 }, (_, i) => ({
  x: (i * 97) % 100,
  y: (i * 53) % 34,
  r: (i * 37) % 180,
  c: ["var(--g-sun)", "var(--g-berry)", "var(--g-sky)", "var(--g-grape)", "var(--g-green)", "var(--g-orange)"][i % 6],
  dot: i % 3 === 0,
}));

function Celebration({ win, onClose, onShare, onMoment }: { win: Win; onClose: () => void; onShare?: () => void; onMoment?: (photo: string) => void }) {
  const { t, num } = useI18n();
  const challengeTitle = useChallengeTitle();
  const outfit = useAppState().outfit;
  const [cards, setCards] = useState<ShareSource[] | null>(null);
  // The full-size photo of a meal just scanned, which can go straight to friends as a moment.
  const [momentPhoto] = useState(() => (win.items.some((e) => e.photo) ? recentMealPhoto() : null));
  const kcal = Math.round(sumNutrients(win.items).calories);
  const great = win.score === null || win.score >= 7;
  const allChallengeTitles = win.todayChallenges.map(challengeTitle);
  const names = win.items.map((e) => e.name).join(", ");
  return createPortal(
    <div className="celebration game" role="dialog" aria-modal="true" aria-label={t("game.win.title", { meal: t(`meal.${win.meal}`) })}>
      <div className="confetti" aria-hidden="true">
        {CONFETTI.map((p, i) =>
          p.dot ? (
            <i key={i} className="dot" style={{ left: `${p.x}%`, top: `${p.y}%`, background: p.c, animationDelay: `${(i % 6) * 80}ms` }} />
          ) : (
            <i key={i} style={{ left: `${p.x}%`, top: `${p.y}%`, background: p.c, transform: `rotate(${p.r}deg)`, animationDelay: `${(i % 6) * 80}ms` }} />
          ),
        )}
      </div>
      <div className="cele-inner">
        <div className="cele-top">
          <span className="cele-glow" aria-hidden="true" />
          <Lew pose="cheer" size={140} outfit={useAppState().outfit} />
          <h1>{great ? t("game.win.title", { meal: t(`meal.${win.meal}`) }) : t("game.win.logged", { meal: t(`meal.${win.meal}`) })}</h1>
          <p className="muted">
            {names.length > 60 ? `${names.slice(0, 58)}…` : names} · {num(kcal)} kcal
          </p>
        </div>
        <div className="cele-tiles">
          <div className="cele-tile" style={{ ["--c" as string]: "var(--g-sun)", ["--t" as string]: "var(--g-sun-text)" }}>
            <span>{t("game.win.xp")}</span>
            <b>
              <Icon name="zap" size={20} strokeWidth={2.6} />+{num(win.xp)}
            </b>
          </div>
          <div className="cele-tile" style={{ ["--c" as string]: "var(--g-green)", ["--t" as string]: "var(--g-green)" }}>
            <span>{t("game.win.score")}</span>
            <b>
              <Icon name="leaf" size={20} strokeWidth={2.6} />
              {win.score ? `${win.score}/10` : "–"}
            </b>
          </div>
          <div className="cele-tile" style={{ ["--c" as string]: "var(--g-orange)", ["--t" as string]: "var(--g-orange)" }}>
            <span>{t("game.win.streak")}</span>
            <b>
              <Icon name="flame" size={20} strokeWidth={2.6} />
              {num(win.streak)}
            </b>
          </div>
        </div>
        {(win.levelUp || win.combo >= 2) && (
          <div className="card g-chunk cele-combo">
            <span className="cele-combo-ic">
              <Icon name={win.levelUp ? "trophy" : "star"} size={22} strokeWidth={2.4} />
            </span>
            <div>
              <b>{win.levelUp ? t("game.win.levelUp", { n: num(win.levelUp) }) : t("game.win.combo", { n: num(win.combo) })}</b>
              <span className="muted small">{win.levelUp ? t("game.win.levelUpBody", { n: LEVEL_COINS_TEXT }) : t("game.win.comboBody")}</span>
            </div>
          </div>
        )}
        {win.challenges.length > 0 && (
          <div className="card g-chunk cele-challenges">
            <strong>
              <Icon name="target" size={18} strokeWidth={2.6} /> {t("ch.winTitle")}
            </strong>
            {win.challenges.map((c) => (
              <span key={c.id} className="cele-ch">
                <Icon name="check" size={16} strokeWidth={3.2} /> {challengeTitle(c)} <em>+{c.xp} XP</em>
              </span>
            ))}
            {win.challengesAllDone && (
              <span className="cele-ch all">
                <Icon name="coin" size={16} strokeWidth={2.6} /> {t("ch.allDone", { n: ALL_DONE_COINS })}
              </span>
            )}
          </div>
        )}
        <div className="card g-chunk cele-chest">
          <Chest open={win.chestNow || win.mainMeals === 3} size={44} />
          <span className="g-bar thick" style={{ ["--c" as string]: "var(--g-sun)" }}>
            <i style={{ width: `${(win.mainMeals / 3) * 100}%` }} />
          </span>
          <small>{win.chestNow ? t("game.win.chestOpen", { n: CHEST_COINS }) : t("game.win.chestLeft", { n: win.mainMeals })}</small>
        </div>
        <div className="cele-actions">
          <button className="g-btn" style={{ ["--c" as string]: "var(--g-green)", ["--d" as string]: "var(--g-green-d)" }} onClick={onClose} autoFocus>
            {t("game.win.continue")}
          </button>
          {onMoment && momentPhoto && (
            <button
              className="g-btn cele-moment"
              style={{ ["--c" as string]: "var(--g-orange)", ["--d" as string]: "var(--g-orange-d)" }}
              onClick={() => {
                onMoment(momentPhoto);
                onClose();
              }}
            >
              <Icon name="camera" size={18} strokeWidth={2.6} /> {t("moments.fromScan")}
            </button>
          )}
          <button
            className="g-btn ghost"
            onClick={() => {
              const list: ShareSource[] = [
                { kind: "meal", meal: win.meal, items: win.items, score: win.score, photo: win.items.some((e) => e.photo) ? recentMealPhoto() ?? win.items.find((e) => e.photo)?.photo ?? null : null, great },
              ];
              if (win.levelUp) list.push({ kind: "level", level: win.levelUp, stage: t(STAGE_LABEL[LEW_STAGES[lewStage(win.levelUp)]]) });
              if (win.challengesAllDone) list.push({ kind: "challenges", titles: allChallengeTitles });
              setCards(list);
            }}
          >
            <Icon name="image" size={18} /> {t("share.makeCard")}
          </button>
          {onShare && (
            <button
              className="link cele-friends"
              onClick={() => {
                onShare();
                onClose();
              }}
            >
              <Icon name="send" size={16} /> {t("game.win.share")}
            </button>
          )}
        </div>
        {cards && (
          <Suspense fallback={null}>
            <ShareCardSheet sources={cards} outfit={outfit} onClose={() => setCards(null)} />
          </Suspense>
        )}
      </div>
    </div>,
    document.body,
  );
}

const LEVEL_COINS_TEXT = 10;
