import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../i18n/index.ts";
import { addDays, parseDateKey, todayKey } from "../lib/dates.ts";
import { weekStart } from "../lib/game.ts";

const MAX_WEEKS = 520; // ten years back is plenty

/** Mondays from the week of `first` up to the week of `today`, oldest first. */
export function weeksBetween(first: string, today: string): string[] {
  const end = weekStart(today);
  let start = weekStart(first < today ? first : today);
  if (start < addDays(end, -7 * (MAX_WEEKS - 1))) start = addDays(end, -7 * (MAX_WEEKS - 1));
  const weeks: string[] = [];
  for (let w = start; w <= end; w = addDays(w, 7)) weeks.push(w);
  return weeks;
}

/**
 * Pages of weeks (Monday to Sunday) to swipe through, from the week of the first day logged up to
 * this week. Dots mark days with food logged; future days can't be picked.
 */
export default function WeekStrip({
  date,
  onChange,
  hasEntries,
  firstDate,
}: {
  date: string;
  onChange: (d: string) => void;
  hasEntries: (d: string) => boolean;
  firstDate: string | null;
}) {
  const { t, date: fmt } = useI18n();
  const today = todayKey();
  const weeks = useMemo(() => weeksBetween(firstDate && firstDate < date ? firstDate : date, today), [firstDate, date, today]);
  const pager = useRef<HTMLDivElement>(null);
  const selectedIndex = Math.max(0, weeks.indexOf(weekStart(date)));
  const [visible, setVisible] = useState(selectedIndex);
  const placed = useRef(false);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;

  // Show the week of the picked day: at once the first time, then with a glide.
  useLayoutEffect(() => {
    const el = pager.current;
    if (!el || !el.clientWidth) return;
    const left = selectedIndex * el.clientWidth;
    if (Math.abs(el.scrollLeft - left) < 2) return;
    el.scrollTo({ left, behavior: placed.current ? "smooth" : "instant" });
    placed.current = true;
    setVisible(selectedIndex);
  }, [selectedIndex, weeks.length]);

  // Keep the page lined up when the screen is resized or rotated.
  useEffect(() => {
    const el = pager.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => el.scrollTo({ left: visibleRef.current * el.clientWidth, behavior: "instant" }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  function onScroll() {
    const el = pager.current;
    if (!el || !el.clientWidth) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    if (i !== visible) setVisible(i);
  }

  const shownWeek = weeks[Math.min(visible, weeks.length - 1)] ?? weekStart(today);
  const month = fmt(parseDateKey(addDays(shownWeek, 3)), { month: "long", year: "numeric" });
  const away = date !== today || visible !== weeks.length - 1;

  return (
    <div className="week-wrap">
      <div className="week-head">
        <span className="week-month">{month}</span>
        {away && (
          <button
            className="week-today"
            onClick={() => {
              onChange(today);
              const el = pager.current;
              if (el) el.scrollTo({ left: (weeks.length - 1) * el.clientWidth, behavior: "smooth" });
            }}
          >
            {t("date.today")}
          </button>
        )}
      </div>
      <div className="week-pager" ref={pager} onScroll={onScroll} role="tablist" aria-label={t("today.pickDate")}>
        {weeks.map((monday, wi) => (
          <div className="week" key={monday} aria-hidden={Math.abs(wi - visible) > 1 ? true : undefined}>
            {Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((d) => {
              const day = parseDateKey(d);
              const future = d > today;
              const selected = d === date;
              return (
                <button
                  key={d}
                  role="tab"
                  aria-selected={selected}
                  className={`week-day ${selected ? "selected" : ""} ${d === today ? "today" : ""}`}
                  disabled={future}
                  tabIndex={Math.abs(wi - visible) > 0 ? -1 : undefined}
                  onClick={() => onChange(d)}
                  aria-label={fmt(day, { weekday: "long", month: "long", day: "numeric" })}
                >
                  <span className="week-dow">{fmt(day, { weekday: "short" })}</span>
                  <span className="week-num">{day.getDate()}</span>
                  <span className={`week-dot ${hasEntries(d) ? "on" : ""}`} aria-hidden="true" />
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
