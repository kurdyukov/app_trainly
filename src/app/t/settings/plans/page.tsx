import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { PageHeader, Section, Empty } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { ToastOnLoad } from "@/components/toast-on-load";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { createPlan } from "../../training-actions";

// Settings > Training plans: the trainer's library of reusable plans.
export default async function TrainingLibraryPage({ searchParams }: PageProps<"/t/settings/plans">) {
  const sp = await searchParams;
  const { supabase } = await requireTrainer();
  const { t } = await getI18n();

  const { data: plans } = await supabase.from("training_plans").select("id, name, goal").is("client_id", null).order("name").limit(500);
  const ids = (plans ?? []).map((p) => p.id);
  const { data: workouts } = ids.length
    ? await supabase.from("plan_workouts").select("plan_id, name").in("plan_id", ids).order("position")
    : { data: [] as { plan_id: string; name: string }[] };

  return (
    <>
      <ToastOnLoad message={sp.ok as string | undefined} />
      <PageHeader title={t.training.libraryTitle} backHref="/t/settings" subtitle={t.training.libraryIntro} />

      <Section>
        {plans?.length ? (
          <div className="grid grid-cols-1 gap-2">
            {plans.map((p) => {
              const ws = (workouts ?? []).filter((w) => w.plan_id === p.id);
              return (
                <Link
                  key={p.id}
                  href={`/t/settings/plans/${p.id}`}
                  className="flex min-w-0 items-center gap-3 rounded-2xl border border-border bg-card p-4 text-sm hover:bg-muted/50"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{p.name}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {t.training.workoutsN(ws.length)}
                      {ws.length ? ` · ${ws.map((w) => w.name).join(" · ")}` : ""}
                    </div>
                    {p.goal ? <div className="truncate text-xs text-muted-foreground">{p.goal}</div> : null}
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              );
            })}
          </div>
        ) : (
          <Empty>{t.training.noLibrary}</Empty>
        )}
      </Section>

      <Section title={t.training.newLibraryPlan}>
        <Card className="p-4">
          <ActionForm action={createPlan}>
            <Field label={t.training.planName} htmlFor="lib-name">
              <Input id="lib-name" name="name" maxLength={100} placeholder={t.training.planNamePlaceholder} required />
            </Field>
            <Field label={`${t.training.goal} (${t.common.optional})`} htmlFor="lib-goal">
              <Input id="lib-goal" name="goal" maxLength={500} placeholder={t.training.goalPlaceholder} />
            </Field>
            <SubmitButton>
              <Plus /> {t.training.newLibraryPlan}
            </SubmitButton>
          </ActionForm>
        </Card>
      </Section>
    </>
  );
}
