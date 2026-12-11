import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { getI18n } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/time";
import { EXERCISE_KINDS, MUSCLE_GROUPS, exerciseName, pickerGroups, targetText, workoutLetter } from "@/lib/training";
import type { PlanData } from "@/lib/training-data";
import type { Exercise, PlanWorkout } from "@/lib/types";
import { Section } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { ExercisePicker, TargetFields } from "@/components/training/exercise-picker";
import {
  addPlanExercise,
  addWorkout,
  createExercise,
  deletePlanExercise,
  deleteWorkout,
  finishPlan,
  movePlanExercise,
  moveWorkout,
  renameWorkout,
  updatePlan,
  updatePlanExercise,
} from "@/app/t/training-actions";

/**
 * Editing a training plan: name and goal, workouts and their exercises with
 * targets. Used for a client's plan and for a plan in the library.
 */
export async function PlanEditor({
  data,
  exercises,
  next,
  library = false,
}: {
  data: PlanData;
  exercises: Map<string, Exercise>;
  /** The client's next workout (client plans only). */
  next?: PlanWorkout | null;
  /** A plan in the library (no client): no start date, next workout or "finish". */
  library?: boolean;
}) {
  const { t, locale } = await getI18n();
  const groups = pickerGroups(exercises.values(), t, locale);
  return (
    <>
          <Section>
            <Card className="p-4">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-base font-semibold">{data.plan.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {library
                      ? data.plan.goal ?? t.training.libraryPlan
                      : `${t.training.started(fmtDate(data.plan.started_on, locale, { day: "numeric", month: "short", year: "numeric" }))}${data.plan.goal ? ` · ${data.plan.goal}` : ""}`}
                  </div>
                </div>
                {library ? null : <Badge variant="success">{t.training.active}</Badge>}
              </div>
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-medium text-primary">{t.training.planDetails}</summary>
                <ActionForm action={updatePlan} className="mt-3">
                  <input type="hidden" name="id" value={data.plan.id} />
                  <Field label={t.training.planName} htmlFor="edit-plan-name">
                    <Input id="edit-plan-name" name="name" maxLength={100} defaultValue={data.plan.name} required />
                  </Field>
                  <Field label={`${t.training.goal} (${t.common.optional})`} htmlFor="edit-plan-goal">
                    <Textarea id="edit-plan-goal" name="goal" rows={2} maxLength={500} defaultValue={data.plan.goal ?? ""} />
                  </Field>
                  <SubmitButton variant="secondary">{t.common.save}</SubmitButton>
                </ActionForm>
              </details>
            </Card>
          </Section>

          <Section title={t.training.workouts}>
            {!data.workouts.length ? <p className="mb-3 text-sm text-muted-foreground">{t.training.noWorkouts}</p> : null}
            <div className="grid gap-4">
              {data.workouts.map((w, wi) => (
                <Card key={w.id} className="grid gap-3 p-4">
                  <div className="flex items-center gap-2">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                      {workoutLetter(wi)}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-semibold">{w.name}</span>
                    {!library && next?.id === w.id && data.workouts.length > 1 ? <Badge>{t.training.nextUp}</Badge> : null}
                    <MoveButtons action={moveWorkout} id={w.id} first={wi === 0} last={wi === data.workouts.length - 1} labels={t.training} />
                  </div>

                  {w.exercises.length ? (
                    <ol className="grid gap-2">
                      {w.exercises.map((pe, ei) => {
                        const ex = exercises.get(pe.exercise_id);
                        const kind = ex?.kind ?? "weight_reps";
                        return (
                          <li key={pe.id} className="rounded-xl bg-muted/60 p-3 text-sm">
                            <div className="flex items-center gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="font-medium">{exerciseName(ex, locale)}</div>
                                <div className="text-xs tabular-nums text-muted-foreground">
                                  {targetText(pe, kind, t, locale)}
                                  {pe.note ? ` · ${pe.note}` : ""}
                                </div>
                              </div>
                              <MoveButtons action={movePlanExercise} id={pe.id} first={ei === 0} last={ei === w.exercises.length - 1} labels={t.training} />
                            </div>
                            <details className="mt-1">
                              <summary className="cursor-pointer text-xs font-medium text-primary">{t.common.edit}</summary>
                              <ActionForm action={updatePlanExercise} className="mt-2 gap-3">
                                <input type="hidden" name="id" value={pe.id} />
                                <TargetFields kind={kind} idPrefix={`pe-${pe.id}`} values={pe} />
                                <SubmitButton size="sm" variant="secondary">{t.common.save}</SubmitButton>
                              </ActionForm>
                              <ActionForm action={deletePlanExercise} className="mt-2 block">
                                <input type="hidden" name="id" value={pe.id} />
                                <SubmitButton size="sm" variant="ghost" className="text-destructive">
                                  <Trash2 /> {t.training.remove}
                                </SubmitButton>
                              </ActionForm>
                            </details>
                          </li>
                        );
                      })}
                    </ol>
                  ) : (
                    <p className="text-sm text-muted-foreground">{t.training.noExercises}</p>
                  )}

                  <details className="rounded-xl border border-dashed border-border p-3" open={!w.exercises.length}>
                    <summary className="cursor-pointer text-sm font-medium text-primary">
                      <Plus className="mr-1 inline size-4" />
                      {t.training.addExercise}
                    </summary>
                    <ActionForm action={addPlanExercise} resetOnSuccess className="mt-3 gap-3">
                      <input type="hidden" name="workout_id" value={w.id} />
                      <ExercisePicker groups={groups} targets idPrefix={`add-${w.id}`} />
                      <SubmitButton variant="secondary">{t.training.addExercise}</SubmitButton>
                    </ActionForm>
                  </details>

                  <details>
                    <summary className="cursor-pointer text-xs text-muted-foreground">{t.training.rename} · {t.training.deleteWorkout}</summary>
                    <ActionForm action={renameWorkout} className="mt-2 gap-2">
                      <input type="hidden" name="id" value={w.id} />
                      <Input name="name" maxLength={100} defaultValue={w.name} aria-label={t.training.workoutName} required />
                      <SubmitButton size="sm" variant="secondary">{t.training.rename}</SubmitButton>
                    </ActionForm>
                    <ActionForm action={deleteWorkout} className="mt-3 gap-1">
                      <input type="hidden" name="id" value={w.id} />
                      <p className="text-xs text-muted-foreground">{t.training.deleteWorkoutHint}</p>
                      <SubmitButton size="sm" variant="outline" className="text-destructive">
                        <Trash2 /> {t.training.deleteWorkout}
                      </SubmitButton>
                    </ActionForm>
                  </details>
                </Card>
              ))}
            </div>

            <Card className="mt-4 p-4">
              <ActionForm action={addWorkout} resetOnSuccess className="gap-2">
                <input type="hidden" name="plan_id" value={data.plan.id} />
                <Field label={t.training.addWorkout} htmlFor="new-workout">
                  <Input id="new-workout" name="name" maxLength={100} placeholder={t.training.workoutNamePlaceholder} required />
                </Field>
                <SubmitButton variant="secondary">
                  <Plus /> {t.training.addWorkout}
                </SubmitButton>
              </ActionForm>
            </Card>
            {data.workouts.length > 1 ? <p className="mt-2 text-xs text-muted-foreground">{t.training.rotationHint}</p> : null}
          </Section>

          <Section title={t.training.newExercise}>
            <Card className="p-4">
              <details>
                <summary className="cursor-pointer text-sm text-muted-foreground">{t.training.newExerciseHint}</summary>
                <ActionForm action={createExercise} resetOnSuccess className="mt-3 gap-3">
                  <Field label={t.training.exerciseName} htmlFor="ex-name">
                    <Input id="ex-name" name="name" maxLength={100} required />
                  </Field>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label={t.training.muscleGroup} htmlFor="ex-group">
                      <NativeSelect id="ex-group" name="muscle_group" defaultValue="full_body">
                        {MUSCLE_GROUPS.map((g) => (
                          <option key={g} value={g}>{t.training.muscles[g]}</option>
                        ))}
                      </NativeSelect>
                    </Field>
                    <Field label={t.training.kind} htmlFor="ex-kind">
                      <NativeSelect id="ex-kind" name="kind" defaultValue="weight_reps">
                        {EXERCISE_KINDS.map((k) => (
                          <option key={k} value={k}>{t.training.kinds[k]}</option>
                        ))}
                      </NativeSelect>
                    </Field>
                  </div>
                  <SubmitButton variant="secondary">{t.common.add}</SubmitButton>
                </ActionForm>
              </details>
            </Card>
          </Section>

          {library ? null : (
          <Section>
            <Card className="p-4">
              <details>
                <summary className="cursor-pointer text-sm font-medium text-muted-foreground">{t.training.finishPlan}</summary>
                <ActionForm action={finishPlan} className="mt-3 gap-2">
                  <input type="hidden" name="id" value={data.plan.id} />
                  <p className="text-xs text-muted-foreground">{t.training.finishHint}</p>
                  <SubmitButton variant="outline">{t.training.finishPlan}</SubmitButton>
                </ActionForm>
              </details>
            </Card>
          </Section>
          )}
    </>
  );
}

function MoveButtons({
  action,
  id,
  first,
  last,
  labels,
}: {
  action: typeof moveWorkout;
  id: string;
  first: boolean;
  last: boolean;
  labels: { moveUp: string; moveDown: string };
}) {
  if (first && last) return null;
  return (
    <div className="flex shrink-0">
      <ActionForm action={action} className="block">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="dir" value="up" />
        <SubmitButton size="icon" variant="ghost" aria-label={labels.moveUp} className={first ? "invisible size-8" : "size-8"}>
          <ArrowUp />
        </SubmitButton>
      </ActionForm>
      <ActionForm action={action} className="block">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="dir" value="down" />
        <SubmitButton size="icon" variant="ghost" aria-label={labels.moveDown} className={last ? "invisible size-8" : "size-8"}>
          <ArrowDown />
        </SubmitButton>
      </ActionForm>
    </div>
  );
}
