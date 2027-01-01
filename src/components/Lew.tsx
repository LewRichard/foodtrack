// Bino, FoodTrack's AI nutritionist, drawn as a small friendly character: a round green body with a
// leaf on top. Poses let the guide point at things or celebrate. Pure SVG, so it stays sharp and
// follows the theme without image files.

export type LewPose = "wave" | "point" | "think" | "cheer" | "sleep";

export function Lew({
  pose = "wave",
  size = 120,
  className = "",
  outfit = null,
}: {
  pose?: LewPose;
  size?: number;
  className?: string;
  outfit?: string | null;
}) {
  return (
    <svg className={`lew lew-${pose} ${className}`} width={size} height={size * 1.06} viewBox="0 0 160 170" aria-hidden="true">
      <defs>
        <linearGradient id="lew-body" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor="#7ee39c" />
          <stop offset="100%" stopColor="#2bb35a" />
        </linearGradient>
        <linearGradient id="lew-leaf" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#4cd97b" />
          <stop offset="100%" stopColor="#1f8f45" />
        </linearGradient>
      </defs>

      <ellipse className="lew-shadow" cx="80" cy="160" rx="40" ry="6" />

      <g className="lew-figure">
        {/* leaf sprout (sways) */}
        <g className="lew-leaf">
          <path d="M80 40 C80 30 79 24 76 18" className="lew-stem" />
          <path d="M77 22 C66 8 50 10 46 14 C52 26 66 30 77 22 Z" fill="url(#lew-leaf)" />
          <path d="M79 26 C88 12 104 12 108 17 C101 28 88 31 79 26 Z" fill="url(#lew-leaf)" opacity="0.85" />
        </g>

        {/* arms (behind the body) */}
        <g className="lew-arm lew-arm-left">
          <path d={pose === "cheer" ? "M40 92 C26 80 22 64 24 54" : "M40 98 C28 106 24 116 26 124"} className="lew-limb" />
          <circle cx={pose === "cheer" ? 24 : 26} cy={pose === "cheer" ? 52 : 126} r="8" fill="#2bb35a" />
        </g>
        <g className="lew-arm lew-arm-right">
          <path d={ARM_RIGHT[pose].path} className="lew-limb" />
          <circle cx={ARM_RIGHT[pose].hand[0]} cy={ARM_RIGHT[pose].hand[1]} r="8" fill="#2bb35a" />
        </g>

        {/* body */}
        <path d="M80 38 C112 38 128 64 128 96 C128 130 106 148 80 148 C54 148 32 130 32 96 C32 64 48 38 80 38 Z" fill="url(#lew-body)" />
        <ellipse cx="66" cy="62" rx="16" ry="9" fill="#ffffff" opacity="0.28" transform="rotate(-20 66 62)" />

        {/* face */}
        <g className="lew-eyes">
          {pose === "cheer" ? (
            <>
              <path d="M57 91 Q64 81 71 91" className="lew-mouth" />
              <path d="M89 91 Q96 81 103 91" className="lew-mouth" />
            </>
          ) : pose === "sleep" ? (
            <>
              <path d="M57 88 Q64 95 71 88" className="lew-mouth" />
              <path d="M89 88 Q96 95 103 88" className="lew-mouth" />
            </>
          ) : (
            <>
              <ellipse cx="64" cy="88" rx="7" ry="9" fill="#171513" />
              <ellipse cx="96" cy="88" rx="7" ry="9" fill="#171513" />
              <circle cx={pose === "think" ? 67 : 66.5} cy={pose === "think" ? 83 : 84.5} r="2.4" fill="#fff" />
              <circle cx={pose === "think" ? 99 : 98.5} cy={pose === "think" ? 83 : 84.5} r="2.4" fill="#fff" />
            </>
          )}
        </g>
        <ellipse cx="51" cy="104" rx="8" ry="5" fill="#ff9fb4" opacity="0.8" />
        <ellipse cx="109" cy="104" rx="8" ry="5" fill="#ff9fb4" opacity="0.8" />
        {pose === "sleep" ? (
          <ellipse cx="80" cy="110" rx="5" ry="3.5" fill="#171513" />
        ) : pose === "think" ? (
          <ellipse cx="82" cy="110" rx="4.5" ry="5" fill="#171513" />
        ) : pose === "cheer" ? (
          <path d="M68 104 C72 118 88 118 92 104 Z" fill="#171513" />
        ) : (
          <path d="M68 105 C74 116 86 116 92 105" className="lew-mouth" />
        )}
        {outfit && <Outfit id={outfit} />}
      </g>

      {pose === "think" && (
        <g className="lew-bubbles">
          <circle cx="132" cy="44" r="4" />
          <circle cx="142" cy="30" r="6" />
        </g>
      )}
      {pose === "sleep" && (
        <g className="lew-zzz" fill="#8a8398" fontFamily="inherit" fontWeight="800">
          <text x="118" y="46" fontSize="18">z</text>
          <text x="132" y="30" fontSize="24">z</text>
        </g>
      )}
      {pose === "cheer" && (
        <g className="lew-sparks">
          <path d="M18 26 l4 8 l8 4 l-8 4 l-4 8 l-4 -8 l-8 -4 l8 -4 Z" />
          <path d="M140 60 l3 6 l6 3 l-6 3 l-3 6 l-3 -6 l-6 -3 l6 -3 Z" />
        </g>
      )}
    </svg>
  );
}

