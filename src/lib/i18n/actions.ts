"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isLocale } from "./index";
import { rememberLocale } from "./server";

/** The language switcher: remembers the choice on this phone and in the profile. */
export async function setLanguage(form: FormData) {
  const locale = form.get("locale");
  if (!isLocale(locale)) return;
  await rememberLocale(locale);
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) {
    const { error } = await supabase.from("profiles").update({ locale }).eq("user_id", data.user.id);
    if (error) console.error("[language]", error.code, error.message);
  }
  revalidatePath("/", "layout");
}
