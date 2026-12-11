"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireTrainer } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { getI18n } from "@/lib/i18n/server";
import { EXERCISE_KINDS, MUSCLE_GROUPS, numField } from "@/lib/training";
import type { ActionState, ExerciseKind, MuscleGroup } from "@/lib/types";

// Training plans and workout logs. Only the trainer changes them; Row Level
// Security keeps every change inside their own workspace.

const str = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const optional = (form: FormData, key: string) => str(form, key) || null;
const intOrNull = (form: FormData, key: string) => {
  const n = Number.parseInt(str(form, key), 10);
  return Number.isFinite(n) ? n : null;
};

function refresh() {
  revalidatePath("/t", "layout");
  revalidatePath("/c", "layout");
}

// ------------------------------------------------------------------ plans

/** A client's new plan, or (without a client) a new plan in the library. */
export async function createPlan(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const clientId = optional(form, "client_id");
  const { data, error } = await supabase.from("training_plans").insert({
    trainer_id: trainer.id,
    client_id: clientId,
    name: str(form, "name") || t.training.plan,
    goal: optional(form, "goal"),
  }).select("id").single();
  if (error) return { error: await friendlyError(error) };
  refresh();
  const to = clientId ? `/t/clients/${clientId}/plan` : `/t/settings/plans/${data.id}`;
  redirect(`${to}?ok=${encodeURIComponent(t.training.planCreated)}`);
}

/**
 * Copies a plan: to a client (assign; their current plan is finished) or,
 * without a client, into the library. Then back to the page in "back".
 */
export async function copyPlan(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { t } = await getI18n();
  const clientId = optional(form, "client_id");
  const { error } = await supabase.rpc("copy_training_plan", { p_plan_id: str(form, "plan_id"), p_client_id: clientId });
  if (error) return { error: await friendlyError(error) };
  refresh();
  if (!clientId) {
    const back = str(form, "back");
    if (back.startsWith("/t/")) redirect(`${back}?ok=${encodeURIComponent(t.training.savedToLibrary)}`);
    return { ok: t.training.savedToLibrary };
  }
  const back = str(form, "back");
  if (back.startsWith("/t/settings/plans")) {
    const { data: c } = await supabase.from("clients").select("full_name").eq("id", clientId).maybeSingle();
    redirect(`${back}?ok=${encodeURIComponent(t.training.assignedTo(c?.full_name ?? ""))}`);
  }
  redirect(`/t/clients/${clientId}/plan?ok=${encodeURIComponent(t.training.copied)}`);
}

/** Deletes a plan from the library (clients' own plans are never deleted, only finished). */
export async function deleteLibraryPlan(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { t } = await getI18n();
  const { error } = await supabase.from("training_plans").delete().eq("id", str(form, "id")).is("client_id", null);
  if (error) return { error: await friendlyError(error) };
  refresh();
  redirect(`/t/settings/plans?ok=${encodeURIComponent(t.training.planDeleted)}`);
}

export async function updatePlan(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { t } = await getI18n();
  const name = str(form, "name");
  if (!name) return { error: t.training.planName };
  const { error } = await supabase.from("training_plans").update({ name, goal: optional(form, "goal") }).eq("id", str(form, "id"));
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: t.common.saved };
}

export async function finishPlan(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const { error } = await supabase.from("training_plans")
    .update({ is_active: false, ended_on: new Date().toLocaleDateString("sv-SE", { timeZone: trainer.timezone }) })
    .eq("id", str(form, "id"));
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: t.training.planFinished };
}

// ---------------------------------------------------------------- workouts

export async function addWorkout(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const planId = str(form, "plan_id");
  const name = str(form, "name");
  if (!name) return { error: t.training.workoutName };
  const { data: last } = await supabase.from("plan_workouts").select("position").eq("plan_id", planId)
    .order("position", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("plan_workouts").insert({
    trainer_id: trainer.id,
    plan_id: planId,
    name,
    position: (last?.position ?? -1) + 1,
  });
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: t.common.saved };
}

