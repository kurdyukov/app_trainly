import { notFound } from "next/navigation";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { PageHeader } from "@/components/page-header";
import { TrainingOverview } from "@/components/training/training-overview";

// A client's training plan, workout history and progress (trainer view).
export default async function ClientTrainingPage({ params, searchParams }: PageProps<"/t/clients/[id]/training">) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const { data: client } = await supabase.from("clients").select("id, full_name").eq("id", id).maybeSingle();
  if (!client) notFound();
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  return (
    <>
      <PageHeader title={t.training.title} subtitle={client.full_name} backHref={`/t/clients/${id}`} />
      <TrainingOverview
        supabase={supabase}
        clientId={id}
        tz={trainer.timezone}
        basePath={`/t/clients/${id}/training`}
        tab={one(sp.tab)}
        ex={one(sp.ex)}
        m={one(sp.m)}
        trainer
      />
    </>
  );
}
