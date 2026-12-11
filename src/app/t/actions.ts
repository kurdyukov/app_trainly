"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireTrainer } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { getI18n } from "@/lib/i18n/server";
import { siteOrigin } from "@/lib/origin";
import { fmtDate, isValidDate, toInstant, today } from "@/lib/time";
import { daysBetween, firstOnOrAfter } from "@/lib/series";
import type { ActionState, SessionStatus } from "@/lib/types";
import type { Database } from "@/lib/supabase/database.types";

// Every action runs as the logged-in trainer; Row Level Security in the
// database makes sure they only touch rows of their own workspace.

const str = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const optional = (form: FormData, key: string) => str(form, key) || null;
const int = (form: FormData, key: string) => Number.parseInt(str(form, key), 10);

function refresh() {
  revalidatePath("/t", "layout");
}

// ---------------------------------------------------------------- sessions

/**
 * The "New session" flow: a one-time session with its own price, or a
 * membership session on an existing membership or a new one typed in place.
 * Everything (membership, session, payment) is saved together or not at all.
 */
export async function createSession(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { t, locale } = await getI18n();
  const date = str(form, "date");
  const start = toInstant(date, str(form, "time"), trainer.timezone);
  const minutes = int(form, "minutes") || trainer.default_session_minutes;
  if (minutes < 10 || minutes > 480) return { error: t.db["Length must be 10 to 480 minutes"] };
  const paid = str(form, "paid") === "on";
  const method = METHODS.find((m) => m === str(form, "method")) ?? "cash";
  const args: Parameters<typeof bookSessionRpc>[1] = {
    p_client_id: str(form, "client_id"),
    p_starts_at: start.toISOString(),
    p_ends_at: new Date(start.getTime() + minutes * 60_000).toISOString(),
    p_location: optional(form, "location") ?? undefined,
    p_notes: optional(form, "notes") ?? undefined,
  };

  if (str(form, "type") === "single") {
    const price = money(form, "price") ?? 0;
    args.p_price = price;
    if (paid && price > 0) {
      args.p_paid_method = method;
      args.p_payment_note = t.newSession.paymentNoteSingle(fmtDate(date, locale, { day: "numeric", month: "numeric", year: "numeric" }));
    }
  } else {
    const packageId = str(form, "package_id");
    if (!packageId) return { error: t.newSession.pickMembership };
    if (packageId === "new") {
      const count = int(form, "session_count");
      if (!(count >= 1 && count <= 1000)) return { error: t.db["Number of sessions must be 1 to 1000"] };
      const name = str(form, "name") || t.newSession.namePlaceholder(count);
      const price = money(form, "total");
      args.p_membership = {
        name,
        session_count: count,
        purchased_on: optional(form, "purchased_on"),
        expires_on: optional(form, "expires_on"),
        price,
      };
      if (paid && price) {
        args.p_paid_method = method;
        args.p_payment_note = name;
      }
    } else {
      args.p_package_id = packageId;
    }
  }

  const { data, error } = await bookSessionRpc(supabase, args);
  if (error) return { error: await friendlyError(error) };
  refresh();
  redirect(`/t/sessions/${data}?ok=${encodeURIComponent(t.session.created)}`);
}

type Supabase = Awaited<ReturnType<typeof requireTrainer>>["supabase"];
function bookSessionRpc(supabase: Supabase, args: Database["public"]["Functions"]["book_session"]["Args"]) {
  return supabase.rpc("book_session", args);
}

/** "New client" inside the New session flow: add them and carry on with the session. */
export async function createClientForSession(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const { data, error } = await supabase
    .from("clients")
    .insert({
      trainer_id: trainer.id,
      full_name: str(form, "full_name"),
      phone: optional(form, "phone"),
      email: optional(form, "email")?.toLowerCase() ?? null,
    })
    .select("id")
    .single();
  if (error) return { error: await clientError(error) };
  refresh();
  const back = new URLSearchParams();
  for (const key of ["type", "date", "time", "minutes"]) if (str(form, key)) back.set(key, str(form, key));
  back.set("client", data.id);
  back.set("ok", t.newSession.clientCreated);
  redirect(`/t/calendar/new?${back}`);
}