const ARM_RIGHT: Record<LewPose, { path: string; hand: [number, number] }> = {
  wave: { path: "M120 92 C134 82 138 66 136 54", hand: [136, 52] },
  point: { path: "M122 98 C134 96 144 94 152 92", hand: [152, 92] },
  think: { path: "M120 98 C132 106 136 116 134 124", hand: [134, 126] },
  cheer: { path: "M120 92 C134 80 138 64 136 54", hand: [136, 52] },
  sleep: { path: "M120 98 C128 108 130 118 128 126", hand: [128, 128] },
};

/** Bino's accessories from the outfit shop, drawn over the body. */
function Outfit({ id }: { id: string }) {
  switch (id) {
    case "hat": // conical hat
      return (
        <g>
          <path d="M34 50 L80 10 L126 50 Q80 60 34 50 Z" fill="#EFCB7A" stroke="#B9872F" strokeWidth="3" strokeLinejoin="round" />
          <path d="M57 30 L103 30 M47 40 L113 40" stroke="#D3A651" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      );
    case "beanie":
      return (
        <g>
          <path d="M44 56 Q44 14 80 14 Q116 14 116 56 Z" fill="#F43F7E" />
          <rect x="40" y="48" width="80" height="14" rx="7" fill="#C81E5B" />
          <circle cx="80" cy="12" r="9" fill="#FFD1E1" />
        </g>
      );
    case "bow":
      return (
        <g>
          <path d="M104 44 L88 34 L90 56 Z M104 44 L122 34 L120 56 Z" fill="#FF7EB6" stroke="#D94C8E" strokeWidth="2.5" strokeLinejoin="round" />
          <circle cx="104" cy="45" r="6" fill="#D94C8E" />
        </g>
      );
    case "glasses":
      return (
        <g fill="rgb(255 255 255 / 0.22)" stroke="#171513" strokeWidth="4">
          <circle cx="64" cy="88" r="13" />
          <circle cx="96" cy="88" r="13" />
          <path d="M77 86 Q80 83 83 86" fill="none" />
        </g>
      );
    case "crown":
      return (
        <g>
          <path d="M50 48 L54 20 L67 34 L80 12 L93 34 L106 20 L110 48 Z" fill="#FFC43D" stroke="#C98A00" strokeWidth="3" strokeLinejoin="round" />
          <circle cx="80" cy="36" r="4.5" fill="#F43F7E" />
          <circle cx="64" cy="40" r="3.5" fill="#38BDF8" />
          <circle cx="96" cy="40" r="3.5" fill="#38BDF8" />
        </g>
      );
    default:
      return null;
  }
}
