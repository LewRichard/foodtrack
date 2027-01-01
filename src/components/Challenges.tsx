import { lazy, Suspense, useEffect, useState } from "react";
import { useI18n, type MessageKey } from "../i18n/index.ts";
import {
  ALL_DONE_COINS,
  evaluateChallenges,
  type ChallengeId,
  type ChallengeState,
} from "../lib/challenges.ts";
import { parseDateKey, todayKey } from "../lib/dates.ts";
import { entriesForDate, useAppState } from "../lib/store.ts";
import { Icon, type IconName } from "./Icon.tsx";
import { burnedOn } from "../lib/exercise.ts";

const ShareCardSheet = lazy(() => import("./ShareCard.tsx"));

export const CHALLENGE_ICONS: Record<ChallengeId, IconName> = {
  breakfast: "coffee",
  photo: "camera",
  fiveItems: "list-checks",
  water: "droplet",
  allMeals: "utensils",
  healthyMeal: "leaf",
  fiber: "salad",
  protein: "dumbbell",
  onTarget: "target",
  lowSugar: "heart",
  lowSodium: "waves",
};

const UNITS: Partial<Record<ChallengeId, string>> = {
  fiber: "g",
  protein: "g",
  onTarget: "kcal",
  lowSugar: "g",
  lowSodium: "mg",
};
const TIER_TONE = { 1: "green", 2: "sky", 3: "grape" } as const;

/** "Drink 8 glasses of water", with the target filled in. */
export function useChallengeTitle() {
  const { t, num } = useI18n();
  return (c: Pick<ChallengeState, "id" | "target">) =>
    t(`ch.${c.id}` as MessageKey, { n: num(c.target) });
}

function hoursLeft(): number {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  return Math.max(
    1,
    Math.ceil((midnight.getTime() - now.getTime()) / 3_600_000),
  );
}

/** Today's three challenges with live progress, on the Diary. */
export function DailyChallenges({ date }: { date: string }) {
  const { t, num, date: fmt } = useI18n();
  const title = useChallengeTitle();
  const state = useAppState();
  const list = evaluateChallenges(date, {
    entries: entriesForDate(state, date),
    goals: state.goals,
    water: state.water[date] ?? 0,
    burned: burnedOn(state, date),
  });
  const done = list.filter((c) => c.done).length;
  const allDone = done === list.length;
  const isToday = date === todayKey();
  const [open, setOpen] = useState(false); // folded until tapped
  const [sharing, setSharing] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!isToday) return;
    const id = setInterval(() => tick((n) => n + 1), 10 * 60_000); // keep "hours left" fresh
    return () => clearInterval(id);
  }, [isToday]);

  return (
    <section
      className={`card g-chunk challenges game ${allDone ? "all-done" : ""} ${open ? "open" : ""}`}
      aria-label={t("ch.title")}
    >
      <button
        className="ch-head"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={`ch-list-${date}`}
      >
        <span className="ch-head-ic" aria-hidden="true">
          <Icon name="target" size={22} strokeWidth={2.6} />
        </span>
        <div>
          <strong>
            {isToday
              ? t("ch.title")
              : t("ch.titleDay", {
                  date: fmt(parseDateKey(date), {
                    day: "numeric",
                    month: "short",
                  }),
                })}
          </strong>
          <span>
            {t("ch.progress", { n: num(done), total: num(list.length) })}
            {isToday &&
              !allDone &&
              ` · ${t("ch.hoursLeft", { n: num(hoursLeft()) })}`}
          </span>
        </div>
        <span className="ch-dots" aria-hidden="true">
          {list.map((c) => (
            <i key={c.id} className={c.done ? "on" : ""} />
          ))}
        </span>
        <Icon
          name="chevron-down"
          size={20}
          strokeWidth={2.6}
          className="ch-chev"
        />
      </button>

      {open && (
        <>
          <ul className="ch-list" id={`ch-list-${date}`}>
            {list.map((c) => {
              const unit = UNITS[c.id];
              const binary = c.target === 1;
              const pct = c.limit
                ? Math.min(100, (c.value / Math.max(1, c.target)) * 100)
                : Math.min(100, (c.value / Math.max(1, c.target)) * 100);
              const over = c.limit && c.value > c.target;
              let status: string;
              if (c.done) status = t("ch.done");
              else if (binary) status = t("ch.notYet");
              else if (c.limit)
                status = over ? t("ch.over") : t("ch.judgeLater");
              else
                status = `${num(c.value)} / ${num(c.target)}${unit ? ` ${unit}` : ""}`;
              return (
                <li
                  key={c.id}
                  className={`ch-item c-${TIER_TONE[c.tier]} ${c.done ? "done" : ""} ${over ? "over" : ""}`}
                >
                  <span className="ch-ic" aria-hidden="true">
                    <Icon
                      name={c.done ? "check" : CHALLENGE_ICONS[c.id]}
                      size={20}
                      strokeWidth={c.done ? 3.2 : 2.4}
                    />
                  </span>
                  <div className="ch-body">
                    <div className="ch-row">
                      <b>{title(c)}</b>
                      <span className="ch-xp">+{c.xp} XP</span>
                    </div>
                    {!binary && (
                      <span
                        className={`g-bar ch-bar ${c.limit ? "limit" : ""}`}
                      >
                        <i style={{ width: `${c.done ? 100 : pct}%` }} />
                      </span>
                    )}
                    <small>
                      {c.limit &&
                        !c.done &&
                        !over &&
                        `${num(c.value)} / ${num(c.target)} ${unit} · `}
                      {status}
                    </small>
                  </div>
                </li>
              );
            })}
          </ul>

          <p className="ch-foot">
            <Icon
              name={allDone ? "party" : "coin"}
              size={16}
              strokeWidth={2.4}
            />
            {allDone
              ? t("ch.allDone", { n: ALL_DONE_COINS })
              : t("ch.bonus", { n: ALL_DONE_COINS })}
            {allDone && (
          <button className="ch-share" onClick={() => setSharing(true)}>
            <Icon name="send" size={15} strokeWidth={2.4} /> {t("share.shareBtn")}
          </button>
        )}
      </p>
        </>
      )}
      {sharing && (
        <Suspense fallback={null}>
          <ShareCardSheet sources={[{ kind: "challenges", titles: list.map(title) }]} outfit={state.outfit} onClose={() => setSharing(false)} />
        </Suspense>
      )}
    </section>
  );
}
