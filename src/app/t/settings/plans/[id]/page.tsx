import { notFound } from "next/navigation";
import { Trash2 } from "lucide-react";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { loadExercises, loadPlanDetails } from "@/lib/training-data";
import { PageHeader, Section } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { ToastOnLoad } from "@/components/toast-on-load";
import { Card } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { PlanEditor } from "@/components/training/plan-editor";
import { copyPlan, deleteLibraryPlan } from "../../../training-actions";

// One plan of the library: edit it, assign it to clients, or delete it.
export default async function LibraryPlanPage({ params, searchParams }: PageProps<"/t/settings/plans/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase } = await requireTrainer();
  const { t } = await getI18n();

  const [{ data: plan }, exercises, { data: clients }] = await Promise.all([
    supabase.from("training_plans").select("*").eq("id", id).is("client_id", null).maybeSingle(),
    loadExercises(supabase),
    supabase.from("clients").select("id, full_name").eq("status", "active").order("full_name").limit(1000),
  ]);
  if (!plan) notFound();
  const data = await loadPlanDetails(supabase, plan);
  const here = `/t/settings/plans/${id}`;

  return (
    <>
      <ToastOnLoad message={sp.ok as string | undefined} />
      <PageHeader title={plan.name} subtitle={t.training.libraryPlan} backHref="/t/settings/plans" />

      {clients?.length ? (
        <Section title={t.training.assignToClient}>
          <Card className="p-4">
            <ActionForm action={copyPlan} className="gap-2">
              <input type="hidden" name="plan_id" value={id} />
              <input type="hidden" name="back" value={here} />
              <Field label={t.training.pickClient} htmlFor="assign-client" hint={t.training.assignToClientHint}>
                <NativeSelect id="assign-client" name="client_id" required defaultValue="">
                  <option value="" disabled>{t.training.pickClient}</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>{c.full_name}</option>
                  ))}
                </NativeSelect>
              </Field>
              <SubmitButton variant="secondary">{t.training.assign}</SubmitButton>
            </ActionForm>
          </Card>
        </Section>
      ) : null}

      <PlanEditor data={data} exercises={exercises} library />

      <Section>
        <Card className="p-4">
          <details>
            <summary className="cursor-pointer text-sm font-medium text-muted-foreground">{t.training.deletePlan}</summary>
            <ActionForm action={deleteLibraryPlan} className="mt-3 gap-2">
              <input type="hidden" name="id" value={id} />
              <p className="text-xs text-muted-foreground">{t.training.deletePlanHint}</p>
              <SubmitButton variant="outline" className="text-destructive">
                <Trash2 /> {t.training.deletePlan}
              </SubmitButton>
            </ActionForm>
          </details>
        </Card>
      </Section>
    </>
  );
}
