export const LOCALE_IDS = ["ar", "en", "fr", "es", "de", "tr", "it", "ru"] as const;

export type Locale = (typeof LOCALE_IDS)[number];

export type ServiceText = {
  name: string;
  tagline: string;
  placeholder: string;
  suggestions: string[];
};

export type Ui = Record<string, string>;

export type Dict = {
  dir: "rtl" | "ltr";
  label: string;
  promptName: string;
  ui: Ui;
  services: Record<string, ServiceText>;
};

export type Patch = {
  dir?: "rtl" | "ltr";
  label?: string;
  promptName?: string;
  ui?: Ui;
  services?: Record<string, Partial<ServiceText>>;
};

export function isLocale(value: string | undefined | null): value is Locale {
  return !!value && (LOCALE_IDS as readonly string[]).includes(value);
}
