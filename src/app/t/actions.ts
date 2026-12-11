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
  const cancelled = status === "cancelled";
  const byClient = cancelled && str(form, "cancelled_by") === "client";
  const { error } = await supabase
    .from("training_sessions")
    .update({
      status,
      cancellation_reason: cancelled ? optional(form, "reason") : null,
      cancelled_by: cancelled ? (byClient ? "client" : "trainer") : null,
      late_cancellation: byClient && form.get("late") === "on",
    })
    .eq("id", str(form, "id"));
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: t.session.updated };
}

export async function saveSessionNotes(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const id = str(form, "id");
  const { error } = await supabase.from("training_sessions").update({ notes: optional(form, "notes") }).eq("id", id);
  if (error) return { error: await friendlyError(error) };
  // The private note lives in its own table, which clients cannot read.
  const privateNote = optional(form, "private_note");
  const { error: noteError } = privateNote
    ? await supabase
        .from("session_private_notes")
        .upsert({ session_id: id, trainer_id: trainer.id, body: privateNote }, { onConflict: "session_id" })
    : await supabase.from("session_private_notes").delete().eq("session_id", id);
  if (noteError) return { error: await friendlyError(noteError) };
  refresh();
  return { ok: t.session.notesSaved };
}

// ----------------------------------------------------------------- clients

function clientFields(form: FormData) {
  return {
    full_name: str(form, "full_name"),
    email: optional(form, "email")?.toLowerCase() ?? null,
    phone: optional(form, "phone"),
    birth_date: optional(form, "birth_date"),
    goals: optional(form, "goals"),
    health_notes: optional(form, "health_notes"),
    emergency_contact: optional(form, "emergency_contact"),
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

export async function addClientNote(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const body = str(form, "body");
  if (!body) return null;
  const { error } = await supabase
    .from("client_notes")
    .insert({ trainer_id: trainer.id, client_id: str(form, "client_id"), body });
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: t.clients.noteAdded };
}

export async function deleteClientNote(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { error } = await supabase.from("client_notes").delete().eq("id", str(form, "id"));
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: (await getI18n()).t.clients.noteDeleted };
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

export async function updateCancellationRules(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { error } = await supabase
    .from("trainers")
    .update({
      late_cancel_hours: int(form, "late_cancel_hours"),
      late_cancel_deducts: form.get("late_cancel_deducts") === "on",
      no_show_deducts: form.get("no_show_deducts") === "on",
    })
    .eq("id", trainer.id);
  if (error) return { error: error.code === "23514" ? (await getI18n()).t.common.somethingWrong : await friendlyError(error) };
  refresh();
  return { ok: (await getI18n()).t.common.saved };
}

// ------------------------------------------------------------- memberships

/** "2 500" or "2500,50" typed by the trainer, as a number; empty = null. */
function money(form: FormData, key: string): number | null {
  const raw = str(form, key).replace(/\s/g, "").replace(",", ".");
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

const optionalInt = (form: FormData, key: string) => (str(form, key) ? int(form, key) : null);

export async function createTemplate(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const { error } = await supabase.from("package_templates").insert({
    trainer_id: trainer.id,
    name: str(form, "name"),
    session_count: int(form, "session_count"),
    validity_days: optionalInt(form, "validity_days"),
    price: money(form, "price"),
    currency: trainer.currency,
  });
  if (error) return { error: error.code === "23514" ? t.common.somethingWrong : await friendlyError(error) };
  refresh();
  return { ok: t.membership.templateCreated };
}

export async function updateTemplate(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { t } = await getI18n();
  const { error } = await supabase
    .from("package_templates")
    .update({
      name: str(form, "name"),
      session_count: int(form, "session_count"),
      validity_days: optionalInt(form, "validity_days"),
      price: money(form, "price"),
    })
    .eq("id", str(form, "id"));
  if (error) return { error: error.code === "23514" ? t.common.somethingWrong : await friendlyError(error) };
  refresh();
  return { ok: t.common.saved };
}

export async function setTemplateActive(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { error } = await supabase
    .from("package_templates")
    .update({ is_active: str(form, "active") === "true" })
    .eq("id", str(form, "id"));
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: (await getI18n()).t.common.saved };
}

export async function assignMembership(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { t } = await getI18n();
  const clientId = str(form, "client_id");
  const { data, error } = await supabase.rpc("assign_client_package", {
    p_client_id: clientId,
    p_template_id: str(form, "template_id"),
    p_purchased_on: optional(form, "purchased_on") ?? undefined,
    p_session_count: optionalInt(form, "session_count") ?? undefined,
    p_expires_on: optional(form, "expires_on") ?? undefined,
    p_price: money(form, "price") ?? undefined,
    p_note: optional(form, "note") ?? undefined,
  });
  if (error) return { error: await friendlyError(error) };
  refresh();
  redirect(`/t/memberships/${data}?ok=${encodeURIComponent(t.membership.assigned)}`);
}

export async function adjustMembership(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { error } = await supabase.rpc("adjust_client_package", {
    p_package_id: str(form, "id"),
    p_sessions: int(form, "sessions") || 0,
    p_note: str(form, "note"),
  });
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: (await getI18n()).t.membership.adjustedOk };
}

