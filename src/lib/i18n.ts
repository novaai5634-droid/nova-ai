import { LOCALE_IDS, type Dict, type Locale, type Patch, type ServiceText } from "./i18n-types";
import { en } from "./locales/en";
import { ar } from "./locales/ar";
import { fr } from "./locales/fr";
import { es } from "./locales/es";
import { de } from "./locales/de";
import { tr } from "./locales/tr";
import { it } from "./locales/it";
import { ru } from "./locales/ru";

export const DEFAULT_LOCALE: Locale = "ar";

const patches: Record<Exclude<Locale, "en">, Patch> = { ar, fr, es, de, tr, it, ru };

const cache = new Map<Locale, Dict>();

export function getDict(locale: Locale): Dict {
  const hit = cache.get(locale);
  if (hit) return hit;

  const patch = locale === "en" ? null : patches[locale];

  const services: Record<string, ServiceText> = {};
  for (const [id, base] of Object.entries(en.services)) {
    const over = patch?.services?.[id];
    services[id] = {
      name: over?.name ?? base.name,
      tagline: over?.tagline ?? base.tagline,
      placeholder: over?.placeholder ?? base.placeholder,
      suggestions: over?.suggestions ?? base.suggestions,
    };
  }

  const dict: Dict = {
    dir: locale === "ar" ? "rtl" : (patch?.dir ?? "ltr"),
    label: patch?.label ?? en.label,
    promptName: patch?.promptName ?? en.promptName,
    ui: { ...en.ui, ...(patch?.ui ?? {}) },
    services,
  };
  cache.set(locale, dict);
  return dict;
}

export const LOCALES = LOCALE_IDS.map((id) => {
  const dict = getDict(id);
  return { id, label: dict.label, dir: dict.dir };
});

export type UiKey = string;

export function serviceText(locale: Locale, id: string): ServiceText {
  const dict = getDict(locale);
  return dict.services[id] ?? dict.services.chat;
}

export function t(locale: Locale, key: string): string {
  const dict = getDict(locale);
  return dict.ui[key] ?? en.ui[key] ?? key;
}

export type { Dict, Locale, ServiceText };
export { isLocale } from "./i18n-types";
