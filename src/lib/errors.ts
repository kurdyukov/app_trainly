import type { PostgrestError } from "@supabase/supabase-js";
import { getMessages } from "@/lib/i18n";

/** Turns a database error into a sentence for the person using the app. */
export function friendlyError(error: PostgrestError | null | undefined): string {
  const t = getMessages();
  if (!error) return t.common.somethingWrong;
  console.error("[db]", error.code, error.message, error.hint);
  if (error.code === "23P01") return t.session.overlap; // overlapping time
  if (error.code === "22023" || error.code === "23505" || error.code === "42501") {
    // Messages raised by our own database functions are already readable.
    return error.message;
  }
  return t.common.somethingWrong;
}

export function isSlotGone(error: PostgrestError | null | undefined) {
  return error?.code === "23P01";
}
