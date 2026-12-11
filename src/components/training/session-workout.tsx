import type { SupabaseClient } from "@supabase/supabase-js";
import { Dumbbell } from "lucide-react";
import Link from "next/link";
import { getI18n } from "@/lib/i18n/server";
import type { Database } from "@/lib/supabase/database.types";
import { exerciseName, nextWorkout, pickerGroups, setText, targetText, workoutLetter } from "@/lib/training";
import { loadEntries, loadExercises, loadPlans, loadRotation } from "@/lib/training-data";
import type { TrainingSession } from "@/lib/types";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Section } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/input";
import { WorkoutLog, type LogEntry } from "@/components/training/workout-log";
import { startWorkout } from "@/app/t/training-actions";

/**
 * The "Workout" part of the trainer's session page: start the workout from
 * the client's plan, then log it set by set.
 */
export async function SessionWorkout({
  supabase,
  session,
}: {
  supabase: SupabaseClient<Database>;
  session: Pick<TrainingSession, "id" | "client_id" | "starts_at" | "status">;
}) {
  const { t, locale } = await getI18n();
  const { data: log } = await supabase.from("session_workouts").select("*").eq("session_id", session.id).maybeSingle();
  const skipped = session.status === "cancelled" || session.status === "no_show";
  if (skipped && !log) return null;

  const [exercises, { active }] = await Promise.all([loadExercises(supabase), loadPlans(supabase, session.client_id)]);

  if (!log) {
    const rotation = await loadRotation(supabase, session.client_id);
    const workouts = active?.workouts ?? [];
    const next = nextWorkout(workouts, rotation, session.starts_at);
    return (
      <Section title={t.training.workout}>
        <Card className="grid gap-3 p-4">
          <ActionForm action={startWorkout} className="gap-3">
            <input type="hidden" name="session_id" value={session.id} />
            {workouts.length ? (
              <NativeSelect name="plan_workout_id" defaultValue={next?.id ?? ""} aria-label={t.training.workout}>
                {workouts.map((w, i) => (
                  <option key={w.id} value={w.id}>
                    {workoutLetter(i)} · {w.name}
                  </option>
                ))}
                <option value="">{t.training.emptyWorkout}</option>
              </NativeSelect>
            ) : (
              <input type="hidden" name="plan_workout_id" value="" />
            )}
            <SubmitButton>
              <Dumbbell /> {t.training.startWorkout}
            </SubmitButton>
            {workouts.length ? <p className="text-xs text-muted-foreground">{t.training.startHint}</p> : null}
          </ActionForm>
          {!active ? (
            <Link href={`/t/clients/${session.client_id}/plan`} className="text-sm text-primary">
              {t.training.createPlan}
            </Link>
          ) : null}
        </Card>
      </Section>
    );
  }

  const entries = await loadEntries(supabase, [log.id]);

  // "last time": the client's previous result for each exercise.
  const exerciseIds = [...new Set(entries.map((e) => e.exercise_id))];
  const { data: earlier } = exerciseIds.length
    ? await supabase.from("exercise_progress").select("*").eq("client_id", session.client_id)
        .in("exercise_id", exerciseIds).lt("starts_at", session.starts_at).order("starts_at", { ascending: false }).limit(500)
    : { data: [] };
  const lastEntry = new Map<string, string>();
  for (const p of earlier ?? []) if (!lastEntry.has(p.exercise_id)) lastEntry.set(p.exercise_id, p.entry_id);
  const lastSets = lastEntry.size ? await loadEntriesSets(supabase, [...lastEntry.values()]) : new Map();

  const logEntries: LogEntry[] = entries.map((e) => {
    const ex = exercises.get(e.exercise_id);
    const kind = ex?.kind ?? "weight_reps";
    const prev = lastSets.get(lastEntry.get(e.exercise_id) ?? "") as { weight_kg: number | null; reps: number | null; seconds: number | null }[] | undefined;
    // Last time's heaviest done set (or longest / most reps).
    const top = prev?.length
      ? [...prev].sort((a, b) =>
          kind === "time" ? (b.seconds ?? 0) - (a.seconds ?? 0) : (b.weight_kg ?? 0) - (a.weight_kg ?? 0) || (b.reps ?? 0) - (a.reps ?? 0),
        )[0]
      : null;
    return {
      id: e.id,
      name: exerciseName(ex, locale),
      kind,
      target: e.target_sets ? targetText(e, kind, t, locale) : null,
      last: top ? setText(top, kind, t, locale) : null,
      note: e.note,
      sets: e.sets.map((s) => ({ id: s.id, set_no: s.set_no, weight_kg: s.weight_kg, reps: s.reps, seconds: s.seconds, done: s.done })),
    };
  });
  // Remount the log when sets are added or removed, so it starts from the saved state.
  const shape = logEntries.map((e) => e.id + ":" + e.sets.map((s) => s.id).join(",")).join("|");

  return (
    <Section title={log.name ? `${t.training.workout} · ${log.name}` : t.training.workout}>
      <WorkoutLog key={shape} workoutId={log.id} entries={logEntries} groups={pickerGroups(exercises.values(), t, locale)} />
    </Section>
  );
}

async function loadEntriesSets(supabase: SupabaseClient<Database>, entryIds: string[]) {
  const { data } = await supabase.from("workout_sets").select("entry_id, weight_kg, reps, seconds").in("entry_id", entryIds).eq("done", true);
  const map = new Map<string, { weight_kg: number | null; reps: number | null; seconds: number | null }[]>();
  for (const s of data ?? []) map.set(s.entry_id, [...(map.get(s.entry_id) ?? []), s]);
  return map;
}
