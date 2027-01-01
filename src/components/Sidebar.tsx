"use client";

import { useEffect, useMemo, useState } from "react";
import { useApp } from "./AppProvider";
import { LogoFull } from "./Logo";
import { LogOutIcon, MoonIcon, SunIcon } from "./Icons";
import { LOCALES, serviceText, type Locale } from "@/lib/i18n";
import { SERVICES, SERVICE_MAP } from "@/lib/services";
import type { HistoryItem, Me } from "@/lib/types";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type Props = {
  me: Me;
  serviceId: string;
  convId: string | null;
  history: HistoryItem[];
  open: boolean;
  onClose: () => void;
  onHome: () => void;
  onNewChat: () => void;
  onPick: (id: string) => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onLogout: () => void;
};

function PlusIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14" />
      <path d="M12 5v14" />
    </svg>
  );
}

function TrashIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 6h18" />
      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    </svg>
  );
}

function SearchIcon({ className = "w-3.5 h-3.5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}

export function Sidebar({
  me,
  serviceId,
  convId,
  history,
  open,
  onClose,
  onHome,
  onNewChat,
  onPick,
  onOpen,
  onDelete,
  onLogout,
}: Props) {
  const { t, locale, setLocale, theme, toggleTheme } = useApp();
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [providers, setProviders] = useState<string[]>([]);
  const [search, setSearch] = useState("");

  useEffect(() => {
    fetch("/api/auth/providers")
      .then((res) => res.json())
      .then((data: { providers?: string[] }) => setProviders(data.providers ?? []))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const filteredHistory = useMemo(() => {
    if (!search.trim()) return history;
    const q = search.toLowerCase();
    return history.filter((h) => h.title.toLowerCase().includes(q));
  }, [history, search]);

  return (
    <>
      {/* Mobile Backdrop */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

    <aside
      className={`fixed inset-y-0 start-0 z-50 flex w-72 shrink-0 flex-col h-dvh max-h-dvh overflow-hidden border-e border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#0c0e17] backdrop-blur-2xl transition-transform duration-200 lg:static lg:z-auto ${
        open ? "!translate-x-0 shadow-2xl" : "max-lg:hidden lg:!translate-x-0"
      }`}
    >
      {/* Brand Header */}
      <div className="flex items-center justify-between px-4 pb-3 pt-3.5 border-b border-slate-100 dark:border-white/[0.05]">
        <button
          onClick={onHome}
          className="text-start hover:opacity-85 transition-opacity cursor-pointer"
        >
          <LogoFull size={30} tagline={t("tagline")} />
        </button>

        {/* Mobile close drawer button */}
        <button
          onClick={onClose}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition"
          aria-label="إغلاق"
        >
          ✕
        </button>
      </div>

      {/* New Chat Action */}
      <div className="px-3 pt-3">
        <button
          onClick={onNewChat}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-violet-900/20 hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer"
        >
          <PlusIcon className="w-4 h-4" />
          <span>{t("newChat")}</span>
        </button>
      </div>

      {/* Nav Content */}
      <div className="mt-3 min-h-0 flex-1 overflow-y-auto px-2.5 pb-3">
        {/* Core Services / Tools */}
        <div className="mb-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
          {t("services")}
        </div>
        <div className="space-y-0.5">
          {SERVICES.map((s) => {
            const text = serviceText(locale, s.id);
            const active = serviceId === s.id && !convId;
            return (
              <button
                key={s.id}
                onClick={() => onPick(s.id)}
                className={`group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                  active
                    ? "bg-violet-500/10 text-violet-600 dark:text-violet-300 font-semibold border border-violet-500/20"
                    : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.04]"
                }`}
              >
                <span className="text-base leading-none">{s.icon}</span>
                <span className="truncate flex-1 text-start">{text.name}</span>
              </button>
            );
          })}
        </div>

        {/* History Header & Search */}
        <div className="mb-1.5 mt-5 px-2 flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            {t("history")}
          </span>
          <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">
            ({history.length})
          </span>
        </div>

        {/* Search Input for Past Chats */}
        {history.length > 3 && (
          <div className="mb-2 px-1">
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-white/[0.03] px-2.5 py-1 text-xs text-slate-600 dark:text-slate-300 focus-within:border-violet-500/60">
              <SearchIcon className="w-3 h-3 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ابحث في المحادثات..."
                className="w-full bg-transparent outline-none text-[11px] placeholder:text-slate-400 dark:placeholder:text-slate-500"
              />
              {search && (
                <button onClick={() => setSearch("")} className="text-[10px] text-slate-400 hover:text-slate-600">
                  ✕
                </button>
              )}
            </div>
          </div>
        )}

        {/* Conversations List */}
        {filteredHistory.length === 0 && (
          <p className="px-2 text-xs text-slate-400 dark:text-slate-500 py-2">
            {search ? "لا توجد نتائج مطابقة" : t("emptyHistory")}
          </p>
        )}

        <div className="space-y-0.5">
          {filteredHistory.map((h) => (
            <div
              key={h.id}
              className={`group flex items-center rounded-xl transition ${
                convId === h.id
                  ? "bg-violet-500/10 dark:bg-violet-500/15 text-violet-700 dark:text-violet-200 font-medium border border-violet-500/20"
                  : "text-slate-600 dark:text-slate-400 hover:bg-slate-100/70 dark:hover:bg-white/[0.03]"
              }`}
            >
              <button
                onClick={() => onOpen(h.id)}
                className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-start text-xs font-normal truncate cursor-pointer"
              >
                <span className="text-xs leading-none opacity-80">{SERVICE_MAP[h.service]?.icon ?? "💬"}</span>
                <span className="truncate">{h.title}</span>
              </button>
              <button
                onClick={() => onDelete(h.id)}
                title={t("delete")}
                aria-label={t("delete")}
                className="p-1.5 me-1 text-slate-400 hover:text-rose-500 transition opacity-0 group-hover:opacity-100 cursor-pointer"
              >
                <TrashIcon className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* User & Settings Footer */}
      <div className="shrink-0 border-t border-slate-200/80 dark:border-white/[0.07] p-2.5 space-y-2 bg-slate-50/40 dark:bg-white/[0.01]">
        {/* User Card */}
        <div className="flex items-center gap-2 rounded-xl bg-white dark:bg-white/[0.04] p-2 border border-slate-200/60 dark:border-white/[0.06] shadow-2xs">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-violet-600 to-cyan-500 text-xs font-bold text-white shadow-2xs">
            {me.name.trim().charAt(0).toUpperCase() || "N"}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-bold text-slate-800 dark:text-slate-200">{me.name}</div>
            <div className="truncate text-[10px] text-slate-400 dark:text-slate-500" dir="ltr">
              {me.email}
            </div>
          </div>
          <button
            onClick={toggleTheme}
            title={t("theme")}
            aria-label={t("theme")}
            className="grid h-7 w-7 place-items-center rounded-lg border border-slate-200 dark:border-white/10 text-xs hover:bg-slate-100 dark:hover:bg-white/[0.06] transition cursor-pointer"
          >
            {theme === "dark" ? <SunIcon className="h-4 w-4" /> : <MoonIcon className="h-4 w-4" />}
          </button>
        </div>

        <a
          href="/settings"
          className="flex items-center gap-2 rounded-xl border border-slate-200/70 dark:border-white/[0.07] px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-violet-400/60 hover:text-violet-600 dark:hover:text-violet-300 transition"
        >
          <span aria-hidden="true">⚙️</span>
          <span>{t("settingsTitle")}</span>
        </a>

        {/* Linked Accounts */}
        {providers.length > 0 && (
          <div className="rounded-xl border border-slate-200/60 dark:border-white/[0.05] p-2 bg-white/60 dark:bg-white/[0.02]">
            <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {t("linkAccounts")}
            </div>
            <div className="flex flex-wrap gap-1">
              {providers.map((provider) => {
                const linked = me.accounts?.includes(provider);
                const label = provider.charAt(0).toUpperCase() + provider.slice(1);
                return linked ? (
                  <span
                    key={provider}
                    className="rounded-md bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400"
                  >
                    ✓ {label}
                  </span>
                ) : (
                  <a
                    key={provider}
                    href={`/api/auth/oauth/${provider}?link=1`}
                    className="rounded-md border border-slate-200 dark:border-white/10 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300 hover:border-violet-400 hover:text-violet-500 transition"
                  >
                    + {label}
                  </a>
                );
              })}
            </div>
          </div>
        )}

        {/* Install PWA Prompt Button */}
        {installPrompt && (
          <button
            onClick={async () => {
              try {
                await installPrompt.prompt();
              } finally {
                setInstallPrompt(null);
              }
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-violet-500/20 bg-violet-500/10 px-3 py-1.5 text-xs font-semibold text-violet-600 dark:text-violet-300 hover:bg-violet-500/20 transition cursor-pointer"
          >
            <span>📲</span>
            <span>{t("installApp")}</span>
          </button>
        )}

        {/* Language Row */}
        <div className="flex items-center gap-1.5">
          <select
            value={locale}
            onChange={(e) => setLocale(e.target.value as Locale)}
            aria-label={t("language")}
            className="min-w-0 flex-1 rounded-xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#111420] px-2 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 outline-none focus:border-violet-400 cursor-pointer"
          >
            {LOCALES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </div>

        {/* Prominent Logout Button */}
        <button
          onClick={onLogout}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-300/70 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/25 px-3 py-2 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition cursor-pointer shadow-xs"
        >
          <LogOutIcon className="h-3.5 w-3.5" />
          <span>{t("logout")}</span>
        </button>
      </div>
    </aside>
    </>
  );
}
