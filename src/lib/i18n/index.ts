import { en, type Messages } from "./en";

export type Locale = "en" | "ru" | "cs";

const dictionaries: Record<Locale, Messages> = {
  en,
  // ru and cs come later; until then they fall back to English.
  ru: en,
  cs: en,
};

/** Interface text for a language. The prototype always uses English. */
export function getMessages(locale: Locale = "en"): Messages {
  return dictionaries[locale] ?? en;
}

export type { Messages };
