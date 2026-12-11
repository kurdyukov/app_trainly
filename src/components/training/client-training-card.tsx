import type { SupabaseClient } from "@supabase/supabase-js";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { getI18n } from "@/lib/i18n/server";
import type { Database } from "@/lib/supabase/database.types";
import { nextWorkout } from "@/lib/training";
import { loadExercises, loadPlans, loadRotation } from "@/lib/training-data";
import { Section } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { PlanView } from "@/components/training/plan-view";

/** "Training plan" on the trainer's client page: the plan in short, and links to edit it and to history and progress. */
export async function ClientTrainingCard({ supabase, clientId }: { supabase: SupabaseClient<Database>; clientId: string }) {
  const { t } = await getI18n();
  const [{ active }, exercises, rotation] = await Promise.all([
    loadPlans(supabase, clientId),
    loadExercises(supabase),
    loadRotation(supabase, clientId),
  ]);
  const next = active && active.workouts.length > 1 ? nextWorkout(active.workouts, rotation) : null;
  return (
    <Section
      title={t.training.plan}
      action={
        <Link href={`/t/clients/${clientId}/plan`} className={buttonVariants({ size: "sm", variant: "ghost" })}>
          {active ? t.common.edit : <><Plus /> {t.training.createPlan}</>}
        </Link>
      }
    >
      <div className="grid grid-cols-1 gap-2">
        {active ? <PlanView data={active} exercises={exercises} nextId={next?.id} compact /> : null}
        <Link
          href={`/t/clients/${clientId}/training`}
          className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3 text-sm font-medium hover:bg-muted/50"
        >
          <span className="flex-1">{t.training.openHistory}</span>
          <ChevronRight className="size-4 text-muted-foreground" />
        </Link>
      </div>
    </Section>
  );
}
