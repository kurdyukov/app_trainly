import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { isValidDate, today } from "@/lib/time";
import { PageHeader, Empty } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import Link from "next/link";
import { createSession } from "../../actions";

export default async function NewSessionPage({ searchParams }: PageProps<"/t/calendar/new">) {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const sp = await searchParams;
  const date = isValidDate(sp.date as string) ? (sp.date as string) : today(trainer.timezone);
  // A slot picked in the calendar grid brings its start time and length.
  const time = /^\d{2}:\d{2}$/.test(sp.time as string) ? (sp.time as string) : "09:00";
  const picked = Number(sp.minutes);
  const minutes = picked >= 10 && picked <= 480 ? picked : trainer.default_session_minutes;
  const { data: clients } = await supabase
    .from("clients").select("id, full_name")
    .eq("trainer_id", trainer.id).eq("status", "active").order("full_name");

  return (
    <>
      <PageHeader title={t.calendar.newSession} backHref={`/t/calendar?week=${date}`} />
      {!clients?.length ? (
        <Empty>
          <Link href="/t/clients/new" className="text-primary underline">{t.clients.add}</Link>
        </Empty>
      ) : (
        <ActionForm action={createSession}>
          <Field label={t.session.client} htmlFor="client_id">
            <NativeSelect id="client_id" name="client_id" defaultValue={(sp.client as string) ?? ""} required>
              <option value="" disabled>—</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
            </NativeSelect>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t.session.date} htmlFor="date">
              <Input id="date" name="date" type="date" defaultValue={date} required />
            </Field>
            <Field label={t.session.time} htmlFor="time">
              <Input id="time" name="time" type="time" step={300} defaultValue={time} required />
            </Field>
          </div>
          <Field label={t.session.duration} htmlFor="minutes">
            <Input id="minutes" name="minutes" type="number" inputMode="numeric" min={10} max={480} step={5} defaultValue={minutes} required />
          </Field>
          <Field label={`${t.session.location} (${t.common.optional})`} htmlFor="location">
            <Input id="location" name="location" />
          </Field>
          <Field label={`${t.session.notes} (${t.common.optional})`} htmlFor="notes">
            <Textarea id="notes" name="notes" rows={2} />
          </Field>
          <SubmitButton size="lg">{t.session.create}</SubmitButton>
        </ActionForm>
      )}
    </>
  );
}
