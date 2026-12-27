export type Service = {
  id: string;
  icon: string;
  gradient: string;
  badge: string;
  core?: boolean;
};

export const SERVICES: Service[] = [
  {
    id: "chat",
    icon: "💬",
    gradient: "from-violet-500/15 to-indigo-500/15 text-violet-400 border-violet-500/20",
    badge: "bg-violet-500/10 text-violet-400 border-violet-500/20",
    core: true,
  },
  {
    id: "code",
    icon: "💻",
    gradient: "from-emerald-500/15 to-teal-500/15 text-emerald-400 border-emerald-500/20",
    badge: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
    core: true,
  },
  {
    id: "image",
    icon: "🎨",
    gradient: "from-fuchsia-500/15 to-pink-500/15 text-fuchsia-400 border-fuchsia-500/20",
    badge: "bg-fuchsia-500/10 text-fuchsia-400 border-fuchsia-500/20",
    core: true,
  },
  {
    id: "edit",
    icon: "🖼️",
    gradient: "from-pink-500/15 to-rose-500/15 text-pink-400 border-pink-500/20",
    badge: "bg-pink-500/10 text-pink-400 border-pink-500/20",
    core: true,
  },
  {
    id: "search",
    icon: "🔍",
    gradient: "from-sky-500/15 to-cyan-500/15 text-sky-400 border-sky-500/20",
    badge: "bg-sky-500/10 text-sky-400 border-sky-500/20",
    core: true,
  },
  {
    id: "text",
    icon: "✍️",
    gradient: "from-amber-500/15 to-orange-500/15 text-amber-400 border-amber-500/20",
    badge: "bg-amber-500/10 text-amber-400 border-amber-500/20",
    core: true,
  },
  {
    id: "translate",
    icon: "🌐",
    gradient: "from-blue-500/15 to-indigo-500/15 text-blue-400 border-blue-500/20",
    badge: "bg-blue-500/10 text-blue-400 border-blue-500/20",
  },
  {
    id: "food",
    icon: "🍳",
    gradient: "from-orange-500/15 to-amber-500/15 text-orange-400 border-orange-500/20",
    badge: "bg-orange-500/10 text-orange-400 border-orange-500/20",
  },
  {
    id: "travel",
    icon: "✈️",
    gradient: "from-teal-500/15 to-emerald-500/15 text-teal-400 border-teal-500/20",
    badge: "bg-teal-500/10 text-teal-400 border-teal-500/20",
  },
  {
    id: "health",
    icon: "💪",
    gradient: "from-rose-500/15 to-pink-500/15 text-rose-400 border-rose-500/20",
    badge: "bg-rose-500/10 text-rose-400 border-rose-500/20",
  },
  {
    id: "doc",
    icon: "📄",
    gradient: "from-cyan-500/15 to-sky-500/15 text-cyan-400 border-cyan-500/20",
    badge: "bg-cyan-500/10 text-cyan-400 border-cyan-500/20",
    core: true,
  },
  {
    id: "deep",
    icon: "🧠",
    gradient: "from-indigo-500/15 to-blue-500/15 text-indigo-400 border-indigo-500/20",
    badge: "bg-indigo-500/10 text-indigo-400 border-indigo-500/20",
    core: true,
  },
  {
    id: "learn",
    icon: "📚",
    gradient: "from-purple-500/15 to-violet-500/15 text-purple-400 border-purple-500/20",
    badge: "bg-purple-500/10 text-purple-400 border-purple-500/20",
  },
];

export const SERVICE_MAP: Record<string, Service> = Object.fromEntries(SERVICES.map((s) => [s.id, s]));

export const AUTO = "auto";

export const SERVICE_IDS = SERVICES.map((s) => s.id);

export function isServiceId(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(SERVICE_MAP, id);
}

export const IMAGE_STYLES = ["real", "cartoon", "anime", "oil", "3d", "logo"] as const;
export const IMAGE_SIZES = ["square", "wide", "tall"] as const;
