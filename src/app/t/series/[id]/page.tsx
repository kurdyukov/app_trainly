import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmtDate, hhmm, today } from "@/lib/time";
import { membershipCoverage } from "@/lib/series";
import { PageHeader, Section, Empty } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SessionRow } from "@/components/session-row";
import { ToastOnLoad } from "@/components/toast-on-load";
import { CoverageHint, seriesIsOver, seriesRule, seriesSpan } from "@/components/series";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { editSeries, endSeries, resolveSeriesConflict } from "../../actions";

export default async function SeriesPage({ params, searchParams }: PageProps<"/t/series/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, trainer } = await requireTrainer();
  const { t, locale } = await getI18n();
  const tz = trainer.timezone;
  const now = today(tz);

  const { data: ser } = await supabase
    .from("session_series").select("*, client:clients!session_series_trainer_id_client_id_fkey(id, full_name)").eq("id", id).maybeSingle();
  if (!ser) notFound();

  const [{ data: sessions }, { data: conflicts }, { data: confirmed }, { data: memberships }] = await Promise.all([
    supabase.from("training_sessions").select("*").eq("series_id", id).eq("status", "confirmed")
      .gte("starts_at", new Date().toISOString()).order("starts_at").limit(12),
    supabase.from("session_series_exceptions").select("*").eq("series_id", id).eq("kind", "conflict")
      .gte("series_date", now).order("series_date"),
    supabase.from("training_sessions").select("starts_at").eq("client_id", ser.client_id).eq("status", "confirmed")
      .order("starts_at").limit(300),
    supabase.from("client_package_balances").select("*").eq("client_id", ser.client_id),
  ]);
  const over = seriesIsOver(ser, tz);
  const coverage = membershipCoverage(confirmed ?? [], memberships ?? [], tz);
  const day = { weekday: "short", day: "numeric", month: "short" } as const;

  return (
    <>
      <ToastOnLoad message={sp.ok as string | undefined} />
      <PageHeader title={ser.client?.full_name ?? t.series.one} backHref={`/t/clients/${ser.client_id}`} />

      <Card className="mb-6 grid gap-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-lg font-semibold">{seriesRule(ser, t)}</div>
            <div className="text-sm text-muted-foreground">
              {ser.duration_minutes} {t.common.minutes} · {seriesSpan(ser, t, locale, tz)}
            </div>
          </div>
          {over ? <Badge variant="secondary">{t.series.ended}</Badge> : null}
        </div>
        {ser.location ? <div className="text-sm">📍 {ser.location}</div> : null}
        {ser.notes ? <div className="whitespace-pre-line text-sm text-muted-foreground">{ser.notes}</div> : null}
        {!over ? <CoverageHint coverage={coverage} className="border-t border-border pt-2" /> : null}
      </Card>

      {conflicts?.length ? (
        <Section title={t.series.conflicts}>
          <p className="mb-2 text-sm text-muted-foreground">{t.series.conflictsHint}</p>
          <div className="grid gap-2">
            {conflicts.map((c) => (
              <Card key={c.series_date} className="grid gap-3 border-amber-300 p-3 text-sm dark:border-amber-800">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium">{fmtDate(c.series_date, locale, day)}, {hhmm(ser.start_time)}</span>
                  <span className="text-xs text-amber-700 dark:text-amber-400">{c.reason === "time_off" ? t.series.reasonTimeOff : t.series.reasonOverlap}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <ConflictButton seriesId={ser.id} date={c.series_date} how="retry" label={t.series.retry} />
                  <ConflictButton seriesId={ser.id} date={c.series_date} how="skip" label={t.series.skip} />
                </div>
                <details>
                  <summary className="cursor-pointer text-xs font-medium text-primary">{t.series.placeOther}</summary>
                  <ActionForm action={resolveSeriesConflict} className="mt-2 gap-2">
                    <input type="hidden" name="series_id" value={ser.id} />
                    <input type="hidden" name="date" value={c.series_date} />
                    <input type="hidden" name="how" value="place" />
                    <input type="hidden" name="minutes" value={ser.duration_minutes} />
                    <div className="grid grid-cols-2 gap-2">
                      <Input name="new_date" type="date" defaultValue={c.series_date} aria-label={t.session.date} required />
                      <Input name="time" type="time" step={300} defaultValue={hhmm(ser.start_time)} aria-label={t.session.time} required />
                    </div>
                    <SubmitButton size="sm" variant="secondary">{t.series.placeOther}</SubmitButton>
                  </ActionForm>
                </details>
              </Card>
            ))}
          </div>
        </Section>
      ) : null}

      <Section title={t.series.upcoming}>
        {sessions?.length ? (
          <div className="grid gap-2">
            {sessions.map((s) => (
              <SessionRow
                key={s.id}
                href={`/t/sessions/${s.id}`}
                startsAt={s.starts_at}
                endsAt={s.ends_at}
                tz={tz}
                showDay
                title={s.location ?? t.session.title}
                extra={s.series_detached ? t.series.changedByHand : undefined}
              />
            ))}
          </div>
        ) : (
          <Empty>{t.clients.noUpcoming}</Empty>
        )}
      </Section>

      {!over ? (
        <>
          <Section title={t.series.edit}>
            <Card className="p-4">
              <ActionForm action={editSeries}>
                <input type="hidden" name="id" value={ser.id} />
                <p className="text-xs text-muted-foreground">{t.series.editHint}</p>
                <Field label={t.series.fromDate} htmlFor="from">
                  <Input id="from" name="from" type="date" defaultValue={ser.starts_on > now ? ser.starts_on : now} required />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t.series.weekday} htmlFor="weekday">
                    <NativeSelect id="weekday" name="weekday" defaultValue={String(ser.weekday)}>
                      {t.settings.weekdays.map((d, i) => <option key={d} value={i + 1}>{d}</option>)}
                    </NativeSelect>
                  </Field>
                  <Field label={t.session.time} htmlFor="time">
                    <Input id="time" name="time" type="time" step={300} defaultValue={hhmm(ser.start_time)} required />
                  </Field>
                </div>
                <Field label={t.session.duration} htmlFor="minutes">
                  <Input id="minutes" name="minutes" type="number" inputMode="numeric" min={10} max={480} step={5} defaultValue={ser.duration_minutes} required />
                </Field>
                <Field label={`${t.session.location} (${t.common.optional})`} htmlFor="location">
                  <Input id="location" name="location" maxLength={200} defaultValue={ser.location ?? ""} />
                </Field>
                <Field label={`${t.session.notes} (${t.common.optional})`} htmlFor="notes">
                  <Textarea id="notes" name="notes" rows={2} maxLength={5000} defaultValue={ser.notes ?? ""} />
                </Field>
                <SubmitButton variant="secondary">{t.series.save}</SubmitButton>
              </ActionForm>
            </Card>
          </Section>

          <Section title={t.series.stop}>
            <Card className="p-4">
              <ActionForm action={endSeries}>
                <input type="hidden" name="id" value={ser.id} />
                <p className="text-xs text-muted-foreground">{t.series.stopHint}</p>
                <Field label={t.series.stopFrom} htmlFor="stop-from">
                  <Input id="stop-from" name="from" type="date" defaultValue={now} required />
                </Field>
                <Input name="reason" placeholder={`${t.session.cancelReason} (${t.common.optional})`} aria-label={t.session.cancelReason} />
                <SubmitButton variant="destructive">{t.series.stop}</SubmitButton>
              </ActionForm>
            </Card>
          </Section>
        </>
      ) : null}

      {ser.previous_series_id ? (
        <Link href={`/t/series/${ser.previous_series_id}`} className="text-xs text-muted-foreground underline">{t.series.previous}</Link>
      ) : null}
    </>
  );
}

function ConflictButton({ seriesId, date, how, label }: { seriesId: string; date: string; how: string; label: string }) {
  return (
    <ActionForm action={resolveSeriesConflict}>
      <input type="hidden" name="series_id" value={seriesId} />
      <input type="hidden" name="date" value={date} />
      <input type="hidden" name="how" value={how} />
      <SubmitButton size="sm" variant="outline" className="w-full">{label}</SubmitButton>
    </ActionForm>
  );
}