export async function renameWorkout(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { t } = await getI18n();
  const name = str(form, "name");
  if (!name) return { error: t.training.workoutName };
  const { error } = await supabase.from("plan_workouts").update({ name }).eq("id", str(form, "id"));
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: t.common.saved };
}

export async function deleteWorkout(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { error } = await supabase.from("plan_workouts").delete().eq("id", str(form, "id"));
  if (error) return { error: await friendlyError(error) };
  refresh();
  return null;
}

/** Moves an item one place up or down in its list (renumbering the whole list). */
async function reorder(
  list: { id: string; position: number }[],
  id: string,
  up: boolean,
  save: (id: string, position: number) => PromiseLike<unknown>,
) {
  const i = list.findIndex((r) => r.id === id);
  const j = up ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  await Promise.all(list.map((r, k) => (r.position === k ? null : save(r.id, k))));
  refresh();
}

export async function moveWorkout(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const id = str(form, "id");
  const { data: row } = await supabase.from("plan_workouts").select("plan_id").eq("id", id).maybeSingle();
  if (!row) return null;
  const { data: list } = await supabase.from("plan_workouts").select("id, position").eq("plan_id", row.plan_id)
    .order("position").order("created_at");
  await reorder(list ?? [], id, str(form, "dir") === "up", (rid, position) =>
    supabase.from("plan_workouts").update({ position }).eq("id", rid));
  return null;
}

// --------------------------------------------------------- plan exercises

function targets(form: FormData) {
  const sets = intOrNull(form, "target_sets") ?? 3;
  return {
    target_sets: Math.min(Math.max(sets, 1), 20),
    target_reps: intOrNull(form, "target_reps"),
    target_weight: numField(form, "target_weight"),
    target_seconds: intOrNull(form, "target_seconds"),
    note: optional(form, "note"),
  };
}

export async function addPlanExercise(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const workoutId = str(form, "workout_id");
  const exerciseId = str(form, "exercise_id");
  if (!exerciseId) return { error: t.training.pickExercise };
  const { data: last } = await supabase.from("plan_exercises").select("position").eq("workout_id", workoutId)
    .order("position", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("plan_exercises").insert({
    trainer_id: trainer.id,
    workout_id: workoutId,
    exercise_id: exerciseId,
    position: (last?.position ?? -1) + 1,
    ...targets(form),
  });
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: t.common.saved };
}

export async function updatePlanExercise(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { t } = await getI18n();
  const { error } = await supabase.from("plan_exercises").update(targets(form)).eq("id", str(form, "id"));
  if (error) return { error: await friendlyError(error) };
  refresh();
  return { ok: t.common.saved };
}

export async function deletePlanExercise(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { error } = await supabase.from("plan_exercises").delete().eq("id", str(form, "id"));
  if (error) return { error: await friendlyError(error) };
  refresh();
  return null;
}

export async function movePlanExercise(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const id = str(form, "id");
  const { data: row } = await supabase.from("plan_exercises").select("workout_id").eq("id", id).maybeSingle();
  if (!row) return null;
  const { data: list } = await supabase.from("plan_exercises").select("id, position").eq("workout_id", row.workout_id)
    .order("position").order("created_at");
  await reorder(list ?? [], id, str(form, "dir") === "up", (rid, position) =>
    supabase.from("plan_exercises").update({ position }).eq("id", rid));
  return null;
}

// --------------------------------------------------------- own exercises

export async function createExercise(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const name = str(form, "name");
  if (!name) return { error: t.training.exerciseName };
  const group = str(form, "muscle_group") as MuscleGroup;
  const kind = str(form, "kind") as ExerciseKind;
  const { data, error } = await supabase.from("exercises").insert({
    trainer_id: trainer.id,
    name: name.slice(0, 100),
    muscle_group: MUSCLE_GROUPS.includes(group) ? group : "full_body",
    kind: EXERCISE_KINDS.includes(kind) ? kind : "weight_reps",
  }).select("id").single();
  if (error) return { error: error.code === "23505" ? t.training.exerciseExists : await friendlyError(error) };
  refresh();
  return { ok: t.training.exerciseCreated, data: { id: data.id } };
}

