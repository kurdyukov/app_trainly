"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireTrainer } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { getI18n } from "@/lib/i18n/server";
import { siteOrigin } from "@/lib/origin";
import { toInstant } from "@/lib/time";
import type { ActionState, SessionStatus } from "@/lib/types";

// Every action runs as the logged-in trainer; Row Level Security in the
// database makes sure they only touch rows of their own workspace.

const str = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const optional = (form: FormData, key: string) => str(form, key) || null;
const int = (form: FormData, key: string) => Number.parseInt(str(form, key), 10);

function refresh() {
  revalidatePath("/t", "layout");
}

// ---------------------------------------------------------------- sessions

export async function createSession(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const start = toInstant(str(form, "date"), str(form, "time"), trainer.timezone);
  const minutes = int(form, "minutes") || trainer.default_session_minutes;
  const { data, error } = await supabase
    .from("training_sessions")
    .insert({
      trainer_id: trainer.id,
      client_id: str(form, "client_id"),
      starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + minutes * 60_000).toISOString(),
      location: optional(form, "location"),
      notes: optional(form, "notes"),
    })
    .select("id")
    .single();
  if (error) return { error: await friendlyError(error) };
  refresh();
  redirect(`/t/sessions/${data.id}?ok=${encodeURIComponent(t.session.created)}`);
}

export async function setSessionStatus(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { t } = await getI18n();
  const status = str(form, "status") as SessionStatus;
  const { error } = await supabase
    .from("training_sessions")
    .update({
      status,
      cancellation_reason: status === "cancelled" ? optional(form, "reason") : null,
    })
    .eq("id", str(form, "id"));
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: t.session.updated };
}

// ----------------------------------------------------------------- clients

function clientFields(form: FormData) {
  return {
    full_name: str(form, "full_name"),
    email: optional(form, "email")?.toLowerCase() ?? null,
    phone: optional(form, "phone"),
  };
}

async function clientError(error: { code: string } & Parameters<typeof friendlyError>[0]) {
  const { t } = await getI18n();
  return error?.code === "23505" ? t.clients.emailTaken : await friendlyError(error);
}

export async function createClientCard(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { data, error } = await supabase
    .from("clients")
    .insert({ trainer_id: trainer.id, ...clientFields(form) })
    .select("id")
    .single();
  if (error) return { error: await clientError(error) };
  refresh();
  redirect(`/t/clients/${data.id}`);
}

export async function updateClientCard(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { error } = await supabase.from("clients").update(clientFields(form)).eq("id", str(form, "id"));
  if (error) return { error: await clientError(error) };
  refresh();
  return { ok: (await getI18n()).t.common.saved };
}

export async function setClientStatus(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const active = str(form, "status") === "active";
  const { error } = await supabase
    .from("clients")
    .update({ status: active ? "active" : "inactive", deactivated_at: active ? null : new Date().toISOString() })
    .eq("id", str(form, "id"));
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: (await getI18n()).t.common.saved };
}

export async function createInvite(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { data, error } = await supabase.rpc("create_client_invite", { p_client_id: str(form, "id") });
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { data: { link: `${await siteOrigin()}/invite/${data}` } };
}

// ---------------------------------------------------------------- requests

export async function decideRequest(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { t } = await getI18n();
  const args = { p_request_id: str(form, "id"), p_note: optional(form, "note") ?? undefined };
  const approve = str(form, "decision") === "approve";
  const { error } = approve
    ? await supabase.rpc("approve_booking_request", args)
    : await supabase.rpc("reject_booking_request", args);
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: approve ? t.requests.approved : t.requests.rejected };
}

// ---------------------------------------------------------------- settings

export async function updateProfile(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { error } = await supabase
    .from("trainers")
    .update({
      display_name: str(form, "display_name"),
      business_name: optional(form, "business_name"),
      phone: optional(form, "phone"),
    })
    .eq("id", trainer.id);
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: (await getI18n()).t.common.saved };
}

export async function updateBookingRules(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { error } = await supabase
    .from("trainers")
    .update({
      booking_mode: str(form, "booking_mode") === "automatic" ? "automatic" : "manual",
      default_session_minutes: int(form, "default_session_minutes"),
      slot_interval_minutes: int(form, "slot_interval_minutes"),
      buffer_minutes: int(form, "buffer_minutes"),
      min_booking_notice_minutes: Math.round(Number(str(form, "notice_hours")) * 60),
      max_booking_horizon_days: int(form, "max_booking_horizon_days"),
      request_hold_hours: int(form, "request_hold_hours"),
    })
    .eq("id", trainer.id);
  if (error) return { error: error.code === "23514" ? (await getI18n()).t.common.somethingWrong : await friendlyError(error) };
  refresh();
  return { ok: (await getI18n()).t.common.saved };
}

export async function addHours(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const start = str(form, "start_time");
  const end = str(form, "end_time");
  if (!start || !end || start >= end) return { error: t.settings.timeRangeInvalid };
  const { error } = await supabase
    .from("availability_rules")
    .insert({ trainer_id: trainer.id, weekday: int(form, "weekday"), start_time: start, end_time: end });
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: t.common.saved };
}

export async function deleteHours(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { error } = await supabase.from("availability_rules").delete().eq("id", str(form, "id"));
  if (error) return { error: await friendlyError(error) };
  refresh();
  return null;
}

export async function addTimeOff(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const tz = trainer.timezone;
  const startDate = str(form, "start_date");
  const endDate = str(form, "end_date") || startDate;
  const start = toInstant(startDate, str(form, "start_time") || "00:00", tz);
  // No end time means "until the end of that day".
  const endTime = str(form, "end_time");
  const end = endTime ? toInstant(endDate, endTime, tz) : toInstant(endDate, "23:59", tz);
  if (!(start < end)) return { error: t.settings.timeRangeInvalid };
  const { error } = await supabase.from("blocked_periods").insert({
    trainer_id: trainer.id,
    starts_at: start.toISOString(),
    ends_at: (endTime ? end : new Date(end.getTime() + 60_000)).toISOString(),
    reason: optional(form, "reason"),
  });
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: t.common.saved };
}

export async function deleteTimeOff(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { error } = await supabase.from("blocked_periods").delete().eq("id", str(form, "id"));
  if (error) return { error: await friendlyError(error) };
  refresh();
  return null;
}
