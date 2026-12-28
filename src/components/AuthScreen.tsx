"use client";

import { useEffect, useState } from "react";
import { useApp } from "./AppProvider";
import { LogoMark } from "./Logo";
import { LOCALES, isLocale, type Locale } from "@/lib/i18n";
import { errorKey } from "@/lib/errors";
import type { Me } from "@/lib/types";
import { SunIcon, MoonIcon } from "./Icons";

export function AuthScreen({ onAuth }: { onAuth: (user: Me) => void }) {
  const { t, locale, setLocale, theme, setTheme } = useApp();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [providers, setProviders] = useState<string[]>([]);
  const [error, setError] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    return new URLSearchParams(window.location.search).has("auth_error") ? "auth_error" : "";
  });

  useEffect(() => {
    fetch("/api/auth/providers")
      .then((res) => res.json())
      .then((data: { providers?: string[] }) => setProviders(data.providers ?? []))
      .catch(() => undefined);
  }, []);

  const isSignup = mode === "signup";

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    // الجذر: كنقراو القيم من الـ DOM وقت الإرسال (ماشي من state) — باش ما تضيعش مع autofill / WebView
    const formEl = event.currentTarget as unknown as HTMLFormElement | null;
    const domVal = (field: string): string => {
      if (!formEl) return "";
      const el = formEl.elements.namedItem(field) as HTMLInputElement | null;
      return el && typeof el.value === "string" ? el.value : "";
    };
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: domVal("name") || name,
          email: domVal("email") || email,
          password: domVal("password") || password,
          locale,
          theme,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { errorCode?: string; user?: Me };
      if (!res.ok || !data.user) {
        setError(t(errorKey(data.errorCode)));
        return;
      }
      if (isLocale(data.user.locale)) setLocale(data.user.locale as Locale);
      setTheme(data.user.theme === "dark" ? "dark" : "light");
      onAuth(data.user);
    } catch {
      setError(t("errNetwork"));
    } finally {
      setBusy(false);
    }
  };

  const providerLabels: Record<string, string> = { google: "Google", facebook: "Facebook", github: "GitHub" };
  const providerMarks: Record<string, { mark: string; className: string }> = {
    google: { mark: "G", className: "bg-red-500" },
    facebook: { mark: "f", className: "bg-blue-600" },
    github: { mark: "⌥", className: "bg-slate-900 dark:bg-slate-800" },
  };

  return (
    <div className="bg-aurora flex min-h-dvh flex-col">
      {/* Top right language & theme bar */}
      <div className="flex items-center justify-end gap-2 px-5 py-4">
        <select
          value={locale}
          onChange={(e) => setLocale(e.target.value as Locale)}
          aria-label={t("language")}
          className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-white/80 dark:bg-[#0f121e]/80 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none backdrop-blur-lg focus:border-violet-500 cursor-pointer"
        >
          {LOCALES.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </select>
        <button
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
          title={t("theme")}
          aria-label={t("theme")}
          className="grid h-8 w-8 place-items-center rounded-xl border border-slate-200/80 dark:border-white/10 bg-white/80 dark:bg-[#0f121e]/80 text-xs backdrop-blur-lg transition hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer"
        >
          {theme === "dark" ? <SunIcon className="h-4 w-4" /> : <MoonIcon className="h-4 w-4" />}
        </button>
      </div>

      <div className="flex flex-1 items-center justify-center px-4 pb-12">
        <div className="w-full max-w-md">
          {/* Top Brand Hero */}
          <div className="mb-6 flex flex-col items-center text-center">
            <div className="float-slow drop-shadow-[0_12px_30px_rgba(139,92,246,0.35)] mb-3">
              <LogoMark size={58} />
            </div>
            <div className="flex items-center gap-1.5 text-2xl font-black tracking-tight text-slate-900 dark:text-white">
              <span>Nova</span>
              <span className="bg-gradient-to-r from-violet-500 via-indigo-400 to-cyan-400 bg-clip-text text-transparent">
                AI
              </span>
              <span className="rounded-md bg-violet-500/10 dark:bg-violet-400/10 border border-violet-500/20 px-1.5 py-0.2 text-[10px] font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-300">
                PRO
              </span>
            </div>
            <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">{t("tagline")}</p>
          </div>

          {/* Luxury Card */}
          <div className="rounded-3xl border border-slate-200/90 dark:border-white/10 bg-white/90 dark:bg-[#0f121e]/85 p-6 sm:p-7 shadow-2xl shadow-slate-900/10 dark:shadow-2xl dark:shadow-black/70 backdrop-blur-2xl">
            {/* Mode Switcher Tabs */}
            <div className="mb-5 flex rounded-2xl bg-slate-100 dark:bg-white/[0.04] p-1 border border-slate-200/60 dark:border-white/[0.05]">
              {(["login", "signup"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setMode(m);
                    setError("");
                  }}
                  className={`flex-1 rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
                    mode === m
                      ? "bg-white dark:bg-[#161a2b] text-slate-900 dark:text-white shadow-xs"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {m === "login" ? t("login") : t("signup")}
                </button>
              ))}
            </div>

            <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
              {isSignup ? t("signupTitle") : t("loginTitle")}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {isSignup ? t("signupSubtitle") : t("loginSubtitle")}
            </p>

            <form onSubmit={submit} className="mt-4 space-y-3">
              {isSignup && (
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{t("name")}</span>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    name="name"
                    autoComplete="name"
                    required
                    minLength={2}
                    maxLength={60}
                    placeholder="John Doe"
                    className="w-full rounded-xl border border-slate-200/80 dark:border-white/10 bg-white/70 dark:bg-white/[0.03] px-3.5 py-2.5 text-xs font-normal text-slate-900 dark:text-white outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                  />
                </label>
              )}

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{t("email")}</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  name="email"
                  autoComplete="email"
                  required
                  dir="ltr"
                  placeholder="name@example.com"
                  className="w-full rounded-xl border border-slate-200/80 dark:border-white/10 bg-white/70 dark:bg-white/[0.03] px-3.5 py-2.5 text-xs font-normal text-slate-900 dark:text-white outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">{t("password")}</span>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  name="password"
                  autoComplete={isSignup ? "new-password" : "current-password"}
                  required
                  minLength={8}
                  dir="ltr"
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-200/80 dark:border-white/10 bg-white/70 dark:bg-white/[0.03] px-3.5 py-2.5 text-xs font-normal text-slate-900 dark:text-white outline-none transition focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20"
                />
              </label>

              {error && (
                <div className="rounded-xl border border-rose-300/80 dark:border-rose-900/40 bg-rose-50/80 dark:bg-rose-950/20 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
                  {error === "auth_error" ? t("errGeneric") : error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 px-4 py-2.5 text-xs font-bold text-white shadow-md shadow-indigo-500/25 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-50 cursor-pointer"
              >
                {busy && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />}
                <span>{busy ? t("working") : isSignup ? t("submitSignup") : t("submitLogin")}</span>
              </button>
            </form>

            {/* Social Logins */}
            {providers.length > 0 && (
              <>
                <div className="my-4 flex items-center gap-2 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                  <span className="h-px flex-1 bg-slate-200 dark:bg-white/[0.08]" />
                  <span>{t("continueWith")}</span>
                  <span className="h-px flex-1 bg-slate-200 dark:bg-white/[0.08]" />
                </div>
                <div className="space-y-2">
                  {providers.map((provider) => {
                    const meta = providerMarks[provider] ?? { mark: "•", className: "bg-slate-500" };
                    return (
                      <a
                        key={provider}
                        href={`/api/auth/oauth/${provider}`}
                        className="flex items-center justify-center gap-2 rounded-xl border border-slate-200/80 dark:border-white/10 bg-white/70 dark:bg-white/[0.03] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition shadow-2xs"
                      >
                        <span className={`grid h-4 w-4 place-items-center rounded-full text-[10px] font-bold text-white ${meta.className}`}>
                          {meta.mark}
                        </span>
                        <span>{providerLabels[provider] ?? provider}</span>
                      </a>
                    );
                  })}
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                setMode(isSignup ? "login" : "signup");
                setError("");
              }}
              className="mt-4 w-full text-center text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-violet-500 dark:hover:text-violet-400 transition cursor-pointer"
            >
              {isSignup ? t("haveAccount") : t("noAccount")}
            </button>

            {/* Footer Legal Links */}
            <div className="mt-4 flex items-center justify-center gap-2.5 text-[10px] font-medium text-slate-400 dark:text-slate-500 border-t border-slate-100 dark:border-white/[0.05] pt-3">
              <a href="/privacy" className="hover:text-slate-600 dark:hover:text-slate-300 transition">
                {t("privacyPolicy")}
              </a>
              <span>•</span>
              <a href="/delete-data" className="hover:text-slate-600 dark:hover:text-slate-300 transition">
                {t("deleteData")}
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