// ------------------------------------------------------------ workout log

export async function startWorkout(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const planWorkoutId = str(form, "plan_workout_id");
  const { error } = await supabase.rpc("start_session_workout", {
    p_session_id: str(form, "session_id"),
    ...(planWorkoutId ? { p_plan_workout_id: planWorkoutId } : {}),
  });
  if (error) return { error: await friendlyError(error) };
  refresh();
  return null;
}

export async function removeWorkoutLog(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { error } = await supabase.from("session_workouts").delete().eq("id", str(form, "id"));
  if (error) return { error: await friendlyError(error) };
  refresh();
  return null;
}

export async function addLogExercise(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase } = await requireTrainer();
  const { t } = await getI18n();
  const exerciseId = str(form, "exercise_id");
  if (!exerciseId) return { error: t.training.pickExercise };
  const { error } = await supabase.rpc("add_workout_exercise", {
    p_session_workout_id: str(form, "session_workout_id"),
    p_exercise_id: exerciseId,
  });
  if (error) return { error: await friendlyError(error) };
  refresh();
  return null;
}

export async function removeLogEntry(id: string): Promise<{ error?: string }> {
  const { supabase } = await requireTrainer();
  const { error } = await supabase.from("workout_entries").delete().eq("id", id);
  if (error) return { error: await friendlyError(error) };
  refresh();
  return {};
}

/** Adds a set to an exercise in the log, copying the last set's numbers. */
export async function addLogSet(entryId: string): Promise<{ error?: string }> {
  const { supabase, trainer } = await requireTrainer();
  const { data: last } = await supabase.from("workout_sets").select("*").eq("entry_id", entryId)
    .order("set_no", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("workout_sets").insert({
    trainer_id: trainer.id,
    entry_id: entryId,
    set_no: (last?.set_no ?? 0) + 1,
    weight_kg: last?.weight_kg ?? null,
    reps: last?.reps ?? null,
    seconds: last?.seconds ?? null,
  });
  if (error) return { error: await friendlyError(error) };
  refresh();
  return {};
}

export async function deleteLogSet(id: string): Promise<{ error?: string }> {
  const { supabase } = await requireTrainer();
  const { data: set } = await supabase.from("workout_sets").select("entry_id, set_no").eq("id", id).maybeSingle();
  const { error } = await supabase.from("workout_sets").delete().eq("id", id);
  if (error) return { error: await friendlyError(error) };
  // Close the gap in the numbering.
  if (set) {
    const { data: later } = await supabase.from("workout_sets").select("id, set_no").eq("entry_id", set.entry_id)
      .gt("set_no", set.set_no).order("set_no");
    for (const s of later ?? []) await supabase.from("workout_sets").update({ set_no: s.set_no - 1 }).eq("id", s.id);
  }
  refresh();
  return {};
}

/** Saves one set as the trainer types or taps ✓. Called straight from the log, no page reload. */
export async function saveLogSet(input: {
  id: string;
  weight_kg: number | null;
  reps: number | null;
  seconds: number | null;
  done: boolean;
}): Promise<{ error?: string }> {
  const { supabase } = await requireTrainer();
  const clean = (n: number | null, max: number, decimals = 0) => {
    if (n == null || !Number.isFinite(n)) return null;
    const f = 10 ** decimals;
    return Math.min(Math.max(Math.round(n * f) / f, 0), max);
  };
  const { error } = await supabase.from("workout_sets").update({
    weight_kg: clean(input.weight_kg, 1000, 2),
    reps: clean(input.reps, 1000),
    seconds: clean(input.seconds, 36000),
    done: !!input.done,
  }).eq("id", input.id);
  if (error) return { error: await friendlyError(error) };
  revalidatePath("/c", "layout");
  return {};
}