export async function setSessionStatus(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { t } = await getI18n();
  const status = str(form, "status") as SessionStatus;
  const cancelled = status === "cancelled";
  // "This and following" on a permanent session: stop the series from here.
  if (cancelled && str(form, "scope") === "following") {
    const { data: s } = await supabase.from("training_sessions").select("series_id, series_date").eq("id", str(form, "id")).maybeSingle();
    if (s?.series_id && s.series_date) {
      const { data: n, error } = await supabase.rpc("end_series", {
        p_series_id: s.series_id,
        p_from: s.series_date,
        p_reason: optional(form, "reason"),
      });
      if (error) return { error: await friendlyError(error) };
      // This session too, also when it was changed by hand.
      await supabase.from("training_sessions")
        .update({ status: "cancelled", cancelled_by: "trainer", cancellation_reason: optional(form, "reason") })
        .eq("id", str(form, "id")).eq("status", "confirmed");
      refresh();
      return { ok: t.series.stopped(Math.max(n ?? 0, 1)) };
    }
  }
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

/** Booking rules and cancellation rules: one form, one save. */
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
      late_cancel_hours: int(form, "late_cancel_hours"),
      late_cancel_deducts: form.get("late_cancel_deducts") === "on",
      no_show_deducts: form.get("no_show_deducts") === "on",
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

// ------------------------------------------------------- permanent sessions

/** Moves one session, or (scope "following") it and every later one of its permanent session. */
export async function changeSessionTime(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const tz = trainer.timezone;
  const id = str(form, "id");
  const date = str(form, "date");
  const time = str(form, "time");
  const minutes = int(form, "minutes");
  if (!isValidDate(date) || !/^\d{2}:\d{2}/.test(time) || !(minutes >= 10 && minutes <= 480)) {
    return { error: t.common.somethingWrong };
  }
  const location = optional(form, "location");
  const start = toInstant(date, time, tz);
  const { data: s } = await supabase
    .from("training_sessions").select("*, series:session_series!training_sessions_series_fkey(*), client:clients(user_id)").eq("id", id).maybeSingle();
  if (!s) return { error: t.db["Session not found"] };
  // No approval from the client: the database leaves them an in-app notice
  // (when they have the app), so say so.
  const notified = !!s.client?.user_id;

  const moveThis = () =>
    supabase
      .from("training_sessions")
      .update({ starts_at: start.toISOString(), ends_at: new Date(start.getTime() + minutes * 60_000).toISOString(), location })
      .eq("id", id);

  if (str(form, "scope") === "following" && s.series && s.series_date) {
    const { data, error } = await supabase.rpc("change_series", {
      p_series_id: s.series.id,
      p_from: s.series_date,
      p_shift_days: daysBetween(s.series_date, date),
      p_start_time: time,
      p_minutes: minutes,
      p_location: location,
      p_notes: s.series.notes,
    });
    if (error) return { error: await friendlyError(error) };
    // A session changed by hand earlier stays put in the series change; this
    // one was asked for explicitly, so move it too.
    if (s.series_detached) {
      const { error: moveError } = await moveThis();
      if (moveError) return { error: await friendlyError(moveError) };
    }
    const r = data as { conflicts: number };
    refresh();
    const ok = [t.series.changedOk, r.conflicts ? t.series.conflictsFound(r.conflicts) : "", notified ? t.session.clientNotified : ""];
    return { ok: ok.filter(Boolean).join(" ") };
  }

  const { error } = await moveThis();
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: notified ? t.session.movedNotified : t.session.moved };
}

