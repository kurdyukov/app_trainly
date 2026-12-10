import "server-only";
import { cookies, headers } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { isLocale, LOCALE_COOKIE, matchLocale } from "./index";
import { rememberLocale } from "./server";

/**
 * Runs right after someone signs in (or confirms their email), so their
 * language follows them from phone to phone:
 * - picked a language on this phone already: save it to their profile;
 * - otherwise, if they saved one before: use it here too;
 * - otherwise (new account): save this phone's language as their choice.
 */
export async function syncLocaleAfterSignIn(supabase: SupabaseClient<Database>, userId: string) {
  const chosen = (await cookies()).get(LOCALE_COOKIE)?.value;
  const { data: profile } = await supabase
    .from("profiles")
    .select("locale, created_at, updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (!profile) return;

  if (isLocale(chosen)) {
    if (profile.locale !== chosen) await supabase.from("profiles").update({ locale: chosen }).eq("user_id", userId);
    return;
  }
  // A profile that was never edited still has the built-in default "en",
  // which nobody actually chose.
  const neverEdited = profile.updated_at === profile.created_at;
  if (!neverEdited) {
    await rememberLocale(profile.locale);
    return;
  }
  const phone = matchLocale((await headers()).get("accept-language"));
  if (phone !== profile.locale) await supabase.from("profiles").update({ locale: phone }).eq("user_id", userId);
}
