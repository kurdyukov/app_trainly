import { Trash2 } from "lucide-react";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmtDateTime, today, toInstant } from "@/lib/time";
import { PageHeader } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { addTimeOff, cancelSessionsInTimeOff, deleteTimeOff } from "../../actions";

export default async function TimeOffPage() {
  const { supabase, trainer } = await requireTrainer();
  const { t, locale } = await getI18n();
  const s = t.settings;
  const tz = trainer.timezone;

  const [{ data: blocked }, { data: upcoming }] = await Promise.all([
    supabase.from("blocked_periods").select("*").eq("trainer_id", trainer.id)
      .gte("ends_at", toInstant(today(tz), "00:00", tz).toISOString()).order("starts_at"),
    supabase.from("training_sessions").select("starts_at, ends_at").eq("trainer_id", trainer.id)
      .eq("status", "confirmed").gt("starts_at", new Date().toISOString()).order("starts_at").limit(1000),
  ]);
  // Sessions still booked inside each time off.
  const clashes = (b: { starts_at: string; ends_at: string }) =>
    (upcoming ?? []).filter((x) => x.starts_at < b.ends_at && x.ends_at > b.starts_at).length;

  return (
    <>
      <PageHeader title={s.timeOff} backHref="/t/settings" subtitle={s.timeOffHint} />
      {blocked?.length ? (
        <Card className="divide-y divide-border">
          {blocked.map((b) => (
            <div key={b.id} className="flex items-center gap-3 p-3 text-sm">
              <div className="flex-1">
                <div className="font-medium">{fmtDateTime(b.starts_at, tz, locale)} – {fmtDateTime(b.ends_at, tz, locale)}</div>
                {b.reason ? <div className="text-xs text-muted-foreground">{b.reason}</div> : null}
                {clashes(b) ? (
                  <ActionForm action={cancelSessionsInTimeOff} className="mt-2 gap-1">
                    <input type="hidden" name="id" value={b.id} />
                    <p className="text-xs text-amber-700 dark:text-amber-400">{s.timeOffSessions(clashes(b))}</p>
                    <SubmitButton size="sm" variant="outline" className="justify-self-start">{s.timeOffCancel}</SubmitButton>
                  </ActionForm>
                ) : null}
              </div>
              <ActionForm action={deleteTimeOff} className="block">
                <input type="hidden" name="id" value={b.id} />
                <button type="submit" className="rounded-full p-2 text-muted-foreground hover:bg-muted" aria-label={t.common.delete}>
                  <Trash2 className="size-4" />
                </button>
              </ActionForm>
            </div>
          ))}
        </Card>
      ) : (
        <p className="rounded-2xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">{s.noTimeOff}</p>
      )}

      <h2 className="mt-6 mb-2 px-1 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{s.addTimeOff}</h2>
      <Card className="p-4">
        <ActionForm action={addTimeOff} resetOnSuccess className="gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label={s.startDate} htmlFor="start_date"><Input id="start_date" name="start_date" type="date" defaultValue={today(tz)} required /></Field>
            <Field label={`${s.startTime} (${t.common.optional})`} htmlFor="start_time"><Input id="start_time" name="start_time" type="time" step={900} /></Field>
            <Field label={s.endDate} htmlFor="end_date"><Input id="end_date" name="end_date" type="date" defaultValue={today(tz)} required /></Field>
            <Field label={`${s.endTime} (${t.common.optional})`} htmlFor="end_time"><Input id="end_time" name="end_time" type="time" step={900} /></Field>
          </div>
          <Input name="reason" placeholder={s.reason} />
          <SubmitButton variant="secondary">{s.addTimeOff}</SubmitButton>
        </ActionForm>
      </Card>
    </>
  );
}
