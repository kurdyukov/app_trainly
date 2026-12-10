import { en, type Messages } from "./en";
import { cs } from "./cs";
import { ru } from "./ru";

export type Locale = "en" | "ru" | "cs";

export const LOCALES: Locale[] = ["en", "cs", "ru"];

/** Each language named in itself, for the language switcher. */
export const LANGUAGE_NAMES: Record<Locale, string> = {
  en: "English",
  cs: "Čeština",
  ru: "Русский",
};

/** Name of the cookie that remembers the chosen language on this phone. */
export const LOCALE_COOKIE = "trainly_locale";

const dictionaries: Record<Locale, Messages> = { en, ru, cs };

/** Interface text for a language. */
export function getMessages(locale: Locale = "en"): Messages {
  return dictionaries[locale] ?? en;
}

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as string[]).includes(value);
}

/** Locale code for dates and times (Intl). en-GB gives 24-hour time and "15 Dec". */
export function intlLocale(locale: Locale): string {
  return locale === "cs" ? "cs-CZ" : locale === "ru" ? "ru-RU" : "en-GB";
}

/**
 * The best language for a browser's Accept-Language header
 * ("cs-CZ,cs;q=0.9,en;q=0.8"). Anything we don't support falls back to English.
 */
export function matchLocale(acceptLanguage: string | null | undefined): Locale {
  const wanted = (acceptLanguage ?? "")
    .split(",")
    .map((part, i) => {
      const [tag, ...params] = part.trim().toLowerCase().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      return { lang: tag.split("-")[0], q: q ? Number(q.slice(2)) || 0 : 1, i };
    })
    .filter((w) => w.lang && w.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i);
  for (const w of wanted) if (isLocale(w.lang)) return w.lang;
  return "en";
}

export type { Messages };
