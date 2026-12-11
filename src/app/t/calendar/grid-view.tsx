import Link from "next/link";
import { ChevronRight, Repeat } from "lucide-react";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { addDays, fmtTimeRange, isoWeekday, localDate, today, toInstant } from "@/lib/time";
import { minutesOfDay, viewDays, type CalEvent, type CalView } from "@/lib/calendar";
import { CalendarGrid } from "@/components/calendar/calendar-grid";

/** The time-grid layout: loads what the chosen view shows and hands it to the grid. */
export async function GridView({ view, viewChosen, date }: { view: CalView; viewChosen: boolean; date?: string }) {
  const { supabase, trainer } = await requireTrainer();
  const { t, locale } = await getI18n();
  const tz = trainer.timezone;
  const now = today(tz);
  const anchor = date ?? now;
  const days = viewDays(view, anchor);
  const first = days[0];
  const last = days[days.length - 1];
  const from = toInstant(first, "00:00", tz).toISOString();
  const to = toInstant(addDays(last, 1), "00:00", tz).toISOString();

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

  const nowMs = new Date().getTime();
  const events: CalEvent[] = [];

  // A timed item on its local day; one that runs past midnight is cut there.
  const span = (startsAt: string, endsAt: string) => {
    const day = localDate(startsAt, tz);
    const start = minutesOfDay(startsAt, tz);
    const sameDay = localDate(endsAt, tz) === day;
    return { day, start, end: sameDay ? Math.max(minutesOfDay(endsAt, tz), start + 5) : 24 * 60 };
  };
  for (const s of sessionsRes.data ?? []) {
    events.push({
      key: `s-${s.id}`,
      id: s.id,
      kind: "session",
      ...span(s.starts_at, s.ends_at),
      title: s.client?.full_name ?? t.session.title,
      time: fmtTimeRange(s.starts_at, s.ends_at, tz, locale),
      location: s.location,
      status: s.status,
      seriesId: s.series_id,
      movable: s.status === "confirmed" && new Date(s.starts_at).getTime() > nowMs,
      href: `/t/sessions/${s.id}`,
    });
  }
  for (const r of requestsRes.data ?? []) {
    events.push({
      key: `r-${r.id}`,
      id: r.id,
      kind: "request",
      ...span(r.requested_starts_at, r.requested_ends_at),
      title: r.client?.full_name ?? "",
      time: fmtTimeRange(r.requested_starts_at, r.requested_ends_at, tz, locale),
      requestKind: r.kind,
      href: "/t/requests",
    });
  }
  // Time off can cover several days: one piece per day, whole days go to the all-day row.
  for (const b of blockedRes.data ?? []) {
    const bs = new Date(b.starts_at).getTime();
    const be = new Date(b.ends_at).getTime();
    for (const d of days) {
      const ds = toInstant(d, "00:00", tz).getTime();
      const de = toInstant(addDays(d, 1), "00:00", tz).getTime();
      if (be <= ds || bs >= de) continue;
      const start = bs <= ds ? 0 : minutesOfDay(b.starts_at, tz);
      const end = be >= de ? 24 * 60 : minutesOfDay(b.ends_at, tz);
      events.push({
        key: `b-${b.id}-${d}`,
        id: b.id,
        kind: "blocked",
        day: d,
        start,
        end,
        allDay: start === 0 && end >= 24 * 60 - 1,
        title: b.reason || t.calendar.blocked,
        time: fmtTimeRange(b.starts_at, b.ends_at, tz, locale),
        href: "/t/settings#time-off",
      });
    }
  }

  // Working hours per visible day, to shade the time outside them.
  const rules = rulesRes.data ?? [];
  const hours: Record<string, [number, number][]> = {};
  for (const d of days) {
    const wd = isoWeekday(d);
    hours[d] = rules
      .filter((r) => r.weekday === wd && (!r.valid_from || r.valid_from <= d) && (!r.valid_to || r.valid_to >= d))
      .map((r) => [toMin(r.start_time), toMin(r.end_time)]);
  }

  const conflicts = conflictsRes.data ?? [];

  return (
    <>
      {conflicts.length ? (
        <Link
          href={`/t/series/${conflicts[0].series_id}`}
          className="mt-3 flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/30"
        >
          <Repeat className="size-4 shrink-0" />
          <span className="flex-1">{t.series.calendarBanner(conflicts.length)}</span>
          <ChevronRight className="size-4" />
        </Link>
      ) : null}
      <CalendarGrid
        view={view}
        viewChosen={viewChosen}
        anchor={anchor}
        days={days}
        today={now}
        tz={tz}
        events={events.filter((e) => days.includes(e.day))}
        hours={hours}
        defaultMinutes={trainer.default_session_minutes}
      />
    </>
  );
}

const toMin = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};
