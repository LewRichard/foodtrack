import { useMemo } from "react";
import { dayPart, seasonFor } from "../lib/motion.ts";
import { todayKey } from "../lib/dates.ts";

// Background decoration for the Diary: a soft glow for the time of day, a few food icons drifting
// slowly, and festive touches around Tết and Christmas. Purely decorative: hidden from screen readers
// and never in the way of taps.

const FOOD_SHAPES = [
  // leaf
  '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10Z" fill="#2bb35a"/>',
  // apple
  '<path d="M12 20.9c1.5 0 2.8 1.1 4 1.1 3 0 6-8 6-12.2A4.9 4.9 0 0 0 17 5c-2.2 0-4 1.4-5 2-1-.6-2.8-2-5-2a4.9 4.9 0 0 0-5 4.8C2 14 5 22 8 22c1.3 0 2.5-1.1 4-1.1Z" fill="#f43f7e"/><path d="M10 2c1 .5 2 2 2 5" stroke="#1e8f45" stroke-width="2" fill="none" stroke-linecap="round"/>',
  // water drop
  '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5S12.5 5.5 12 3c-.5 2.5-2 4.9-4 6.5S5 13 5 15a7 7 0 0 0 7 7Z" fill="#38bdf8"/>',
  // star
  '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1Z" fill="#ffc43d"/>',
  // carrot
  '<path d="M3 21 14 10l3 3L6 20.5Z" fill="#ff8a1f"/><path d="M14 10c0-3 1-5 3-6M17 13c3 0 5-1 6-3M15.5 11.5 20 7" stroke="#2bb35a" stroke-width="2" fill="none" stroke-linecap="round"/>',
  // egg
  '<ellipse cx="12" cy="13" rx="7" ry="9" fill="#fff4d6"/><circle cx="12" cy="14" r="3.5" fill="#ffc43d"/>',
];

const TET_SHAPES = [
  // apricot blossom (hoa mai)
  '<g fill="#ffc43d">' +
    [0, 72, 144, 216, 288].map((a) => `<ellipse cx="12" cy="6.5" rx="3.4" ry="5" transform="rotate(${a} 12 12)"/>`).join("") +
    '</g><circle cx="12" cy="12" r="2.4" fill="#e0591f"/>',
  // red envelope (lì xì)
  '<rect x="5" y="3" width="14" height="18" rx="2.5" fill="#e0262d"/><path d="M5 7.5 12 11l7-3.5" stroke="#b01319" stroke-width="1.5" fill="none"/><circle cx="12" cy="11.5" r="2.2" fill="#ffc43d"/>',
];

const SNOW = '<g stroke="#ffffff" stroke-width="2" stroke-linecap="round"><path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/></g>';

function Piece({ shape, i, kind }: { shape: string; i: number; kind: "float" | "fall" }) {
  // Spread pieces across the screen with fixed pseudo-random positions and timings.
  const left = (i * 37 + 11) % 100;
  const size = kind === "fall" ? 14 + ((i * 7) % 12) : 18 + ((i * 5) % 10);
  const delay = -((i * 2.3) % 14);
  const duration = kind === "fall" ? 11 + ((i * 3) % 7) : 16 + ((i * 5) % 10);
  const top = kind === "float" ? (i * 53 + 17) % 88 : -10;
  return (
    <span
      className={`decor-piece ${kind}`}
      style={{ left: `${left}%`, top: `${top}%`, width: size, height: size, animationDelay: `${delay}s`, animationDuration: `${duration}s` }}
      dangerouslySetInnerHTML={{ __html: `<svg viewBox="0 0 24 24" width="100%" height="100%">${shape}</svg>` }}
    />
  );
}

export default function Decor({ date = todayKey() }: { date?: string }) {
  const part = dayPart(new Date().getHours());
  const season = seasonFor(date);
  const pieces = useMemo(() => {
    const food = Array.from({ length: 7 }, (_, i) => <Piece key={`f${i}`} shape={FOOD_SHAPES[i % FOOD_SHAPES.length]} i={i} kind="float" />);
    if (season === "tet") return [...food.slice(0, 4), ...Array.from({ length: 10 }, (_, i) => <Piece key={`t${i}`} shape={TET_SHAPES[i % 3 === 2 ? 1 : 0]} i={i + 3} kind="fall" />)];
    if (season === "christmas") return [...food.slice(0, 4), ...Array.from({ length: 14 }, (_, i) => <Piece key={`s${i}`} shape={SNOW} i={i + 5} kind="fall" />)];
    return food;
  }, [season]);

  return (
    <div className={`decor decor-${part} ${season ? `decor-${season}` : ""}`} aria-hidden="true">
      <span className="decor-sky" />
      {part === "night" && (
        <span className="decor-stars">
          {Array.from({ length: 12 }, (_, i) => (
            <i key={i} style={{ left: `${(i * 29 + 7) % 100}%`, top: `${(i * 17 + 5) % 26}%`, animationDelay: `${-(i % 5) * 0.7}s` }} />
          ))}
        </span>
      )}
      {(part === "morning" || part === "day") && <span className="decor-sun" />}
      {part === "night" && <span className="decor-moon" />}
      {pieces}
    </div>
  );
}
