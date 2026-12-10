"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getI18n } from "@/lib/i18n/server";
import { syncLocaleAfterSignIn } from "@/lib/i18n/sync";
import { safeNext, siteOrigin } from "@/lib/origin";
import type { ActionState } from "@/lib/types";

export async function signIn(_: ActionState, form: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: String(form.get("email") ?? "").trim(),
    password: String(form.get("password") ?? ""),
  });
  if (error) {
    if (error.code === "email_not_confirmed") return { error: t.auth.emailNotConfirmed };
    return { error: t.auth.invalidLogin };
  }
  await syncLocaleAfterSignIn(supabase, data.user.id);
  redirect(safeNext(form.get("next")));
}

export async function signUp(_: ActionState, form: FormData): Promise<ActionState> {
  const { t, locale } = await getI18n();
  const password = String(form.get("password") ?? "");
  if (password.length < 8) return { error: t.auth.weakPassword };
  const next = safeNext(form.get("next"));
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: String(form.get("email") ?? "").trim(),
    password,
    options: {
      // locale lets Supabase's confirmation email speak the person's language
      // (see docs/languages.md for the email template).
      data: { full_name: String(form.get("full_name") ?? "").trim(), locale },
      emailRedirectTo: `${await siteOrigin()}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) {
    if (error.code === "user_already_exists") return { error: t.auth.userExists };
    if (error.code === "weak_password") return { error: t.auth.weakPassword };
    console.error("[signup]", error.code, error.message);
    return { error: error.message };
  }
  // With email confirmation on, there is no session until the link is tapped.
  // An existing email also returns no session (Supabase hides that it exists).
  if (!data.session) return { ok: t.auth.checkEmail, data: { checkEmail: "1" } };
  await syncLocaleAfterSignIn(supabase, data.session.user.id);
  redirect(next);
}
