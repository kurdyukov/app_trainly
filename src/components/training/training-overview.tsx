import type { SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { getI18n } from "@/lib/i18n/server";
import type { Database } from "@/lib/supabase/database.types";
import { nextWorkout, type Metric } from "@/lib/training";
import { loadExercises, loadLogs, loadPlans, loadProgress } from "@/lib/training-data";
import { Empty } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { PlanView } from "@/components/training/plan-view";
import { ProgressView } from "@/components/training/progress-view";
import { Tabs } from "@/components/training/tabs";
import { TrainingTimeline } from "@/components/training/timeline";

export type TrainingTab = "plan" | "history" | "progress";

/**
 * Plan, history and progress of one client, in three tabs. The trainer and
 * the client see the same; only the trainer gets edit links.
 */
export async function TrainingOverview({
  supabase,
  clientId,
  tz,
  basePath,
  tab,
  ex,
  m,
  trainer,
}: {
  supabase: SupabaseClient<Database>;
  clientId: string;
  tz: string;
  basePath: string;
  tab?: string;
  ex?: string;
  m?: string;
  trainer: boolean;
}) {
  const { t } = await getI18n();
  const current: TrainingTab = tab === "plan" || tab === "progress" ? tab : tab === "history" ? "history" : trainer ? "history" : "plan";
  const url = (p: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]).toString();
    return q ? `${basePath}?${q}` : basePath;
  };

  const [exercises, plans, logs, progress] = await Promise.all([
    loadExercises(supabase),
    current === "plan" ? loadPlans(supabase, clientId) : null,
    current !== "progress" ? loadLogs(supabase, clientId) : [],
    loadProgress(supabase, clientId),
  ]);

  return (
    <>
      <Tabs
        active={current}
        items={[
          { key: "plan", label: t.training.planTab, href: url({ tab: "plan" }) },
          { key: "history", label: t.training.timeline, href: url({ tab: "history" }) },
          { key: "progress", label: t.training.progress, href: url({ tab: "progress" }) },
        ]}
      />
      {current === "plan" ? (
        plans?.active ? (
          <PlanView
            data={plans.active}
            exercises={exercises}
            nextId={plans.active.workouts.length > 1 ? nextWorkout(plans.active.workouts, logs.map((l) => ({ plan_workout_id: l.plan_workout_id, starts_at: l.starts_at })))?.id : null}
            action={
              trainer ? (
                <Link href={`/t/clients/${clientId}/plan`} className={buttonVariants({ size: "sm", variant: "secondary" })}>
                  {t.training.editPlan}
                </Link>
              ) : null
            }
          />
        ) : trainer ? (
          <Link href={`/t/clients/${clientId}/plan`} className={buttonVariants({ className: "w-full" })}>
            {t.training.createPlan}
          </Link>
        ) : (
          <Empty>{t.training.noPlanClient}</Empty>
        )
      ) : current === "history" ? (
        <TrainingTimeline
          logs={logs}
          progress={progress}
          exercises={exercises}
          tz={tz}
          sessionHref={trainer ? (id) => `/t/sessions/${id}` : undefined}
          emptyText={trainer ? t.training.noHistory : t.training.noHistoryClient}
        />
      ) : (
        <ProgressView
          progress={progress}
          exercises={exercises}
          exerciseId={ex}
          metric={m}
          tz={tz}
          href={({ ex: e, m: mm }: { ex: string; m?: Metric }) => url({ tab: "progress", ex: e, m: mm })}
        />
      )}
    </>
  );
}
