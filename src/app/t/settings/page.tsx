import Link from "next/link";
import { ChevronRight, Trash2 } from "lucide-react";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { addDays, fmtDateTime, hhmm, today, toInstant } from "@/lib/time";
import { PageHeader, Section } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SignOutButton } from "@/components/sign-out";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { CalendarFeed } from "@/components/calendar-feed";
import { siteOrigin } from "@/lib/origin";
import {
  addHours, addTimeOff, cancelSessionsInTimeOff, resetTrainerCalendarFeed, deleteHours, deleteTimeOff, updateBookingRules, updateCancellationRules, updatePaymentSettings, updateProfile,
} from "../actions";

export default async function SettingsPage() {
  const { supabase, trainer } = await requireTrainer();
  const { t, locale } = await getI18n();
  const s = t.settings;
  const tz = trainer.timezone;

  const [{ data: rules }, { data: blocked }, { data: feed }, { data: upcoming }] = await Promise.all([
    supabase.from("availability_rules").select("*").eq("trainer_id", trainer.id).order("weekday").order("start_time"),
    supabase.from("blocked_periods").select("*").eq("trainer_id", trainer.id)
      .gte("ends_at", toInstant(today(tz), "00:00", tz).toISOString()).order("starts_at"),
    supabase.from("calendar_feeds").select("token").is("client_id", null).maybeSingle(),
    supabase.from("training_sessions").select("starts_at, ends_at").eq("trainer_id", trainer.id)
      .eq("status", "confirmed").gt("starts_at", new Date().toISOString()).order("starts_at").limit(1000),
  ]);
  const feedUrl = feed ? `${await siteOrigin()}/cal/${feed.token}.ics` : null;
  // Sessions still booked inside each time off.
  const clashes = (b: { starts_at: string; ends_at: string }) =>
    (upcoming ?? []).filter((x) => x.starts_at < b.ends_at && x.ends_at > b.starts_at).length;

  return (
    <>
      <PageHeader title={s.title} />

      <Section title={s.booking}>
        <Card className="p-4">
          <ActionForm action={updateBookingRules}>
            <Field label={s.bookingMode} htmlFor="booking_mode" hint={s.modeHint}>
              <NativeSelect id="booking_mode" name="booking_mode" defaultValue={trainer.booking_mode}>
                <option value="manual">{s.modeManual}</option>
                <option value="automatic">{s.modeAutomatic}</option>
              </NativeSelect>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <NumberField label={s.sessionMinutes} name="default_session_minutes" value={trainer.default_session_minutes} min={10} max={480} step={5} />
              <NumberField label={s.slotInterval} name="slot_interval_minutes" value={trainer.slot_interval_minutes} min={5} max={240} step={5} />
              <NumberField label={s.bufferMinutes} name="buffer_minutes" value={trainer.buffer_minutes} min={0} max={240} step={5} />
              <NumberField label={s.holdHours} name="request_hold_hours" value={trainer.request_hold_hours} min={1} max={168} />
              <NumberField label={s.noticeHours} name="notice_hours" value={trainer.min_booking_notice_minutes / 60} min={0} max={336} step={0.5} />
              <NumberField label={s.horizonDays} name="max_booking_horizon_days" value={trainer.max_booking_horizon_days} min={1} max={365} />
            </div>
            <SubmitButton>{t.common.save}</SubmitButton>
          </ActionForm>
        </Card>
      </Section>

      <Section title={s.memberships}>
        <Link href="/t/memberships" className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 text-sm font-medium hover:bg-muted/50">
          <span className="flex-1">{s.membershipsLink}</span>
          <ChevronRight className="size-4 text-muted-foreground" />
        </Link>
      </Section>

      <Section title={t.payments.settingsTitle}>
        <Card className="p-4">
          <ActionForm action={updatePaymentSettings}>
            <Field label={t.payments.sessionPrice(trainer.currency)} htmlFor="session_price" hint={t.payments.sessionPriceHint}>
              <Input id="session_price" name="session_price" inputMode="decimal" defaultValue={trainer.session_price ?? ""} />
            </Field>
            <SubmitButton>{t.common.save}</SubmitButton>
          </ActionForm>
        </Card>
      </Section>

      <Section title={t.calendarSync.title}>
        <Card className="grid gap-3 p-4">
          <p className="text-sm text-muted-foreground">{t.calendarSync.trainerHint}</p>
          <CalendarFeed url={feedUrl} reset={resetTrainerCalendarFeed} />
        </Card>
      </Section>

      <Section title={s.cancellation}>
        <Card className="p-4">
          <ActionForm action={updateCancellationRules}>
            <NumberField label={s.lateCancelHours} name="late_cancel_hours" value={trainer.late_cancel_hours} min={0} max={168} />
            <label className="flex items-center gap-3 text-sm">
              <input type="checkbox" name="late_cancel_deducts" defaultChecked={trainer.late_cancel_deducts} className="size-5 accent-primary" />
              {s.lateCancelDeducts}
            </label>
            <label className="flex items-center gap-3 text-sm">
              <input type="checkbox" name="no_show_deducts" defaultChecked={trainer.no_show_deducts} className="size-5 accent-primary" />
              {s.noShowDeducts}
            </label>
            <p className="text-xs text-muted-foreground">{s.cancellationHint}</p>
            <SubmitButton>{t.common.save}</SubmitButton>
          </ActionForm>
        </Card>
      </Section>

      <Section title={s.hours}>
        <div id="hours" className="scroll-mt-24" />
        <p className="mb-3 text-sm text-muted-foreground">{s.hoursHint}</p>
        <Card className="divide-y divide-border">
          {s.weekdays.map((name, i) => {
            const weekday = i + 1;
            const dayRules = (rules ?? []).filter((r) => r.weekday === weekday);
            return (
              <div key={weekday} className="flex items-start gap-3 p-3">
                <div className="w-24 pt-1.5 text-sm font-medium">{name}</div>
                <div className="flex flex-1 flex-wrap gap-2">
                  {dayRules.length ? dayRules.map((r) => (
                    <ActionForm key={r.id} action={deleteHours} className="block">
                      <input type="hidden" name="id" value={r.id} />
                      <button type="submit" className="flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary tabular-nums" aria-label={t.common.delete}>
                        {hhmm(r.start_time)}–{hhmm(r.end_time)} <Trash2 className="size-3.5 opacity-60" />
                      </button>
                    </ActionForm>
                  )) : <span className="pt-1.5 text-sm text-muted-foreground">{s.noHours}</span>}
                </div>
              </div>
            );
          })}
        </Card>
        <Card className="mt-3 p-4">
          <ActionForm action={addHours} className="gap-3">
            <div className="grid grid-cols-3 gap-2">
              <Field label="" htmlFor="weekday" className="col-span-3 [&>label]:hidden">
                <NativeSelect id="weekday" name="weekday" defaultValue="1">
                  {s.weekdays.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
                </NativeSelect>
              </Field>
              <Input name="start_time" type="time" step={900} defaultValue="09:00" aria-label={s.from} required />
              <Input name="end_time" type="time" step={900} defaultValue="17:00" aria-label={s.to} required />
              <SubmitButton variant="secondary">{s.addHours}</SubmitButton>
            </div>
          </ActionForm>
        </Card>
      </Section>

      <div id="time-off" className="scroll-mt-24" />
      <Section title={s.timeOff}>
        <p className="mb-3 text-sm text-muted-foreground">{s.timeOffHint}</p>
        {blocked?.length ? (
          <Card className="mb-3 divide-y divide-border">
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
        ) : null}
        <Card className="p-4">
          <ActionForm action={addTimeOff} resetOnSuccess className="gap-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label={s.startDate} htmlFor="start_date"><Input id="start_date" name="start_date" type="date" defaultValue={today(tz)} required /></Field>
              <Field label={`${s.startTime} (${t.common.optional})`} htmlFor="start_time"><Input id="start_time" name="start_time" type="time" step={900} /></Field>
              <Field label={s.endDate} htmlFor="end_date"><Input id="end_date" name="end_date" type="date" defaultValue={addDays(today(tz), 0)} required /></Field>
              <Field label={`${s.endTime} (${t.common.optional})`} htmlFor="end_time"><Input id="end_time" name="end_time" type="time" step={900} /></Field>
            </div>
            <Input name="reason" placeholder={s.reason} />
            <SubmitButton variant="secondary">{s.addTimeOff}</SubmitButton>
          </ActionForm>
        </Card>
      </Section>

      <Section title={s.profile}>
        <Card className="p-4">
          <ActionForm action={updateProfile}>
            <Field label={s.displayName} htmlFor="display_name"><Input id="display_name" name="display_name" defaultValue={trainer.display_name} required /></Field>
            <Field label={`${s.businessName} (${t.common.optional})`} htmlFor="business_name"><Input id="business_name" name="business_name" defaultValue={trainer.business_name ?? ""} /></Field>
            <Field label={`${s.phone} (${t.common.optional})`} htmlFor="tphone"><Input id="tphone" name="phone" type="tel" defaultValue={trainer.phone ?? ""} /></Field>
            <SubmitButton>{t.common.save}</SubmitButton>
          </ActionForm>
        </Card>
      </Section>

      <Section title={t.language.title}>
        <LanguageSwitcher />
        <p className="mt-2 text-xs text-muted-foreground">{t.language.hint}</p>
      </Section>

      <Section title={s.installTitle}>
        <p className="mb-4 text-sm text-muted-foreground">{s.installSteps}</p>
        <SignOutButton />
      </Section>
    </>
  );
}

function NumberField({ label, name, value, min, max, step = 1 }: { label: string; name: string; value: number; min: number; max: number; step?: number }) {
  return (
    <Field label={label} htmlFor={name} className="content-end">
      <Input id={name} name={name} type="number" inputMode="decimal" min={min} max={max} step={step} defaultValue={value} required />
    </Field>
  );
}
