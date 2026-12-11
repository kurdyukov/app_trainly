import Link from "next/link";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { isoWeekday, isValidDate, today } from "@/lib/time";
import { PageHeader, Empty } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { createSeries } from "../../actions";

// New permanent session: a client, one or more weekdays and a time.
// Prefilled from a session ("Make it permanent") or the client page.
export default async function NewSeriesPage({ searchParams }: PageProps<"/t/series/new">) {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const sp = await searchParams;
  const q = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const date = isValidDate(q("date")) ? q("date") : today(trainer.timezone);
  const time = /^\d{2}:\d{2}$/.test(q("time")) ? q("time") : "18:00";
  const minutes = Number(q("minutes")) || trainer.default_session_minutes;
  const { data: clients } = await supabase
    .from("clients").select("id, full_name")
    .eq("trainer_id", trainer.id).eq("status", "active").order("full_name");
  const back = q("client") ? `/t/clients/${q("client")}` : "/t/calendar";

  return (
    <>
      <PageHeader title={t.series.newTitle} backHref={back} />
      {!clients?.length ? (
        <Empty>
          <Link href="/t/clients/new" className="text-primary underline">{t.clients.add}</Link>
        </Empty>
      ) : (
        <ActionForm action={createSeries}>
          <p className="text-sm text-muted-foreground">{t.series.intro}</p>
          <Field label={t.session.client} htmlFor="client_id">
            <NativeSelect id="client_id" name="client_id" defaultValue={q("client")} required>
              <option value="" disabled>—</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}
            </NativeSelect>
          </Field>
          <fieldset className="grid gap-1.5">
            <legend className="mb-1.5 text-sm font-medium">{t.series.weekdays}</legend>
            <div className="grid grid-cols-7 gap-1">
              {t.settings.weekdaysShort.map((d, i) => (
                <label key={d} className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-border p-2 text-xs has-[:checked]:border-primary has-[:checked]:bg-primary/10">
                  <input type="checkbox" name="weekday" value={i + 1} defaultChecked={i + 1 === isoWeekday(date)} className="size-4 accent-primary" />
                  {d}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t.session.time} htmlFor="time">
              <Input id="time" name="time" type="time" step={300} defaultValue={time} required />
            </Field>
            <Field label={t.session.duration} htmlFor="minutes">
              <Input id="minutes" name="minutes" type="number" inputMode="numeric" min={10} max={480} step={5} defaultValue={minutes} required />
            </Field>
          </div>
          <Field label={t.series.repeat} htmlFor="interval_weeks">
            <NativeSelect id="interval_weeks" name="interval_weeks" defaultValue="1">
              {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{t.series.everyWeeks(n)}</option>)}
            </NativeSelect>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t.series.startsOn} htmlFor="starts_on">
              <Input id="starts_on" name="starts_on" type="date" defaultValue={date} required />
            </Field>
            <Field label={`${t.series.endsOn} (${t.common.optional})`} htmlFor="ends_on">
              <Input id="ends_on" name="ends_on" type="date" />
            </Field>
          </div>
          <p className="-mt-2 text-xs text-muted-foreground">{t.series.endsOnHint}</p>
          <Field label={`${t.session.location} (${t.common.optional})`} htmlFor="location">
            <Input id="location" name="location" maxLength={200} defaultValue={q("location")} />
          </Field>
          <Field label={`${t.session.notes} (${t.common.optional})`} htmlFor="notes">
            <Textarea id="notes" name="notes" rows={2} maxLength={5000} />
          </Field>
          <SubmitButton size="lg">{t.series.create}</SubmitButton>
        </ActionForm>
      )}
    </>
  );
}
