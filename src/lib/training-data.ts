import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type {
  Exercise,
  ExerciseProgress,
  PlanExercise,
  PlanWorkout,
  SessionStatus,
  SessionWorkout,
  TrainingPlan,
  WorkoutEntry,
  WorkoutSet,
} from "@/lib/types";

// Loading plans and workout logs. Used by the trainer and the client pages:
// Row Level Security decides what each of them gets.

type Db = SupabaseClient<Database>;

/** Every exercise this person may see (built-ins and the trainer's own), by id. */
export async function loadExercises(supabase: Db): Promise<Map<string, Exercise>> {
  const { data } = await supabase.from("exercises").select("*").order("name").limit(2000);
  return new Map((data ?? []).map((e) => [e.id, e]));
}

export type PlanData = {
  plan: TrainingPlan;
  workouts: (PlanWorkout & { exercises: PlanExercise[] })[];
};

/** A plan with its workouts and their exercises, in order. */
export async function loadPlanDetails(supabase: Db, plan: TrainingPlan): Promise<PlanData> {
  const { data: workouts } = await supabase.from("plan_workouts").select("*").eq("plan_id", plan.id)
    .order("position").order("created_at");
  const ids = (workouts ?? []).map((w) => w.id);
  const { data: exercises } = ids.length
    ? await supabase.from("plan_exercises").select("*").in("workout_id", ids).order("position").order("created_at")
    : { data: [] as PlanExercise[] };
  return {
    plan,
    workouts: (workouts ?? []).map((w) => ({ ...w, exercises: (exercises ?? []).filter((e) => e.workout_id === w.id) })),
  };
}

/** The client's plans: the active one with details, and the finished ones. */
export async function loadPlans(supabase: Db, clientId: string) {
  const { data: plans } = await supabase.from("training_plans").select("*").eq("client_id", clientId)
    .order("is_active", { ascending: false }).order("started_on", { ascending: false });
  const active = (plans ?? []).find((p) => p.is_active) ?? null;
  return {
    active: active ? await loadPlanDetails(supabase, active) : null,
    past: (plans ?? []).filter((p) => !p.is_active),
  };
}

export type LoggedWorkout = SessionWorkout & {
  starts_at: string;
  status: SessionStatus;
  entries: (WorkoutEntry & { sets: WorkoutSet[] })[];
};

/** The client's logged workouts of sessions that have started, newest first, with sessions, entries and sets. */
export async function loadLogs(supabase: Db, clientId: string, limit = 60): Promise<LoggedWorkout[]> {
  const { data: logs } = await supabase.from("session_workouts").select("*").eq("client_id", clientId).limit(1000);
  if (!logs?.length) return [];
  const { data: sessions } = await supabase.from("training_sessions").select("id, starts_at, status")
    .eq("client_id", clientId).limit(5000);
  const sessionById = new Map((sessions ?? []).map((s) => [s.id, s]));
  const sorted = logs
    .filter((l) => sessionById.has(l.session_id))
    // Workouts prepared ahead of a coming session are not history yet.
    .filter((l) => new Date(sessionById.get(l.session_id)!.starts_at).getTime() <= Date.now())
    .map((l) => ({ ...l, starts_at: sessionById.get(l.session_id)!.starts_at, status: sessionById.get(l.session_id)!.status }))
    .sort((a, b) => b.starts_at.localeCompare(a.starts_at))
    .slice(0, limit);
  const entries = await loadEntries(supabase, sorted.map((l) => l.id));
  return sorted.map((l) => ({ ...l, entries: entries.filter((e) => e.session_workout_id === l.id) }));
}

/** Entries with their sets, in order, for some logs. */
export async function loadEntries(supabase: Db, workoutIds: string[]) {
  if (!workoutIds.length) return [];
  const { data: entries } = await supabase.from("workout_entries").select("*").in("session_workout_id", workoutIds)
    .order("position").order("created_at");
  const entryIds = (entries ?? []).map((e) => e.id);
  const sets: WorkoutSet[] = [];
  // Keep the id lists short enough for a URL.
  for (let i = 0; i < entryIds.length; i += 150) {
    const { data } = await supabase.from("workout_sets").select("*").in("entry_id", entryIds.slice(i, i + 150)).order("set_no");
    sets.push(...(data ?? []));
  }
  return (entries ?? []).map((e) => ({ ...e, sets: sets.filter((s) => s.entry_id === e.id) }));
}

/** Done-set results per session and exercise for the client, oldest first. */
export async function loadProgress(supabase: Db, clientId: string): Promise<ExerciseProgress[]> {
  const { data } = await supabase.from("exercise_progress").select("*").eq("client_id", clientId)
    .order("starts_at").limit(5000);
  return data ?? [];
}

/** Which workout each logged session followed, for picking the next one. */
export async function loadRotation(supabase: Db, clientId: string) {
  const { data: logs } = await supabase.from("session_workouts").select("session_id, plan_workout_id").eq("client_id", clientId)
    .not("plan_workout_id", "is", null).limit(1000);
  if (!logs?.length) return [];
  const { data: sessions } = await supabase.from("training_sessions").select("id, starts_at").eq("client_id", clientId).limit(5000);
  const at = new Map((sessions ?? []).map((s) => [s.id, s.starts_at]));
  return logs.filter((l) => at.has(l.session_id)).map((l) => ({ plan_workout_id: l.plan_workout_id, starts_at: at.get(l.session_id)! }));
}
