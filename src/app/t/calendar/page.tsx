import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus, Repeat } from "lucide-react";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import {
  addDays, fmtDate, fmtTimeRange, hhmm, isoWeekday, isValidDate, localDate, startOfWeek, toInstant, today,
} from "@/lib/time";
import { PageHeader } from "@/components/page-header";
import { SessionRow } from "@/components/session-row";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { cookies } from "next/headers";
import { CAL_LAYOUT_COOKIE, CAL_VIEW_COOKIE, isCalLayout, isCalView } from "@/lib/calendar";
import { LayoutSwitch, RememberCalendar } from "@/components/calendar/layout-switch";
import { GridView } from "./grid-view";

// Two layouts, remembered per device: the week list (built for a phone
// screen) and a time grid with Day / 3 days / Work week / Week / Month views.
export default async function CalendarPage(props: PageProps<"/t/calendar">) {
  const sp = await props.searchParams;
  const jar = await cookies();
  const layout = isCalLayout(sp.layout) ? sp.layout : isCalLayout(jar.get(CAL_LAYOUT_COOKIE)?.value) ? jar.get(CAL_LAYOUT_COOKIE)!.value : "list";
  if (layout === "grid") {
    const saved = jar.get(CAL_VIEW_COOKIE)?.value;
    const view = isCalView(sp.view) ? sp.view : isCalView(saved) ? saved : null;
    const date = [sp.date, sp.week].find((d) => isValidDate(d as string)) as string | undefined;
    return <GridView view={view ?? "week"} viewChosen={!!view} date={date} />;
  }
  return <ListView week={sp.week as string | undefined} />;
}

