import { notFound, redirect } from "next/navigation";
import { requireClient } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmtDateTime, isValidDate } from "@/lib/time";
import { PageHeader } from "@/components/page-header";
import { SlotPicker } from "@/components/slot-picker";
import { ConfirmSlot } from "@/components/confirm-slot";
import { requestMove } from "../../../actions";

export default async function MovePage({ params, searchParams }: PageProps<"/c/sessions/[id]/move">) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, trainer } = await requireClient();
  const { t, locale } = await getI18n();
  const { data: session } = await supabase.from("training_sessions").select("*").eq("id", id).maybeSingle();
  if (!session) notFound();
  if (session.status !== "confirmed" || new Date(session.starts_at) <= new Date()) redirect("/c");
  const date = isValidDate(sp.date as string) ? (sp.date as string) : undefined;
  const at = typeof sp.at === "string" ? sp.at : undefined;
  const base = `/c/sessions/${id}/move`;

  return (
    <div className={at ? "pb-64" : undefined}>
      <PageHeader title={t.client.moveTitle} backHref="/c" subtitle={t.client.moveCurrent(fmtDateTime(session.starts_at, trainer.timezone, locale))} />
      <SlotPicker supabase={supabase} trainer={trainer} baseHref={base} date={date} at={at} rescheduleSessionId={id} />
      {at ? (
        <ConfirmSlot
          at={at}
          tz={trainer.timezone}
          closeHref={`${base}${date ? `?date=${date}` : ""}`}
          hint={t.client.moveHint}
          submitLabel={t.client.sendMoveRequest}
          action={requestMove}
          hidden={{ session_id: id }}
        />
      ) : null}
    </div>
  );
}
