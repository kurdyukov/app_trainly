"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireClient, requireUser } from "@/lib/auth";
import { friendlyError, isSlotGone } from "@/lib/errors";
import { getI18n } from "@/lib/i18n/server";
import { decimalField } from "@/lib/body";
import type { ActionState } from "@/lib/types";

const str = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

// Booking rules (free time, notice, horizon, no double booking) are checked
// again inside the database function, in one transaction.
export async function bookSlot(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireClient();
  const { t } = await getI18n();
  const { data, error } = await supabase.rpc("request_booking", {
    p_trainer_id: trainer.id,
    p_starts_at: str(form, "starts_at"),
    p_note: str(form, "note") || undefined,
  });
  if (error) return { error: isSlotGone(error) ? t.client.slotGone : await friendlyError(error) };
  revalidatePath("/c", "layout");
  const kind = (data as { type?: string } | null)?.type === "session" ? "booked" : "requested";
  redirect(`/c?done=${kind}`);
}

export async function requestMove(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireClient();
  const { t } = await getI18n();
  const { error } = await supabase.rpc("request_session_change", {
    p_session_id: str(form, "session_id"),
    p_new_starts_at: str(form, "starts_at"),
    p_note: str(form, "note") || undefined,
  });
  if (error) return { error: isSlotGone(error) ? t.client.slotGone : await friendlyError(error) };
  revalidatePath("/c", "layout");
  redirect("/c?done=moved");
}

export async function withdrawRequest(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireClient();
  const { error } = await supabase.rpc("withdraw_booking_request", { p_request_id: str(form, "id") });
  if (error) return { error: await friendlyError(error) };
  revalidatePath("/c", "layout");
  return { ok: (await getI18n()).t.client.withdrawn };
}

export async function updateMyName(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, user } = await requireUser();
  const { error } = await supabase.from("profiles").update({ full_name: str(form, "full_name") }).eq("user_id", user.id);
  if (error) return { error: await friendlyError(error) };
  return { ok: (await getI18n()).t.common.saved };
}

export async function updateMyInfo(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, client } = await requireClient();
  const { error } = await supabase.rpc("update_my_client_info", {
    p_client_id: client.id,
    p_phone: str(form, "phone") || null,
    p_birth_date: str(form, "birth_date") || null,
    p_goals: str(form, "goals") || null,
    p_health_notes: str(form, "health_notes") || null,
    p_emergency_contact: str(form, "emergency_contact") || null,
    p_start_weight_kg: decimalField(form, "start_weight_kg"),
    p_height_cm: decimalField(form, "height_cm"),
    p_target_weight_kg: decimalField(form, "target_weight_kg"),
  });
  if (error) return { error: await friendlyError(error) };
  revalidatePath("/c", "layout");
  return { ok: (await getI18n()).t.common.saved };
}

export async function resetMyCalendarFeed(): Promise<ActionState> {
  const { supabase, client } = await requireClient();
  const { error } = await supabase.rpc("reset_calendar_feed", { p_client_id: client.id });
  if (error) return { error: await friendlyError(error) };
  revalidatePath("/c", "layout");
  return { ok: (await getI18n()).t.calendarSync.created };
}

/** "Got it" on a "your trainer moved a session" notice. */
export async function markNoticesRead(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireClient();
  const ids = str(form, "ids").split(",").filter(Boolean);
  if (!ids.length) return null;
  const { error } = await supabase.rpc("mark_notifications_read", { p_ids: ids });
  if (error) return { error: await friendlyError(error) };
  revalidatePath("/c", "layout");
  return null;
}
