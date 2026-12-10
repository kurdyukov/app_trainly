import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { getMessages, isLocale, LOCALE_COOKIE, matchLocale, type Locale } from "./index";

/**
 * The language of this request: the one the person picked (kept in a cookie,
 * and in their profile so it follows them to other phones), otherwise the
 * phone's own language.
 */
export const getLocale = cache(async (): Promise<Locale> => {
  const chosen = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(chosen)) return chosen;
  return matchLocale((await headers()).get("accept-language"));
});

/** Language and interface text for the current request. */
export const getI18n = cache(async () => {
  const locale = await getLocale();
  return { locale, t: getMessages(locale) };
});

/** Remembers the language on this phone for a year. */
export async function rememberLocale(locale: Locale) {
  (await cookies()).set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
}
