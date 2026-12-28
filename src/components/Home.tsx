"use client";

import type { ReactNode } from "react";
import { useApp } from "./AppProvider";
import { LogoMark } from "./Logo";
import { serviceText } from "@/lib/i18n";
import { SERVICES } from "@/lib/services";
import { STARTER_ICONS, SparkIcon } from "./Icons";
import type { HistoryItem } from "@/lib/types";

type Props = {
  onPick: (id: string) => void;
  onPickPrompt: (id: string, prompt: string) => void;
  onOpen?: (id: string) => void;
  history?: HistoryItem[];
  children: ReactNode;
};

function ChatIcon({ className = "w-3 h-3" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
    </svg>
  );
}

const HERO_GREETINGS: Record<string, string> = {
  ar: "بماذا يمكنني مساعدتك اليوم؟",
  en: "How can I help you today?",
  fr: "Comment puis-je vous aider aujourd'hui ?",
  es: "¿En qué puedo ayudarte hoy?",
  de: "Wie kann ich dir heute helfen?",
  tr: "Bugün sana nasıl yardımcı olabilirim?",
  it: "Come posso aiutarti oggi?",
  ru: "Чем я могу вам помочь сегодня?",
};

const PROMPT_STARTERS: Record<string, { id: string; icon: string; title: string; prompt: string }[]> = {
  ar: [
    {
      id: "code",
      icon: "💻",
      title: "برمجة وتطوير كود",
      prompt: "اكتب دالة JavaScript احترافية مع شرح الأداء وأفضل الممارسات",
    },
    {
      id: "image",
      icon: "🎨",
      title: "توليد صور وتصاميم",
      prompt: "صمم لوغو عصري وبسيط لشركة تقنية ناشئة بدقة عالية 8k",
    },
    {
      id: "search",
      icon: "🔍",
      title: "بحث ذكي مع المصادر",
      prompt: "ما هي أحدث التطورات العالمية في أبحاث الذكاء الاصطناعي هذا الشهر؟",
    },
    {
      id: "text",
      icon: "✍️",
      title: "صياغة وتحرير نصوص",
      prompt: "اكتب رسالة بريد إلكتروني رسمية واحترافية لطلب شراكة عمل",
    },
  ],
  en: [
    {
      id: "code",
      icon: "💻",
      title: "Code & Engineering",
      prompt: "Write a high-performance TypeScript debounce function with tests",
    },
    {
      id: "image",
      icon: "🎨",
      title: "Creative Image Studio",
      prompt: "Minimalist futuristic architecture in a lush forest at golden hour, 8k",
    },
    {
      id: "search",
      icon: "🔍",
      title: "Live Web Research",
      prompt: "What are the latest breakthroughs in clean energy this year?",
    },
    {
      id: "text",
      icon: "✍️",
      title: "Writing & Strategy",
      prompt: "Draft a compelling executive summary for a new product launch",
    },
  ],
  fr: [
    {
      id: "code",
      icon: "💻",
      title: "Code et Ingénierie",
      prompt: "Écris une fonction TypeScript propre pour valider un formulaire",
    },
    {
      id: "image",
      icon: "🎨",
      title: "Génération d'images",
      prompt: "Logo minimaliste et moderne pour une startup d'IA, fond noir, 8k",
    },
    {
      id: "search",
      icon: "🔍",
      title: "Recherche Web en direct",
      prompt: "Quelles sont les dernières actualités sur l'informatique quantique ?",
    },
    {
      id: "text",
      icon: "✍️",
      title: "Rédaction professionnelle",
      prompt: "Rédige un e-mail professionnel pour proposer une collaboration",
    },
  ],
};

