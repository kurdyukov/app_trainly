import { getI18n } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/time";
import { exerciseName, targetText, workoutLetter } from "@/lib/training";
import type { PlanData } from "@/lib/training-data";
import type { Exercise } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** A training plan, read only: name, goal, workouts and their exercises. */
export async function PlanView({
  data,
  exercises,
  nextId,
  compact = false,
  action,
}: {
  data: PlanData;
  exercises: Map<string, Exercise>;
  nextId?: string | null;
  /** Exercise names in one line per workout (client page summary). */
  compact?: boolean;
  action?: React.ReactNode;
}) {
  const { t, locale } = await getI18n();
  const { plan, workouts } = data;
  return (
    <Card className="grid min-w-0 grid-cols-1 gap-3 p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-base font-semibold">{plan.name}</div>
          <div className="text-xs text-muted-foreground">
            {t.training.started(fmtDate(plan.started_on, locale, { day: "numeric", month: "short", year: "numeric" }))}
            {plan.goal ? ` · ${plan.goal}` : ""}
          </div>
        </div>
        {action}
      </div>
      {workouts.length ? (
        <ol className="grid grid-cols-1 gap-3">
          {workouts.map((w, i) => {
            const next = w.id === nextId;
            return (
              <li key={w.id} className={cn("flex min-w-0 gap-3", !compact && "rounded-xl bg-muted/60 p-3")}>
                <span
                  className={cn(
                    "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                    next ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                  )}
                >
                  {workoutLetter(i)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{w.name}</span>
                    {next ? <Badge>{t.training.nextUp}</Badge> : null}
                  </div>
                  {compact ? (
                    <div className="truncate text-xs text-muted-foreground">
                      {w.exercises.map((e) => exerciseName(exercises.get(e.exercise_id), locale)).join(" · ") || t.training.noExercises}
                    </div>
                  ) : w.exercises.length ? (
                    <ul className="mt-1.5 grid gap-1.5 text-sm">
                      {w.exercises.map((e) => {
                        const ex = exercises.get(e.exercise_id);
                        return (
                          <li key={e.id}>
                            <div className="flex items-baseline gap-2">
                              <span className="min-w-0 flex-1">{exerciseName(ex, locale)}</span>
                              <span className="shrink-0 tabular-nums text-muted-foreground">{targetText(e, ex?.kind ?? "weight_reps", t, locale)}</span>
                            </div>
                            {e.note ? <div className="text-xs text-muted-foreground">{e.note}</div> : null}
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <div className="text-xs text-muted-foreground">{t.training.noExercises}</div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}
      {workouts.length > 1 ? <p className="text-xs text-muted-foreground">{t.training.rotationHint}</p> : null}
    </Card>
  );
}