export async function changeMembershipExpiry(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { error } = await supabase.rpc("change_client_package_expiry", {
    p_package_id: str(form, "id"),
    p_expires_on: optional(form, "expires_on"),
    p_note: optional(form, "note") ?? undefined,
  });
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: (await getI18n()).t.membership.expirySaved };
}

export async function cancelMembership(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { error } = await supabase.rpc("cancel_client_package", {
    p_package_id: str(form, "id"),
    p_note: optional(form, "note") ?? undefined,
  });
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: (await getI18n()).t.membership.cancelled };
}

export async function setSessionMembership(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { error } = await supabase.rpc("set_session_package", {
    p_session_id: str(form, "id"),
    p_package_id: optional(form, "package_id"),
  });
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: (await getI18n()).t.session.membershipChanged };
}

// ---------------------------------------------------------------- payments

const METHODS = ["cash", "bank_transfer", "card", "other"] as const;

export async function recordPayment(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { t } = await getI18n();
  const amount = money(form, "amount");
  if (!amount) return { error: t.db["Enter an amount above zero"] };
  const method = METHODS.find((m) => m === str(form, "method")) ?? "cash";
  const { error } = await supabase.rpc("record_client_payment", {
    p_client_id: str(form, "client_id"),
    p_amount: amount,
    p_paid_on: optional(form, "paid_on") ?? undefined,
    p_method: method,
    p_note: optional(form, "note") ?? undefined,
  });
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: t.payments.paymentSaved };
}

export async function addCharge(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { t } = await getI18n();
  const amount = money(form, "amount");
  if (!amount) return { error: t.db["Enter an amount above zero"] };
  const { error } = await supabase.rpc("add_client_charge", {
    p_client_id: str(form, "client_id"),
    p_amount: amount,
    p_description: optional(form, "description"),
    p_charged_on: optional(form, "charged_on") ?? undefined,
    p_session_id: optional(form, "session_id") ?? undefined,
  });
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: t.payments.chargeSaved };
}

export async function voidMoneyEntry(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { error } = await supabase.rpc("void_money_transaction", {
    p_id: str(form, "id"),
    p_reason: optional(form, "reason") ?? undefined,
  });
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: (await getI18n()).t.payments.voidedOk };
}

export async function updatePaymentSettings(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const { error } = await supabase
    .from("trainers")
    .update({ session_price: money(form, "session_price") })
    .eq("id", trainer.id);
  if (error) return { error: error.code === "23514" ? t.common.somethingWrong : await friendlyError(error) };
  refresh();
  return { ok: t.common.saved };
}
