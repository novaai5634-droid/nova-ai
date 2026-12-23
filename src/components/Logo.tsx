import { useId } from "react";

export function LogoMark({ size = 36, className = "" }: { size?: number; className?: string }) {
  const raw = useId().replace(/[:]/g, "");
  const g1 = `g1_${raw}`;
  const g2 = `g2_${raw}`;
  const glow = `gw_${raw}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      className={className}
      role="img"
      aria-label="Nova AI"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id={g1} x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8b5cf6" />
          <stop offset="45%" stopColor="#6366f1" />
          <stop offset="100%" stopColor="#06b6d4" />
        </linearGradient>
        <linearGradient id={g2} x1="44" y1="4" x2="4" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="60%" stopColor="#a855f7" />
          <stop offset="100%" stopColor="#ec4899" />
        </linearGradient>
        <filter id={glow} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" result="blur" />
          <feComposite in="SourceGraphic" in2="blur" operator="over" />
        </filter>
      </defs>

      {/* Ambient background container with subtle glass bevel */}
      <rect
        x="3"
        y="3"
        width="42"
        height="42"
        rx="13"
        className="fill-slate-900/10 dark:fill-white/[0.04] stroke-slate-200/80 dark:stroke-white/10"
        strokeWidth="1"
      />

      {/* Futuristic Nova Core: 4-Point Precision Celestial Spark */}
      <path
        d="M24 8C24.8 17.2 26.8 19.2 36 20C26.8 20.8 24.8 22.8 24 32C23.2 22.8 21.2 20.8 12 20C21.2 19.2 23.2 17.2 24 8Z"
        fill={`url(#${g1})`}
        transform="translate(0, 4)"
      />

      {/* Subtle intersecting geometric diamond refraction */}
      <path
        d="M24 18L30 24L24 30L18 24Z"
        fill="#ffffff"
        fillOpacity="0.85"
        transform="translate(0, 4)"
      />

      {/* Small celestial satellite beacon */}
      <circle cx="36" cy="12" r="2.2" fill={`url(#${g2})`} />
      <circle cx="12" cy="36" r="1.5" fill="#38bdf8" opacity="0.8" />
    </svg>
  );
}

export function LogoFull({ size = 32, tagline }: { size?: number; tagline?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark size={size} />
      <div className="leading-tight select-none">
        <div className="flex items-center gap-1.5 font-black tracking-tight text-slate-900 dark:text-white text-lg">
          <span>Nova</span>
          <span className="bg-gradient-to-r from-violet-500 via-indigo-400 to-cyan-400 bg-clip-text text-transparent font-extrabold">
            AI
          </span>
          <span className="rounded-md bg-violet-500/10 dark:bg-violet-400/10 border border-violet-500/20 px-1.5 py-0.2 text-[10px] font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-300">
            PRO
          </span>
        </div>
        {tagline ? (
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate max-w-[170px]">
            {tagline}
          </div>
        ) : null}
      </div>
    </div>
  );
}
