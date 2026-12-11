import Link from "next/link";
import { CalendarCheck, CalendarOff, CalendarSync, ChevronRight, Clock, Dumbbell, Ticket, Wallet } from "lucide-react";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { today, toInstant } from "@/lib/time";
import { fmtMoney } from "@/lib/money";
import { PageHeader, Section } from "@/components/page-header";
import { SignOutButton } from "@/components/sign-out";
import { LanguageSwitcher } from "@/components/language-switcher";
import { SettingsGroup, SettingsRow } from "./settings-ui";

/** Settings menu: grouped rows, each opening its own page. */
export default async function SettingsPage() {
  const { supabase, trainer } = await requireTrainer();
  const { t, locale } = await getI18n();
  const s = t.settings;
  const tz = trainer.timezone;

  const [{ data: rules }, { count: timeOffCount }, { data: feed }, { count: planCount }] = await Promise.all([
    supabase.from("availability_rules").select("weekday").eq("trainer_id", trainer.id),
    supabase.from("blocked_periods").select("id", { count: "exact", head: true }).eq("trainer_id", trainer.id)
      .gte("ends_at", toInstant(today(tz), "00:00", tz).toISOString()),
    supabase.from("calendar_feeds").select("token").is("client_id", null).maybeSingle(),
    supabase.from("training_plans").select("id", { count: "exact", head: true }).is("client_id", null),
  ]);

  const workDays = [...new Set((rules ?? []).map((r) => r.weekday))].sort((a, b) => a - b);
  const hoursValue = workDays.length ? workDays.map((d) => s.weekdaysShort[d - 1]).join(", ") : s.notSet;
  const bookingValue = `${trainer.booking_mode === "automatic" ? s.modeShortAutomatic : s.modeShortManual} · ${trainer.default_session_minutes} ${t.common.minutes}`;
  const initial = trainer.display_name.trim().charAt(0).toUpperCase();

  return (
    <>
      <PageHeader title={s.title} />

      <Link href="/t/settings/profile" className="mb-6 flex items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs hover:bg-muted/50 active:bg-muted">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary/15 text-lg font-semibold text-primary">{initial}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{trainer.display_name}</span>
          <span className="block truncate text-sm text-muted-foreground">{trainer.business_name || trainer.phone || s.profile}</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </Link>

      <SettingsGroup title={s.groupSchedule}>
        <SettingsRow href="/t/settings/hours" icon={Clock} label={s.hours} value={hoursValue} />
        <SettingsRow href="/t/settings/time-off" icon={CalendarOff} label={s.timeOff} value={timeOffCount ? s.timeOffUpcoming(timeOffCount) : s.timeOffNone} />
        <SettingsRow href="/t/settings/booking" icon={CalendarCheck} label={s.bookingAndCancel} value={bookingValue} />
      </SettingsGroup>

      <SettingsGroup title={s.groupTraining}>
        <SettingsRow href="/t/settings/plans" icon={Dumbbell} label={s.trainingPlansRow} value={planCount ? s.plansCount(planCount) : s.notSet} />
      </SettingsGroup>

      <SettingsGroup title={s.groupMoney}>
        <SettingsRow href="/t/memberships" icon={Ticket} label={s.membershipsLink} />
        <SettingsRow href="/t/settings/payments" icon={Wallet} label={s.sessionPriceRow}
          value={trainer.session_price != null ? fmtMoney(trainer.session_price, trainer.currency, locale) : s.notSet} />
      </SettingsGroup>

      <SettingsGroup title={s.groupApp}>
        <SettingsRow href="/t/settings/calendar" icon={CalendarSync} label={t.calendarSync.title} value={feed ? s.calendarOn : s.calendarOff} />
      </SettingsGroup>

      <Section title={t.language.title}>
        <LanguageSwitcher />
        <p className="mt-2 px-1 text-xs text-muted-foreground">{t.language.hint}</p>
      </Section>

      <Section title={s.installTitle}>
        <p className="mb-4 px-1 text-sm text-muted-foreground">{s.installSteps}</p>
        <SignOutButton />
      </Section>
    </>
  );
}
