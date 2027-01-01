"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp, type ResponseStyle } from "./AppProvider";
import { LogoMark } from "./Logo";
import { MoonIcon, SunIcon } from "./Icons";
import { LOCALES, isLocale, type Locale } from "@/lib/i18n";
import type { Me } from "@/lib/types";

const PROVIDER_LABELS: Record<string, string> = {
  google: "Google",
  github: "GitHub",
  facebook: "Facebook",
};

type LearningItem = { id: string; fact: string; category: string; createdAt: string };

export default function SettingsClient() {
  const { t, locale, setLocale, theme, setTheme, responseStyle, setResponseStyle } = useApp();
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [providers, setProviders] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [ready, setReady] = useState(false);
  const [learnings, setLearnings] = useState<LearningItem[]>([]);
  const [clearingMemory, setClearingMemory] = useState(false);
  const [memoryOn, setMemoryOn] = useState(true);
  const [savingMemory, setSavingMemory] = useState(false);

  useEffect(() => {
    fetch("/api/auth/me")
      .then(async (res) => {
        if (!res.ok) {
          router.replace("/");
          return null;
        }
        return (await res.json()) as { user: Me };
      })
      .then((data) => {
        if (!data?.user) return;
        setMe(data.user);
        setName(data.user.name);
        if (isLocale(data.user.locale)) setLocale(data.user.locale);
        setTheme(data.user.theme === "dark" ? "dark" : "light");
        setReady(true);
      })
      .catch(() => router.replace("/"));

    fetch("/api/auth/providers")
      .then((res) => res.json())
      .then((data: { providers?: string[] }) => setProviders(data.providers ?? []))
      .catch(() => undefined);
  }, [router, setLocale, setTheme]);

  useEffect(() => {
    if (!ready || !me?.id) return;
    fetch("/api/auth/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locale, theme }),
    }).catch(() => undefined);
  }, [ready, me?.id, locale, theme]);

  useEffect(() => {
    if (!me?.id) return;
    fetch("/api/settings/learnings")
      .then((res) => res.json())
      .then((data: { learnings?: LearningItem[]; enabled?: boolean }) => {
        setLearnings(data.learnings ?? []);
        if (typeof data.enabled === "boolean") setMemoryOn(data.enabled);
      })
      .catch(() => undefined);
  }, [me?.id]);

  const saveName = async () => {
    const cleanName = name.trim();
    if (cleanName.length < 2 || cleanName.length > 60 || !me) return;
    setSaving(true);
    setNotice("");
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: cleanName }),
      });
      const data = (await res.json()) as { user?: Me };
      if (!res.ok || !data.user) throw new Error("profile save failed");
      setMe((prev) => (prev ? { ...prev, name: data.user!.name } : prev));
      setNotice(t("saved"));
    } catch {
      setNotice(t("errGeneric"));
    } finally {
      setSaving(false);
    }
  };

  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    router.replace("/");
  };

  const clearMemory = async () => {
    if (!window.confirm("مسح التصحيحات والذاكرة الشخصية المحفوظة لحسابك؟")) return;
    setClearingMemory(true);
    try {
      const res = await fetch("/api/settings/learnings", { method: "DELETE" });
      if (!res.ok) throw new Error("clear failed");
      setLearnings([]);
      setNotice(t("memoryCleared"));
    } catch {
      setNotice(t("errGeneric"));
    } finally {
      setClearingMemory(false);
    }
  };

  const toggleMemory = async () => {
    const next = !memoryOn;
    setSavingMemory(true);
    setMemoryOn(next); // تفاؤلي
    try {
      const res = await fetch("/api/settings/learnings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: next }),
      });
      if (!res.ok) throw new Error("toggle failed");
      setNotice(next ? "الذاكرة مشغّلة: غادي نتفكّر اسمك، مدينتك و أسلوبك." : "الذاكرة متوقفة: ما غاديش نحفظ حتى حاجة.");
    } catch {
      setMemoryOn(!next);
      setNotice(t("errGeneric"));
    } finally {
      setSavingMemory(false);
    }
  };

  if (!me) {
    return (
      <main className="bg-aurora grid min-h-dvh place-items-center">
        <div className="animate-pulse"><LogoMark size={48} /></div>
      </main>
    );
  }

  return (
    <main className="bg-aurora min-h-dvh overflow-y-auto px-4 py-6 md:px-8 md:py-10">
      <div className="mx-auto max-w-4xl">
        <header className="mb-7 flex flex-wrap items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2 text-sm font-semibold text-slate-600 transition hover:text-violet-600 dark:text-slate-300 dark:hover:text-violet-300">
            <span aria-hidden="true">←</span> {t("backToApp")}
          </Link>
          <LogoMark size={34} />
        </header>

        <div className="mb-6">
          <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-violet-600 dark:text-violet-300">NOVA AI</div>
          <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-900 dark:text-white">{t("settingsTitle")}</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t("settingsSubtitle")}</p>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          {/* Profile */}
          <section className="glass-panel rounded-2xl p-5 md:p-6">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">{t("accountSection")}</h2>
            <div className="mt-4 space-y-3">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">{t("name")}</span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={60}
                  className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-violet-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-white"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">{t("email")}</span>
                <input
                  value={me.email}
                  readOnly
                  dir="ltr"
                  className="w-full rounded-xl border border-slate-200/60 bg-slate-50 px-3 py-2.5 text-sm text-slate-500 outline-none dark:border-white/[0.05] dark:bg-white/[0.02] dark:text-slate-400"
                />
              </label>
              <button
                onClick={saveName}
                disabled={saving || name.trim().length < 2 || name.trim() === me.name}
                className="rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:brightness-110 disabled:opacity-40"
              >
                {saving ? t("working") : t("saveChanges")}
              </button>
              {notice && <span className="ms-2 text-xs text-slate-500 dark:text-slate-400">{notice}</span>}
            </div>
          </section>

          {/* Appearance */}
          <section className="glass-panel rounded-2xl p-5 md:p-6">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">{t("appearanceSection")}</h2>
            <div className="mt-4 space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-slate-400">{t("language")}</span>
                <select
                  value={locale}
                  onChange={(e) => setLocale(e.target.value as Locale)}
                  className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-violet-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200"
                >
                  {LOCALES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>
              </label>
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-slate-400">{t("theme")}</span>
                <div className="grid grid-cols-2 gap-2">
                  {(["light", "dark"] as const).map((item) => (
                    <button
                      key={item}
                      onClick={() => setTheme(item)}
                      className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                        theme === item
                          ? "border-violet-500 bg-violet-500/10 text-violet-700 dark:text-violet-300"
                          : "border-slate-200/80 bg-white/60 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.02] dark:text-slate-300 dark:hover:bg-white/[0.05]"
                      }`}
                    >
                      <span className="inline-flex items-center justify-center gap-1.5">
                        {item === "light" ? <SunIcon className="h-4 w-4" /> : <MoonIcon className="h-4 w-4" />}
                        {item === "light" ? t("light") : t("dark")}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* AI preferences */}
          <section className="glass-panel rounded-2xl p-5 md:p-6">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">{t("preferencesSection")}</h2>
            <label className="mt-4 block">
              <span className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-slate-400">{t("responseStyle")}</span>
              <select
                value={responseStyle}
                onChange={(e) => setResponseStyle(e.target.value as ResponseStyle)}
                className="w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-violet-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200"
              >
                <option value="concise">{t("responseConcise")}</option>
                <option value="balanced">{t("responseBalanced")}</option>
                <option value="detailed">{t("responseDetailed")}</option>
              </select>
            </label>
            <p className="mt-2 text-xs leading-5 text-slate-500 dark:text-slate-400">{t("responseStyleHelp")}</p>
          </section>

          {/* Account-scoped learning memory */}
          <section className="glass-panel rounded-2xl p-5 md:p-6 lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900 dark:text-white">{t("memoryTitle")}</h2>
                <p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500 dark:text-slate-400">{t("memoryDescription")}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">تشغيل الذاكرة</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={memoryOn}
                  onClick={toggleMemory}
                  disabled={savingMemory}
                  className={`relative h-6 w-11 rounded-full transition disabled:opacity-50 ${memoryOn ? "bg-emerald-500" : "bg-slate-300 dark:bg-white/15"}`}
                >
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${memoryOn ? "left-[22px]" : "left-0.5"}`}
                  />
                </button>
              </div>
              <button
                onClick={clearMemory}
                disabled={clearingMemory || learnings.length === 0}
                className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:border-rose-900/50 dark:text-rose-300 dark:hover:bg-rose-950/30"
              >
                {clearingMemory ? t("working") : t("clearMemory")}
              </button>
            </div>
            {learnings.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-slate-200 p-3 text-xs text-slate-500 dark:border-white/10 dark:text-slate-400">
                {t("memoryEmpty")}
              </p>
            ) : (
              <div className="mt-4 max-h-64 space-y-2 overflow-y-auto">
                {learnings.map((item) => (
                  <div key={item.id} className="rounded-xl border border-slate-200/70 bg-white/50 p-3 text-sm text-slate-700 dark:border-white/[0.07] dark:bg-white/[0.02] dark:text-slate-300">
                    <div className="mb-1 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                      <span>{item.category}</span>
                      <time>{new Date(item.createdAt).toLocaleDateString(locale)}</time>
                    </div>
                    <p dir="auto">{item.fact}</p>
                  </div>
                ))}
              </div>
            )}
            {notice && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{notice}</p>}
          </section>

          {/* Connected accounts */}
          <section className="glass-panel rounded-2xl p-5 md:p-6">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">{t("linkAccounts")}</h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {(["google", "github", "facebook"] as const).map((provider) => {
                const connected = me.accounts?.includes(provider);
                const enabled = providers.includes(provider);
                return (
                  <div key={provider} className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white/60 px-3 py-2 dark:border-white/10 dark:bg-white/[0.02]">
                    <span className="text-sm font-semibold capitalize text-slate-700 dark:text-slate-200">{provider}</span>
                    {connected ? (
                      <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">✓ {t("linked")}</span>
                    ) : enabled ? (
                      <a href={`/api/auth/oauth/${provider}?link=1`} className="text-xs font-bold text-violet-600 hover:underline dark:text-violet-300">+ {t("linkAccount")}</a>
                    ) : (
                      <span className="text-[10px] text-slate-400">{t("notConfigured")}</span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Privacy and account controls */}
          <section className="glass-panel rounded-2xl p-5 md:p-6 lg:col-span-2">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">{t("dataSection")}</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t("dataSectionHelp")}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <a href="/privacy" className="rounded-xl border border-slate-200/80 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.04]">{t("privacyPolicy")}</a>
              <a href="/delete-data" className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-900/50 dark:text-rose-300 dark:hover:bg-rose-950/30">{t("deleteData")}</a>
              <button onClick={logout} className="rounded-xl border border-slate-200/80 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.04]">{t("logout")}</button>
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
