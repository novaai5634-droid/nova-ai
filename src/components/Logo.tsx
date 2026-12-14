import { useId } from "react";

export function LogoMark({ size = 40 }: { size?: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="شعار Nova AI">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2563eb" />
          <stop offset="0.55" stopColor="#06b6d4" />
          <stop offset="1" stopColor="#38bdf8" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill={`url(#${id})`} />
      <path d="M24 28v-4a8 8 0 0 1 16 0v4" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M15 28h34l-3 20a4 4 0 0 1-4 3.5H22a4 4 0 0 1-4-3.5z" fill="#fff" />
      <path d="M32 31l2.2 5.8L40 39l-5.8 2.2L32 47l-2.2-5.8L24 39l5.8-2.2z" fill="#0ea5e9" />
    </svg>
  );
}

export function LogoFull({ size = 40 }: { size?: number }) {
  return (
    <div className="flex items-center gap-3">
      <LogoMark size={size} />
      <div className="leading-tight">
        <div className="text-xl font-extrabold tracking-tight text-slate-900">
          Nova <span className="bg-gradient-to-l from-sky-500 to-cyan-400 bg-clip-text text-transparent">AI</span>
        </div>
        <div className="text-[11px] text-slate-500">كلشي فمكان واحد</div>
      </div>
    </div>
  );
}