async function ListView({ week }: { week?: string }) {
  const { supabase, trainer } = await requireTrainer();
  const { t, locale } = await getI18n();
  const tz = trainer.timezone;
  const now = today(tz);
  const anchor = isValidDate(week) ? week : now;
  const weekStart = startOfWeek(anchor);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const from = toInstant(weekStart, "00:00", tz).toISOString();
  const to = toInstant(addDays(weekStart, 7), "00:00", tz).toISOString();

  // Keep permanent sessions filled 8 weeks ahead (cheap when nothing is due).
  await supabase.rpc("top_up_series", {});

  const [sessionsRes, requestsRes, rulesRes, blockedRes, conflictsRes] = await Promise.all([
    supabase.from("training_sessions").select("*, client:clients(full_name)")
      .eq("trainer_id", trainer.id).gte("starts_at", from).lt("starts_at", to)
      .neq("status", "cancelled").order("starts_at"),
    supabase.from("booking_requests").select("*, client:clients(full_name)")
      .eq("trainer_id", trainer.id).eq("status", "pending")
      .gte("requested_starts_at", from).lt("requested_starts_at", to).order("requested_starts_at"),
    supabase.from("availability_rules").select("*").eq("trainer_id", trainer.id).order("start_time"),
    supabase.from("blocked_periods").select("*").eq("trainer_id", trainer.id)
      .lt("starts_at", to).gt("ends_at", from).order("starts_at"),
    supabase.from("session_series_exceptions").select("series_id, series_date")
      .eq("trainer_id", trainer.id).eq("kind", "conflict").gte("series_date", now).order("series_date"),
  ]);

  const sessions = sessionsRes.data ?? [];
  const requests = requestsRes.data ?? [];
  const rules = rulesRes.data ?? [];
  const blocked = blockedRes.data ?? [];
  const conflicts = conflictsRes.data ?? [];

  return (
    <>
      <PageHeader
        title={t.calendar.title}
        action={
          <Link href={`/t/calendar/new?date=${anchor < now ? now : anchor}`} className={buttonVariants({ size: "sm" })}>
            <Plus /> {t.calendar.newSession}
          </Link>
        }
        subtitle={
          <div className="flex items-center gap-1">
            <Link href={`/t/calendar?layout=list&week=${addDays(weekStart, -7)}`} className="rounded-full p-1.5 hover:bg-muted" aria-label={t.calendar.prevWeek}>
              <ChevronLeft className="size-5" />
            </Link>
            <span className="flex-1 text-center font-medium text-foreground">
              {t.calendar.week(fmtDate(days[0], locale, { day: "numeric", month: "short" }), fmtDate(days[6], locale, { day: "numeric", month: "short", year: "numeric" }))}
            </span>
            {now < weekStart || now > days[6] ? (
              <Link href="/t/calendar?layout=list" className="rounded-full px-2 py-1 text-xs text-primary hover:bg-muted">{t.calendar.thisWeek}</Link>
            ) : null}
            <Link href={`/t/calendar?layout=list&week=${addDays(weekStart, 7)}`} className="rounded-full p-1.5 hover:bg-muted" aria-label={t.calendar.nextWeek}>
              <ChevronRight className="size-5" />
            </Link>
          </div>
        }
      />

      {conflicts.length ? (
        <Link
          href={`/t/series/${conflicts[0].series_id}`}
          className="mb-4 flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/30"
        >
          <Repeat className="size-4 shrink-0" />
          <span className="flex-1">{t.series.calendarBanner(conflicts.length)}</span>
          <ChevronRight className="size-4" />
        </Link>
      ) : null}

      <RememberCalendar layout="list" />
      <div className="mb-4 -mt-1 flex items-center justify-between gap-2">
        <LayoutSwitch current="list" date={anchor} />
        <Link href={`/t/series/new?date=${anchor < now ? now : anchor}`} className="inline-flex items-center gap-1 text-xs font-medium text-primary">
          <Repeat className="size-3.5" /> {t.series.add}
        </Link>
      </div>

      <div className="grid gap-5">
        {days.map((day) => {
          const wd = isoWeekday(day);
          const dayRules = rules.filter(
            (r) => r.weekday === wd && (!r.valid_from || r.valid_from <= day) && (!r.valid_to || r.valid_to >= day),
          );
          const items = [
            ...sessions.filter((s) => localDate(s.starts_at, tz) === day).map((s) => ({ kind: "session" as const, at: s.starts_at, s })),
            ...requests.filter((r) => localDate(r.requested_starts_at, tz) === day).map((r) => ({ kind: "request" as const, at: r.requested_starts_at, r })),
            ...blocked.filter((b) => localDate(b.starts_at, tz) <= day && localDate(b.ends_at, tz) >= day).map((b) => ({ kind: "blocked" as const, at: b.starts_at, b })),
          ].sort((a, b) => a.at.localeCompare(b.at));
          const isToday = day === now;

          return (
            <section key={day} id={day} className={cn(day < now && "opacity-60")}>
              <div className="mb-2 flex items-baseline justify-between">
                <h2 className={cn("font-semibold", isToday && "text-primary")}>
                  {fmtDate(day, locale, { weekday: "long", day: "numeric", month: "short" })}
                  {isToday ? ` · ${t.common.today}` : ""}
                </h2>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {dayRules.length ? dayRules.map((r) => `${hhmm(r.start_time)}–${hhmm(r.end_time)}`).join(", ") : t.calendar.dayOff}
                </span>
              </div>
              <div className="grid gap-2">
                {items.length === 0 ? (
                  <Link href={`/t/calendar/new?date=${day}`} className="rounded-2xl border border-dashed border-border p-3 text-center text-sm text-muted-foreground hover:bg-muted/50">
                    {t.calendar.nothing}
                  </Link>
                ) : (
                  items.map((item) =>
                    item.kind === "session" ? (
                      <SessionRow key={item.s.id} href={`/t/sessions/${item.s.id}`} startsAt={item.s.starts_at} endsAt={item.s.ends_at} tz={tz} title={item.s.client?.full_name ?? ""} status={item.s.status} extra={item.s.location} repeat={!!item.s.series_id} />
                    ) : item.kind === "request" ? (
                      <Link key={item.r.id} href="/t/requests" className="flex items-center gap-3 rounded-2xl border border-dashed border-amber-400 bg-amber-50 p-3 text-sm dark:border-amber-700 dark:bg-amber-950/30">
                        <div className="w-24 shrink-0 font-medium tabular-nums">{fmtTimeRange(item.r.requested_starts_at, item.r.requested_ends_at, tz, locale)}</div>
                        <div className="min-w-0 flex-1 truncate font-medium">{item.r.client?.full_name}</div>
                        <span className="text-xs font-medium text-amber-800 dark:text-amber-300">
                          {item.r.kind === "change" ? t.calendar.moveRequest : t.calendar.request}
                        </span>
                      </Link>
                    ) : (
                      <div key={item.b.id} className="flex items-center gap-3 rounded-2xl bg-muted p-3 text-sm text-muted-foreground">
                        <div className="w-24 shrink-0 tabular-nums">{fmtTimeRange(item.b.starts_at, item.b.ends_at, tz, locale)}</div>
                        <div className="flex-1 truncate">{item.b.reason || t.calendar.blocked}</div>
                      </div>
                    ),
                  )
                )}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