/** One permanent session per picked weekday. */
export async function createSeries(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const weekdays = form.getAll("weekday").map((w) => Number(w)).filter((w) => w >= 1 && w <= 7);
  if (!weekdays.length) return { error: t.series.pickDay };
  const startDate = isValidDate(str(form, "starts_on")) ? str(form, "starts_on") : today(trainer.timezone);
  const clientId = str(form, "client_id");
  let created = 0;
  let conflicts = 0;
  let lastId = "";
  for (const wd of weekdays) {
    const { data, error } = await supabase.rpc("create_series", {
      p_client_id: clientId,
      p_starts_on: firstOnOrAfter(startDate, wd),
      p_start_time: str(form, "time"),
      p_minutes: int(form, "minutes"),
      p_interval_weeks: int(form, "interval_weeks") || 1,
      p_ends_on: optional(form, "ends_on"),
      p_location: optional(form, "location"),
      p_notes: optional(form, "notes"),
    });
    if (error) return { error: await friendlyError(error) };
    const r = data as { id: string; created: number; conflicts: number };
    created += r.created;
    conflicts += r.conflicts;
    lastId = r.id;
  }
  refresh();
  const ok = encodeURIComponent(conflicts ? `${t.series.createdOk(created)} ${t.series.conflictsFound(conflicts)}` : t.series.createdOk(created));
  redirect(weekdays.length === 1 ? `/t/series/${lastId}?ok=${ok}` : `/t/clients/${clientId}?ok=${ok}`);
}

/** "Change from a date" on the permanent session page. */
export async function editSeries(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const id = str(form, "id");
  const { data: ser } = await supabase.from("session_series").select("*").eq("id", id).maybeSingle();
  if (!ser) return { error: t.db["Permanent session not found"] };
  const from = isValidDate(str(form, "from")) ? str(form, "from") : today(trainer.timezone);
  const weekday = int(form, "weekday");
  // The slot moves to the nearest picked weekday, forwards or backwards.
  let shift = weekday - ser.weekday;
  if (shift > 3) shift -= 7;
  if (shift < -3) shift += 7;
  const { data, error } = await supabase.rpc("change_series", {
    p_series_id: id,
    p_from: from,
    p_shift_days: shift,
    p_start_time: str(form, "time"),
    p_minutes: int(form, "minutes"),
    p_location: optional(form, "location"),
    p_notes: optional(form, "notes"),
  });
  if (error) return { error: await friendlyError(error) };
  const r = data as { id: string; conflicts: number };
  refresh();
  const ok = encodeURIComponent(r.conflicts ? `${t.series.changedOk} ${t.series.conflictsFound(r.conflicts)}` : t.series.changedOk);
  redirect(`/t/series/${r.id}?ok=${ok}`);
}

export async function endSeries(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const { data, error } = await supabase.rpc("end_series", {
    p_series_id: str(form, "id"),
    p_from: isValidDate(str(form, "from")) ? str(form, "from") : today(trainer.timezone),
    p_reason: optional(form, "reason"),
  });
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: t.series.stopped(data ?? 0) };
}

export async function resolveSeriesConflict(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const seriesId = str(form, "series_id");
  const date = str(form, "date");
  const how = str(form, "how");
  if (how === "skip") {
    const { error } = await supabase.rpc("skip_series_date", { p_series_id: seriesId, p_date: date });
    if (error) return { error: await friendlyError(error) };
    refresh();
    return { ok: t.series.skipped };
  }
  if (how === "place") {
    const day = str(form, "new_date") || date;
    const time = str(form, "time");
    if (!isValidDate(day) || !time) return { error: t.common.somethingWrong };
    const { error } = await supabase.rpc("place_series_date", {
      p_series_id: seriesId,
      p_date: date,
      p_starts_at: toInstant(day, time, trainer.timezone).toISOString(),
      p_minutes: int(form, "minutes"),
    });
    if (error) return { error: await friendlyError(error) };
    refresh();
    return { ok: t.series.placed };
  }
  const { data, error } = await supabase.rpc("retry_series_date", { p_series_id: seriesId, p_date: date });
  if (error) return { error: await friendlyError(error) };
  refresh();
  return data === "conflict" ? { error: t.series.stillTaken } : { ok: t.series.placed };
}

export async function cancelSessionsInTimeOff(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { t } = await getI18n();
  const { data, error } = await supabase.rpc("cancel_sessions_in_time_off", { p_blocked_id: str(form, "id") });
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: t.settings.timeOffCancelled(data ?? 0) };
}

export async function resetTrainerCalendarFeed(): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { error } = await supabase.rpc("reset_calendar_feed", {});
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: (await getI18n()).t.calendarSync.created };
}
