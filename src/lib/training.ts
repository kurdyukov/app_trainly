// Training plans and workout logs: names, formatting and progress maths.
// Shared by the trainer and the client pages, and by client components.

import { intlLocale, type Locale, type Messages } from "@/lib/i18n";
import type { Exercise, ExerciseKind, ExerciseProgress, MuscleGroup, PlanWorkout, WorkoutSet } from "@/lib/types";

export const MUSCLE_GROUPS: MuscleGroup[] = ["legs", "glutes", "back", "chest", "shoulders", "arms", "core", "full_body", "cardio"];
export const EXERCISE_KINDS: ExerciseKind[] = ["weight_reps", "reps", "time"];

type Named = Pick<Exercise, "name" | "name_cs" | "name_ru">;

/** The exercise's name in the reader's language (built-ins have all three; own exercises one). */
export function exerciseName(e: Named | undefined | null, locale: Locale): string {
  if (!e) return "?";
  if (locale === "cs" && e.name_cs) return e.name_cs;
  if (locale === "ru" && e.name_ru) return e.name_ru;
  return e.name;
}

/** "42.5" / "42,5", without trailing zeros. */
export function fmtNum(n: number | null | undefined, locale: Locale): string {
  if (n == null) return "";
  return new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 2 }).format(Number(n));
}

/** Plan target as text: "4 × 8 · 50 kg", "3 × 45 s", "3 × 12". */
export function targetText(
  x: { target_sets: number | null; target_reps: number | null; target_weight: number | null; target_seconds: number | null },
  kind: ExerciseKind,
  t: Messages,
  locale: Locale,
): string {
  const sets = x.target_sets ?? 0;
  let base = "";
  if (kind === "time") base = x.target_seconds ? `${sets} × ${x.target_seconds} ${t.training.sec}` : `${sets} ×`;
  else base = x.target_reps ? `${sets} × ${x.target_reps}` : `${sets} ×`;
  if (kind === "weight_reps" && x.target_weight != null) base += ` · ${fmtNum(x.target_weight, locale)} ${t.training.kg}`;
  return base;
}

/** One set as text: "42.5×8", "12", "60 s". */
export function setText(s: Pick<WorkoutSet, "weight_kg" | "reps" | "seconds">, kind: ExerciseKind, t: Messages, locale: Locale): string {
  if (kind === "time") return s.seconds != null ? `${s.seconds} ${t.training.sec}` : "–";
  if (kind === "reps") return s.reps != null ? String(s.reps) : "–";
  if (s.weight_kg == null) return s.reps != null ? `${s.reps}` : "–";
  return `${fmtNum(s.weight_kg, locale)}×${s.reps ?? "?"}`;
}

/** The headline result of a session for one exercise: "70 kg", "15", "60 s". */
export function bestText(p: ExerciseProgress, kind: ExerciseKind, t: Messages, locale: Locale): string {
  if (kind === "time") return `${p.max_seconds ?? 0} ${t.training.sec}`;
  if (kind === "reps" || p.max_weight == null) return `${p.max_reps ?? 0}`;
  return `${fmtNum(p.max_weight, locale)} ${t.training.kg}`;
}

/** The number progress is measured by for this kind of exercise. */
export function mainValue(p: ExerciseProgress, kind: ExerciseKind): number {
  if (kind === "time") return Number(p.max_seconds ?? 0);
  if (kind === "reps" || p.max_weight == null) return Number(p.max_reps ?? 0);
  return Number(p.max_weight);
}

export type Metric = "weight" | "e1rm" | "volume" | "reps" | "seconds";

export function metricsFor(kind: ExerciseKind): Metric[] {
  if (kind === "time") return ["seconds"];
  if (kind === "reps") return ["reps"];
  return ["weight", "e1rm", "volume"];
}

export function metricValue(p: ExerciseProgress, m: Metric): number | null {
  const v = { weight: p.max_weight, e1rm: p.est_1rm, volume: p.volume, reps: p.max_reps, seconds: p.max_seconds }[m];
  return v == null ? null : Number(v);
}

/**
 * Progress rows of one client, oldest first, marked with personal records:
 * a session beats everything before it for that exercise (the first time
 * never counts as a record).
 */
export function markRecords(rows: ExerciseProgress[], kindOf: (exerciseId: string) => ExerciseKind) {
  const sorted = [...rows].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const best = new Map<string, number>();
  const records = new Set<string>(); // entry ids
  const delta = new Map<string, number>(); // entry id -> change since the previous time
  const prev = new Map<string, number>();
  for (const r of sorted) {
    const v = mainValue(r, kindOf(r.exercise_id));
    const b = best.get(r.exercise_id);
    if (b != null && v > b) records.add(r.entry_id);
    const p = prev.get(r.exercise_id);
    if (p != null) delta.set(r.entry_id, v - p);
    best.set(r.exercise_id, Math.max(b ?? v, v));
    prev.set(r.exercise_id, v);
  }
  return { records, delta };
}

/**
 * The plan workout that comes next: the one after the workout of the latest
 * logged session (before `before`, if given), else the first.
 */
export function nextWorkout(
  workouts: PlanWorkout[],
  logs: { plan_workout_id: string | null; starts_at: string }[],
  before?: string,
): PlanWorkout | null {
  if (!workouts.length) return null;
  const ids = new Set(workouts.map((w) => w.id));
  const last = logs
    .filter((l) => l.plan_workout_id && ids.has(l.plan_workout_id) && (!before || l.starts_at < before))
    .sort((a, b) => b.starts_at.localeCompare(a.starts_at))[0];
  if (!last) return workouts[0];
  const i = workouts.findIndex((w) => w.id === last.plan_workout_id);
  return workouts[(i + 1) % workouts.length];
}

/** Letter badge for a workout by position: A, B, C ... */
export function workoutLetter(index: number): string {
  return String.fromCharCode(65 + (index % 26));
}

/** Exercises grouped by muscle group, sorted by name, for pickers. */
export function groupExercises(list: Exercise[], locale: Locale) {
  const groups = new Map<MuscleGroup, Exercise[]>();
  for (const g of MUSCLE_GROUPS) groups.set(g, []);
  for (const e of list) if (!e.archived) groups.get(e.muscle_group)!.push(e);
  for (const arr of groups.values()) arr.sort((a, b) => exerciseName(a, locale).localeCompare(exerciseName(b, locale), locale));
  return [...groups].filter(([, arr]) => arr.length);
}

/** A form value like "42,5" or "42.5" as a number (2 decimals), or null when empty or not a number. */
export function numField(form: FormData, key: string): number | null {
  const raw = String(form.get(key) ?? "").trim().replace(",", ".");
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

export type PickerGroup = { label: string; options: { id: string; name: string; kind: ExerciseKind }[] };

/** Exercise picker groups: the trainer's own exercises first, then built-ins by muscle group. */
export function pickerGroups(list: Iterable<Exercise>, t: Messages, locale: Locale): PickerGroup[] {
  const all = [...list].filter((e) => !e.archived);
  const opt = (e: Exercise) => ({ id: e.id, name: exerciseName(e, locale), kind: e.kind });
  const own = all.filter((e) => e.trainer_id).sort((a, b) => a.name.localeCompare(b.name, locale));
  const groups: PickerGroup[] = own.length ? [{ label: t.training.yourExercises, options: own.map(opt) }] : [];
  for (const [g, arr] of groupExercises(all.filter((e) => !e.trainer_id), locale)) {
    groups.push({ label: t.training.muscles[g], options: arr.map(opt) });
  }
  return groups;
}
