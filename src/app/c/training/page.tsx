import { requireClient } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { PageHeader } from "@/components/page-header";
import { TrainingOverview } from "@/components/training/training-overview";

// The client's own training plan, history and progress. Read only: only the
// trainer changes them.
export default async function MyTrainingPage({ searchParams }: PageProps<"/c/training">) {
  const sp = await searchParams;
  const { supabase, client, trainer } = await requireClient();
  const { t } = await getI18n();
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  return (
    <>
      <PageHeader title={t.training.title} subtitle={t.client.yourTrainer(trainer.display_name)} />
      <TrainingOverview
        supabase={supabase}
        clientId={client.id}
        tz={trainer.timezone}
        basePath="/c/training"
        tab={one(sp.tab)}
        ex={one(sp.ex)}
        m={one(sp.m)}
        trainer={false}
      />
    </>
  );
}
