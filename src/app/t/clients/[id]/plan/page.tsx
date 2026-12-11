import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/time";
import { nextWorkout } from "@/lib/training";
import { loadExercises, loadPlans, loadRotation } from "@/lib/training-data";
import { PageHeader, Section } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { ToastOnLoad } from "@/components/toast-on-load";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { PlanEditor } from "@/components/training/plan-editor";
import { copyPlan, createPlan } from "../../../training-actions";

// The client's training plan: assign one from the library (the client gets
// their own copy), build one here, then adjust it for this client. The
// client sees it read only.
export default async function PlanEditorPage({ params, searchParams }: PageProps<"/t/clients/[id]/plan">) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase } = await requireTrainer();
  const { t, locale } = await getI18n();

  const [{ data: client }, { active, past }, exercises, rotation, { data: library }] = await Promise.all([
    supabase.from("clients").select("id, full_name").eq("id", id).maybeSingle(),
    loadPlans(supabase, id),
    loadExercises(supabase),
    loadRotation(supabase, id),
    supabase.from("training_plans").select("id, name").is("client_id", null).order("name").limit(500),
  ]);
  if (!client) notFound();
  const next = active ? nextWorkout(active.workouts, rotation) : null;
  const here = `/t/clients/${id}/plan`;

  // Other clients' active plans, to start from a copy.
  const { data: others } = active
    ? { data: null }
    : await supabase.from("training_plans").select("id, name, client:clients(full_name)").eq("is_active", true)
        .not("client_id", "is", null).neq("client_id", id).order("name").limit(200);

  const assignForm = (label: string, hint?: string) => (
    <ActionForm action={copyPlan} className="gap-2">
      <input type="hidden" name="client_id" value={id} />
      <input type="hidden" name="back" value={here} />
      <Field label={label} htmlFor="assign-plan" hint={hint}>
        <NativeSelect id="assign-plan" name="plan_id" required defaultValue="">
          <option value="" disabled>{t.training.copyPick}</option>
          {(library ?? []).map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </NativeSelect>
      </Field>
      <SubmitButton variant={active ? "secondary" : "default"}>{t.training.assign}</SubmitButton>
    </ActionForm>
  );

  return (
    <>
      <ToastOnLoad message={sp.ok as string | undefined} />
      <PageHeader title={t.training.plan} subtitle={client.full_name} backHref={`/t/clients/${id}`} />

      {!active ? (
        <Section>
          <Card className="grid gap-4 p-4">
            <p className="text-sm text-muted-foreground">{t.training.noPlan}</p>
            {library?.length ? (
              <>
                {assignForm(t.training.fromLibrary, t.training.assignHint)}
                <div className="border-t border-border" />
              </>
            ) : null}
            <ActionForm action={createPlan}>
              <input type="hidden" name="client_id" value={id} />
              <Field label={t.training.planName} htmlFor="plan-name">
                <Input id="plan-name" name="name" maxLength={100} placeholder={t.training.planNamePlaceholder} required />
              </Field>
              <Field label={`${t.training.goal} (${t.common.optional})`} htmlFor="plan-goal">
                <Input id="plan-goal" name="goal" maxLength={500} placeholder={t.training.goalPlaceholder} />
              </Field>
              <SubmitButton variant={library?.length ? "secondary" : "default"}>{t.training.createPlan}</SubmitButton>
            </ActionForm>
            {others?.length ? (
              <ActionForm action={copyPlan} className="gap-2 border-t border-border pt-4">
                <input type="hidden" name="client_id" value={id} />
                <input type="hidden" name="back" value={here} />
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
            {!library?.length ? (
              <Link href="/t/settings/plans" className="text-sm text-primary">{t.training.libraryLink}</Link>
            ) : null}
          </Card>
        </Section>
      ) : (
        <>
          <PlanEditor data={active} exercises={exercises} next={next} />
          <Section title={t.training.library}>
            <Card className="grid gap-4 p-4">
              {library?.length ? assignForm(t.training.assignOther, t.training.assignOtherHint) : null}
              <ActionForm action={copyPlan} className="gap-2">
                <input type="hidden" name="plan_id" value={active.plan.id} />
                <input type="hidden" name="back" value={here} />
                <p className="text-xs text-muted-foreground">{t.training.saveToLibraryHint}</p>
                <SubmitButton variant="outline">{t.training.saveToLibrary}</SubmitButton>
              </ActionForm>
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
