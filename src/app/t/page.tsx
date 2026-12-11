import Link from "next/link";
import { CalendarDays, ChevronRight, Inbox, Users } from "lucide-react";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { addDays, fmtDate, toInstant, today } from "@/lib/time";
import { PageHeader, Section, Empty } from "@/components/page-header";
import { SessionRow } from "@/components/session-row";
import { Card } from "@/components/ui/card";

export default async function TrainerHome() {
  const { supabase, trainer } = await requireTrainer();
  const { t, locale } = await getI18n();
  const tz = trainer.timezone;
  const day = today(tz);
  const dayStart = toInstant(day, "00:00", tz).toISOString();
  const dayEnd = toInstant(addDays(day, 1), "00:00", tz).toISOString();
  const weekEnd = toInstant(addDays(day, 8), "00:00", tz).toISOString();

  await supabase.rpc("top_up_series", {});

  const [todayRes, nextRes, pendingRes, clientsRes, hoursRes] = await Promise.all([
    supabase.from("training_sessions").select("*, client:clients(full_name)")
      .eq("trainer_id", trainer.id).gte("starts_at", dayStart).lt("starts_at", dayEnd)
      .order("starts_at"),
    supabase.from("training_sessions").select("*, client:clients(full_name)")
      .eq("trainer_id", trainer.id).eq("status", "confirmed")
      .gte("starts_at", dayEnd).lt("starts_at", weekEnd).order("starts_at").limit(5),
    supabase.from("booking_requests").select("id", { count: "exact", head: true })
      .eq("trainer_id", trainer.id).eq("status", "pending"),
    supabase.from("clients").select("id, user_id")
      .eq("trainer_id", trainer.id).eq("status", "active"),
    supabase.from("availability_rules").select("id", { count: "exact", head: true })
      .eq("trainer_id", trainer.id),
  ]);

  const sessions = todayRes.data ?? [];
  const pending = pendingRes.count ?? 0;
  const clients = clientsRes.data ?? [];
  const steps = [
    { done: (hoursRes.count ?? 0) > 0, label: t.dashboard.stepHours, href: "/t/settings/hours" },
    { done: clients.length > 0, label: t.dashboard.stepClient, href: "/t/clients/new" },
    { done: clients.some((c) => c.user_id), label: t.dashboard.stepInvite, href: "/t/clients" },
  ];

  return (
    <>
      <PageHeader title={t.dashboard.greeting(trainer.display_name)} subtitle={fmtDate(day, locale, { weekday: "long", day: "numeric", month: "long" })} />

      {steps.some((s) => !s.done) ? (
        <Section title={t.dashboard.getStarted}>
          <Card className="divide-y divide-border">
            {steps.map((s, i) => (
              <Link key={s.href} href={s.href} className="flex items-center gap-3 p-3 text-sm">
                <span className={`grid size-6 place-items-center rounded-full text-xs font-semibold ${s.done ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
                  {s.done ? "✓" : i + 1}
                </span>
                <span className={s.done ? "flex-1 text-muted-foreground line-through" : "flex-1 font-medium"}>{s.label}</span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            ))}
          </Card>
        </Section>
      ) : null}

      <div className="mb-6 grid grid-cols-2 gap-3">
        <Link href="/t/requests">
          <Card className={`p-4 ${pending ? "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30" : ""}`}>
            <Inbox className="mb-2 size-5 text-muted-foreground" />
            <div className="text-2xl font-semibold tabular-nums">{pending}</div>
            <div className="text-xs text-muted-foreground">{t.dashboard.pendingRequests}</div>
          </Card>
        </Link>
        <Link href="/t/clients">
          <Card className="p-4">
            <Users className="mb-2 size-5 text-muted-foreground" />
            <div className="text-2xl font-semibold tabular-nums">{clients.length}</div>
            <div className="text-xs text-muted-foreground">{t.dashboard.activeClients}</div>
          </Card>
        </Link>
      </div>

      <Section
        title={t.dashboard.todaySessions}
        action={<Link href="/t/calendar" className="flex items-center gap-1 text-sm text-primary"><CalendarDays className="size-4" />{t.nav.calendar}</Link>}
      >
        {sessions.length ? (
          <div className="grid gap-2">
            {sessions.map((s) => (
              <SessionRow key={s.id} href={`/t/sessions/${s.id}`} startsAt={s.starts_at} endsAt={s.ends_at} tz={tz} title={s.client?.full_name ?? ""} status={s.status} extra={s.location} repeat={!!s.series_id} />
            ))}
          </div>
        ) : (
          <Empty>{t.dashboard.noSessionsToday}</Empty>
        )}
      </Section>

      {nextRes.data?.length ? (
        <Section title={t.dashboard.nextSessions}>
          <div className="grid gap-2">
            {nextRes.data.map((s) => (
              <SessionRow key={s.id} href={`/t/sessions/${s.id}`} startsAt={s.starts_at} endsAt={s.ends_at} tz={tz} title={s.client?.full_name ?? ""} showDay repeat={!!s.series_id} />
            ))}
          </div>
        </Section>
      ) : null}
    </>
  );
}