export function Home({ onPick, onPickPrompt, onOpen, history = [], children }: Props) {
  const { t, locale } = useApp();
  const greeting = HERO_GREETINGS[locale] ?? HERO_GREETINGS.ar;
  const starters = PROMPT_STARTERS[locale] ?? PROMPT_STARTERS.en;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-3xl px-4 py-6 md:py-12">
        {/* Sleek Hero Header */}
        <div className="fade-up text-center">
          {/* Glowing Pill Badge */}
          <div className="inline-flex items-center gap-2 rounded-full border border-violet-500/20 bg-violet-500/10 px-3.5 py-1 text-xs font-semibold text-violet-600 dark:text-violet-300 shadow-xs mb-5">
            <span className="h-2 w-2 rounded-full bg-violet-500 animate-pulse" />
            <span>Nova AI 3.0</span>
            <span className="opacity-40">•</span>
            <span className="font-normal opacity-90">{t("tagline")}</span>
          </div>

          <div className="mx-auto w-fit mb-2.5">
            <LogoMark size={48} className="drop-shadow-[0_10px_25px_rgba(139,92,246,0.3)]" />
          </div>

          <h1 className="text-2xl sm:text-3xl md:text-4xl font-black tracking-tight text-slate-900 dark:text-white leading-tight">
            {greeting}
          </h1>

          <p className="mx-auto mt-2.5 max-w-xl text-sm md:text-base font-normal text-slate-500 dark:text-slate-400">
            محادثات ذكية فائقة الدقة، بحث حي ومصادر حقيقية، كتابة كود، وتوليد صور احترافية.
          </p>

          {/* Centered Composer Command Box */}
          <div className="mx-auto mt-5 md:mt-7 max-w-3xl text-start">
            {children}
          </div>
        </div>

        {/* Recent Conversations Row on Home (Quick Access) */}
        {history.length > 0 && (
          <div className="mt-5 max-w-3xl mx-auto text-start">
            <div className="flex items-center gap-1.5 mb-2 px-1 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
              <ChatIcon className="w-3 h-3" />
              <span>{t("history")}:</span>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-1.5">
              {history.slice(0, 6).map((h) => (
                <button
                  key={h.id}
                  onClick={() => onOpen?.(h.id)}
                  className="flex items-center gap-2 shrink-0 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-[#121522]/80 px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:border-violet-400 dark:hover:border-violet-500 hover:bg-slate-50 dark:hover:bg-white/[0.05] transition cursor-pointer max-w-[220px]"
                >
                  <span className="truncate flex-1 text-start">{h.title}</span>
                  <span className="text-[10px] text-slate-400">↵</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 4 Professional Prompt Starter Cards */}
        <div className="mt-5 md:mt-6 grid grid-cols-2 gap-2 md:gap-2.5">
          {starters.map((item, idx) => {
            const Icon = STARTER_ICONS[item.id] ?? SparkIcon;
            return (
              <button
                key={item.id + idx}
                onClick={() => onPickPrompt(item.id, item.prompt)}
                className="glass-card glow-hover group flex flex-col items-start gap-1.5 rounded-2xl p-3 md:p-3.5 text-start transition-all cursor-pointer active:scale-[0.98]"
              >
                <span className="grid h-8 w-8 place-items-center rounded-xl bg-violet-500/10 text-violet-500 ring-1 ring-violet-500/15 transition-colors group-hover:bg-violet-500/15 dark:text-violet-300">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="text-[11.5px] md:text-xs font-bold leading-tight text-slate-900 dark:text-slate-100 group-hover:text-violet-500 dark:group-hover:text-violet-400 transition-colors">
                  {item.title}
                </span>
                <p className="hidden sm:block text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                  {item.prompt}
                </p>
              </button>
            );
          })}
        </div>

        {/* Modern Pills Row for Additional AI Modes */}
        <div className="mt-6 border-t border-slate-200/80 dark:border-white/[0.06] pt-5">
          <div className="text-center text-[11px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-3">
            {t("services")}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {SERVICES.map((s) => {
              const text = serviceText(locale, s.id);
              return (
                <button
                  key={s.id}
                  onClick={() => onPick(s.id)}
                  className="flex items-center gap-1.5 rounded-full border border-slate-200/80 dark:border-white/[0.08] bg-white/70 dark:bg-[#111420]/70 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-violet-400 dark:hover:border-violet-500 hover:bg-slate-50 dark:hover:bg-white/[0.08] transition shadow-2xs cursor-pointer"
                >
                  <span className="text-sm leading-none">{s.icon}</span>
                  <span>{text.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
