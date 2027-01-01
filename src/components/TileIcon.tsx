// Little animated, coloured icons for the Diary's meal, water and weight cards. Drawn in SVG; the
// motion is CSS (see "Tile icons" in styles.css), so it stops with the Animations switch.

export type TileKind = "breakfast" | "lunch" | "dinner" | "snack" | "water" | "weight" | "exercise";

const STEAM = (x: number, delay: number) => (
  <path className="ti-steam" style={{ animationDelay: `${delay}s` }} d={`M${x} 14 q-3 -4 0 -8 q3 -4 0 -8`} fill="none" stroke="#c9b8a6" strokeWidth="2.6" strokeLinecap="round" />
);

export function TileIcon({ kind, size = 34 }: { kind: TileKind; size?: number }) {
  return (
    <svg className={`tile-icon ti-${kind}`} width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      {kind === "breakfast" && (
        <>
          <g transform="translate(4 0)">
            {STEAM(14, 0)}
            {STEAM(21, 0.6)}
            {STEAM(28, 1.2)}
          </g>
          <path d="M9 20h26v10a11 11 0 0 1-11 11h-4A11 11 0 0 1 9 30Z" fill="#ffffff" stroke="#8a5a3b" strokeWidth="2.6" strokeLinejoin="round" />
          <path d="M35 23h2.5a5 5 0 0 1 0 10H34" fill="none" stroke="#8a5a3b" strokeWidth="2.6" strokeLinecap="round" />
          <ellipse cx="22" cy="21" rx="12" ry="2.6" fill="#8a5a3b" />
          <path d="M14 29c2 2 4 3 8 3" fill="none" stroke="#ffc43d" strokeWidth="2.4" strokeLinecap="round" />
        </>
      )}
      {kind === "lunch" && (
        <>
          <g className="ti-leaves">
            <ellipse className="ti-leaf" cx="16" cy="19" rx="7" ry="4.5" fill="#58d683" transform="rotate(-25 16 19)" />
            <ellipse className="ti-leaf" cx="30" cy="18" rx="7" ry="4.5" fill="#2bb35a" transform="rotate(22 30 18)" style={{ animationDelay: "0.3s" }} />
            <circle className="ti-leaf" cx="23" cy="16" r="4" fill="#f43f7e" style={{ animationDelay: "0.6s" }} />
            <circle cx="33" cy="23" r="2.6" fill="#ffc43d" />
            <circle cx="13" cy="24" r="2.4" fill="#ff8a1f" />
          </g>
          <path d="M6 24h36a18 14 0 0 1-36 0Z" fill="#ffffff" stroke="#2bb35a" strokeWidth="2.6" strokeLinejoin="round" />
          <path d="M14 40h20" stroke="#2bb35a" strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}
      {kind === "dinner" && (
        <>
          {STEAM(17, 0.2)}
          {STEAM(24, 0.9)}
          {STEAM(31, 1.5)}
          <path d="M6 22h36a18 16 0 0 1-36 0Z" fill="#ff8a1f" stroke="#d96a00" strokeWidth="2.6" strokeLinejoin="round" />
          <ellipse cx="24" cy="22.5" rx="17" ry="3.2" fill="#ffd9a8" />
          <circle cx="18" cy="22.5" r="2" fill="#2bb35a" />
          <circle cx="28" cy="22" r="1.8" fill="#2bb35a" />
          <path d="M34 8 40 20" stroke="#c98a00" strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}
      {kind === "snack" && (
        <g className="ti-apple">
          <path d="M24 16c-3-2-6-3-9-2-6 2-8 9-6 16 2 6 6 11 10 11 2 0 3-1 5-1s3 1 5 1c4 0 8-5 10-11 2-7 0-14-6-16-3-1-6 0-9 2Z" fill="#f43f7e" stroke="#c81e5b" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M24 16c0-4 1-7 3-9" fill="none" stroke="#8a5a3b" strokeWidth="2.6" strokeLinecap="round" />
          <path className="ti-apple-leaf" d="M26 10c3-4 8-4 10-3-2 4-6 5-10 3Z" fill="#2bb35a" />
          <ellipse className="ti-shine" cx="16" cy="24" rx="2.6" ry="4.5" fill="#ffffff" opacity="0.7" transform="rotate(20 16 24)" />
        </g>
      )}
      {kind === "water" && (
        <>
          <ellipse className="ti-ripple" cx="24" cy="41" rx="14" ry="3.2" fill="none" stroke="#38bdf8" strokeWidth="2.2" />
          <g className="ti-drop">
            <path d="M24 6c-1 5-4 9-8 13a11 11 0 1 0 16 0c-4-4-7-8-8-13Z" fill="#38bdf8" stroke="#0ea5e9" strokeWidth="2.4" strokeLinejoin="round" />
            <path d="M18 27a6 6 0 0 0 4 6" fill="none" stroke="#ffffff" strokeWidth="2.6" strokeLinecap="round" opacity="0.8" />
          </g>
        </>
      )}
      {kind === "weight" && (
        <>
          <rect x="6" y="10" width="36" height="32" rx="10" fill="#ffffff" stroke="#f43f7e" strokeWidth="2.6" />
          <path d="M14 22a10 10 0 0 1 20 0Z" fill="#fde4ee" stroke="#f43f7e" strokeWidth="2" strokeLinejoin="round" />
          <path className="ti-needle" d="M24 22 24 14" stroke="#c81e5b" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="24" cy="22" r="2.2" fill="#c81e5b" />
          <path d="M17 33h14" stroke="#f9a8c7" strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}
      {kind === "exercise" && (
        <>
          <g className="ti-flame">
            <path d="M24 6c2 6 9 9 9 19a9 9 0 0 1-18 0c0-4 2-7 4-9 0 3 1 5 3 6 0-6 0-11 2-16Z" fill="#ff8a1f" stroke="#e5590a" strokeWidth="2.4" strokeLinejoin="round" />
            <path d="M24 24c1.5 2.5 4 3.5 4 7a4 4 0 0 1-8 0c0-2 1-3.5 2-4.5 0 1.5.5 2.5 1.5 3 0-2.5 0-4 .5-5.5Z" fill="#ffc43d" />
          </g>
          <path d="M8 40h8M32 40h8" stroke="#ffb27a" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M14 43h20" stroke="#ff8a1f" strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}
