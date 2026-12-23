"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getDict, isLocale, type Locale } from "@/lib/i18n";

export type Theme = "light" | "dark";
export type ResponseStyle = "concise" | "balanced" | "detailed";

type AppContextValue = {
  locale: Locale;
  dir: "rtl" | "ltr";
  theme: Theme;
  responseStyle: ResponseStyle;
  t: (key: string) => string;
  setLocale: (locale: Locale) => void;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  setResponseStyle: (style: ResponseStyle) => void;
};

const AppContext = createContext<AppContextValue | null>(null);

function writeCookie(name: string, value: string) {
  try {
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=31536000; samesite=lax`;
  } catch {
    /* ignore */
  }
}

export function AppProvider({
  children,
  initialLocale,
  initialTheme,
  initialResponseStyle,
}: {
  children: ReactNode;
  initialLocale: Locale;
  initialTheme: Theme;
  initialResponseStyle: ResponseStyle;
}) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const [theme, setThemeState] = useState<Theme>(initialTheme);
  const [responseStyle, setResponseStyleState] = useState<ResponseStyle>(initialResponseStyle);

  const dict = useMemo(() => getDict(locale), [locale]);

  useEffect(() => {
    const el = document.documentElement;
    el.lang = locale;
    el.dir = dict.dir;
    el.classList.toggle("dark", theme === "dark");
  }, [locale, theme, dict.dir]);

  const setLocale = useCallback((next: Locale) => {
    if (!isLocale(next)) return;
    setLocaleState(next);
    try {
      localStorage.setItem("nova_locale", next);
    } catch {
      /* ignore */
    }
    writeCookie("nova_locale", next);
    const d = getDict(next);
    document.documentElement.lang = next;
    document.documentElement.dir = d.dir;
  }, []);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    try {
      localStorage.setItem("nova_theme", next);
    } catch {
      /* ignore */
    }
    writeCookie("nova_theme", next);
    document.documentElement.classList.toggle("dark", next === "dark");
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: Theme = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("nova_theme", next);
      } catch {
        /* ignore */
      }
      writeCookie("nova_theme", next);
      document.documentElement.classList.toggle("dark", next === "dark");
      return next;
    });
  }, []);

  const setResponseStyle = useCallback((next: ResponseStyle) => {
    setResponseStyleState(next);
    try {
      localStorage.setItem("nova_response_style", next);
    } catch {
      /* ignore */
    }
    writeCookie("nova_response_style", next);
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      locale,
      dir: dict.dir,
      theme,
      responseStyle,
      t: (key: string) => dict.ui[key] ?? key,
      setLocale,
      setTheme,
      toggleTheme,
      setResponseStyle,
    }),
    [locale, dict, theme, responseStyle, setLocale, setTheme, toggleTheme, setResponseStyle],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
