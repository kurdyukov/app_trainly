import { requireClient } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { isValidDate } from "@/lib/time";
import { PageHeader } from "@/components/page-header";
import { SlotPicker } from "@/components/slot-picker";
import { ConfirmSlot } from "@/components/confirm-slot";
import { bookSlot } from "../actions";

export default async function BookPage({ searchParams }: PageProps<"/c/book">) {
  const { supabase, trainer } = await requireClient();
  const { t } = await getI18n();
  const sp = await searchParams;
  const date = isValidDate(sp.date as string) ? (sp.date as string) : undefined;
  const at = typeof sp.at === "string" ? sp.at : undefined;
  const manual = trainer.booking_mode === "manual";
  // Permanent sessions must exist before free times are shown.
  await supabase.rpc("top_up_series", { p_trainer_id: trainer.id });

  return (
    <div className={at ? "pb-64" : undefined}>
      <PageHeader title={t.client.bookTitle} subtitle={t.client.yourTrainer(trainer.display_name)} />
      <SlotPicker supabase={supabase} trainer={trainer} baseHref="/c/book" date={date} at={at} />
      {at ? (
        <ConfirmSlot
          at={at}
          tz={trainer.timezone}
          closeHref={`/c/book${date ? `?date=${date}` : ""}`}
          hint={manual ? t.client.manualHint(trainer.request_hold_hours) : t.client.autoHint}
          submitLabel={manual ? t.client.sendRequest : t.client.book}
          action={bookSlot}
        />
      ) : null}
    </div>
  );
}
