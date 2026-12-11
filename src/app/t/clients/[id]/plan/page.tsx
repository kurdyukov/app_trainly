import { notFound } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/time";
import { EXERCISE_KINDS, MUSCLE_GROUPS, exerciseName, pickerGroups, targetText, workoutLetter } from "@/lib/training";
import { loadExercises, loadPlans, loadRotation } from "@/lib/training-data";
import { nextWorkout } from "@/lib/training";
import { PageHeader, Section } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { ToastOnLoad } from "@/components/toast-on-load";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { ExercisePicker, TargetFields } from "@/components/training/exercise-picker";
import {
  addPlanExercise,
  addWorkout,
  copyPlan,
  createExercise,
  createPlan,
  deletePlanExercise,
  deleteWorkout,
  finishPlan,
  movePlanExercise,
  moveWorkout,
  renameWorkout,
  updatePlan,
  updatePlanExercise,
} from "../../../training-actions";

// The trainer builds the client's training plan: workouts (A, B, C ...) and
// their exercises with targets. The client sees it read only.
export default async function PlanEditorPage({ params, searchParams }: PageProps<"/t/clients/[id]/plan">) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase } = await requireTrainer();
  const { t, locale } = await getI18n();

  const [{ data: client }, { active, past }, exercises, rotation] = await Promise.all([
    supabase.from("clients").select("id, full_name").eq("id", id).maybeSingle(),
    loadPlans(supabase, id),
    loadExercises(supabase),
    loadRotation(supabase, id),
  ]);
  if (!client) notFound();
  const groups = pickerGroups(exercises.values(), t, locale);
  const next = active ? nextWorkout(active.workouts, rotation) : null;

  // Other clients' active plans, to start from a copy.
  const { data: others } = active
    ? { data: null }
    : await supabase.from("training_plans").select("id, name, client:clients(full_name)").eq("is_active", true)
        .neq("client_id", id).order("name").limit(200);

  return (
    <>
      <ToastOnLoad message={sp.ok as string | undefined} />
      <PageHeader title={t.training.plan} subtitle={client.full_name} backHref={`/t/clients/${id}`} />

      {!active ? (
        <Section>
          <Card className="grid gap-4 p-4">
            <p className="text-sm text-muted-foreground">{t.training.noPlan}</p>
            <ActionForm action={createPlan}>
              <input type="hidden" name="client_id" value={id} />
              <Field label={t.training.planName} htmlFor="plan-name">
                <Input id="plan-name" name="name" maxLength={100} placeholder={t.training.planNamePlaceholder} required />
              </Field>
              <Field label={`${t.training.goal} (${t.common.optional})`} htmlFor="plan-goal">
                <Input id="plan-goal" name="goal" maxLength={500} placeholder={t.training.goalPlaceholder} />
              </Field>
              <SubmitButton>{t.training.createPlan}</SubmitButton>
            </ActionForm>
            {others?.length ? (
              <ActionForm action={copyPlan} className="gap-2 border-t border-border pt-4">
                <input type="hidden" name="client_id" value={id} />
                <Field label={t.training.copyFrom} htmlFor="copy-plan">
                  <NativeSelect id="copy-plan" name="plan_id" required defaultValue="">
                    <option value="" disabled>{t.training.copyPick}</option>
                    {others.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.client?.full_name} · {p.name}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                <SubmitButton variant="secondary">{t.training.copy}</SubmitButton>
              </ActionForm>
            ) : null}
          </Card>
        </Section>
      ) : (
        <>
          <Section>
            <Card className="p-4">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-base font-semibold">{active.plan.name}</div>
                  <div className="text-xs text-muted-foreground">
                    {t.training.started(fmtDate(active.plan.started_on, locale, { day: "numeric", month: "short", year: "numeric" }))}
                    {active.plan.goal ? ` · ${active.plan.goal}` : ""}
                  </div>
                </div>
                <Badge variant="success">{t.training.active}</Badge>
              </div>
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-medium text-primary">{t.training.planDetails}</summary>
                <ActionForm action={updatePlan} className="mt-3">
                  <input type="hidden" name="id" value={active.plan.id} />
                  <Field label={t.training.planName} htmlFor="edit-plan-name">
                    <Input id="edit-plan-name" name="name" maxLength={100} defaultValue={active.plan.name} required />
                  </Field>
                  <Field label={`${t.training.goal} (${t.common.optional})`} htmlFor="edit-plan-goal">
                    <Textarea id="edit-plan-goal" name="goal" rows={2} maxLength={500} defaultValue={active.plan.goal ?? ""} />
                  </Field>
                  <SubmitButton variant="secondary">{t.common.save}</SubmitButton>
                </ActionForm>
              </details>
            </Card>
          </Section>

          <Section title={t.training.workouts}>
            {!active.workouts.length ? <p className="mb-3 text-sm text-muted-foreground">{t.training.noWorkouts}</p> : null}
            <div className="grid gap-4">
              {active.workouts.map((w, wi) => (
                <Card key={w.id} className="grid gap-3 p-4">
                  <div className="flex items-center gap-2">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                      {workoutLetter(wi)}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-semibold">{w.name}</span>
                    {next?.id === w.id && active.workouts.length > 1 ? <Badge>{t.training.nextUp}</Badge> : null}
                    <MoveButtons action={moveWorkout} id={w.id} first={wi === 0} last={wi === active.workouts.length - 1} labels={t.training} />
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
                <input type="hidden" name="plan_id" value={active.plan.id} />
                <Field label={t.training.addWorkout} htmlFor="new-workout">
                  <Input id="new-workout" name="name" maxLength={100} placeholder={t.training.workoutNamePlaceholder} required />
                </Field>
                <SubmitButton variant="secondary">
                  <Plus /> {t.training.addWorkout}
                </SubmitButton>
              </ActionForm>
            </Card>
            {active.workouts.length > 1 ? <p className="mt-2 text-xs text-muted-foreground">{t.training.rotationHint}</p> : null}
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

          <Section>
            <Card className="p-4">
              <details>
                <summary className="cursor-pointer text-sm font-medium text-muted-foreground">{t.training.finishPlan}</summary>
                <ActionForm action={finishPlan} className="mt-3 gap-2">
                  <input type="hidden" name="id" value={active.plan.id} />
                  <p className="text-xs text-muted-foreground">{t.training.finishHint}</p>
                  <SubmitButton variant="outline">{t.training.finishPlan}</SubmitButton>
                </ActionForm>
              </details>
            </Card>
          </Section>
        </>
      )}

      {past.length ? (
        <Section title={t.training.pastPlans}>
          <Card className="divide-y divide-border px-4 py-1">
            {past.map((p) => (
              <div key={p.id} className="flex items-center gap-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{p.name}</div>
                  {p.goal ? <div className="truncate text-xs text-muted-foreground">{p.goal}</div> : null}
                </div>
                <span className="text-xs text-muted-foreground">
                  {t.training.startedEnded(
                    fmtDate(p.started_on, locale, { day: "numeric", month: "short", year: "numeric" }),
                    p.ended_on ? fmtDate(p.ended_on, locale, { day: "numeric", month: "short", year: "numeric" }) : "",
                  )}
                </span>
              </div>
            ))}
          </Card>
        </Section>
      ) : null}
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
