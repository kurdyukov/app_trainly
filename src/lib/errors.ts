import type { PostgrestError } from "@supabase/supabase-js";
import { getI18n } from "@/lib/i18n/server";

/** Turns a database error into a sentence for the person using the app, in their language. */
export async function friendlyError(error: PostgrestError | null | undefined): Promise<string> {
  const { t } = await getI18n();
  if (!error) return t.common.somethingWrong;
  console.error("[db]", error.code, error.message, error.hint);
  if (error.code === "23P01") return t.session.overlap; // overlapping time
  if (error.code === "22023" || error.code === "23505" || error.code === "42501") {
    // Our own database functions raise readable English sentences; show the
    // translation when we have one.
    return (t.db as Record<string, string>)[error.message] ?? error.message;
  }
  return t.common.somethingWrong;
}

export function isSlotGone(error: PostgrestError | null | undefined) {
  return error?.code === "23P01";
}
