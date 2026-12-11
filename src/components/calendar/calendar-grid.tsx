"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { TZDate } from "@date-fns/tz";
import { toast } from "sonner";
import { ChevronDown, ChevronLeft, ChevronRight, Plus, Repeat } from "lucide-react";
import { changeSessionTime } from "@/app/t/actions";
import { useI18n } from "@/lib/i18n/client";
import { fmtDate, isoWeekday } from "@/lib/time";
import {
  CAL_VIEWS, addMonths, clock, isWeekend, placeOverlaps, startOfMonth, stepAnchor, viewDays,
  type CalEvent, type CalView, type Placed,
} from "@/lib/calendar";
import { LayoutSwitch, RememberCalendar } from "@/components/calendar/layout-switch";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Pixels per hour in the time grid. */
const HOUR = 48;
const DAY_MIN = 24 * 60;
const SNAP = 15;
const snap = (min: number, step = SNAP) => Math.round(min / step) * step;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

const calUrl = (view: CalView, date: string) => `/t/calendar?layout=grid&view=${view}&date=${date}`;

type Props = {
  view: CalView;
  /** False when no view was picked yet on this device (a phone then starts on 3 days). */
  viewChosen: boolean;
  anchor: string;
  days: string[];
  today: string;
  tz: string;
  events: CalEvent[];
  /** Working hours per day, in minutes since midnight. */
  hours: Record<string, [number, number][]>;
  defaultMinutes: number;
};

type Pos = { day: string; start: number; end: number };

export function CalendarGrid(props: Props) {
  const { view, viewChosen, anchor, days, today, events } = props;
  const router = useRouter();
  const { t, locale } = useI18n();
  const [pickerOpen, setPickerOpen] = useState(false);

  // A phone opening the grid for the first time starts on 3 days: a full week is cramped there.
  useEffect(() => {
    if (!viewChosen && window.matchMedia("(max-width: 639px)").matches) router.replace(calUrl("3day", anchor));
  }, [viewChosen, anchor, router]);

  // Moves wait for the server; meanwhile the session is drawn where it was dropped.
  const [pending, setPending] = useState<{ events: CalEvent[]; moves: Record<string, Pos> }>({ events, moves: {} });
  const shown = useMemo(() => {
    const moves = pending.events === events ? pending.moves : {};
    return events.map((e) => (moves[e.key] ? { ...e, ...moves[e.key] } : e));
  }, [events, pending]);
  const [ask, setAsk] = useState<{ ev: CalEvent; to: Pos } | null>(null);
  const [, startTransition] = useTransition();

  const save = useCallback(
    function save(ev: CalEvent, to: Pos, scope: "this" | "following", undoable = true) {
      setPending((p) => ({ events, moves: { ...(p.events === events ? p.moves : {}), [ev.key]: to } }));
      startTransition(async () => {
        const form = new FormData();
        form.set("id", ev.id);
        form.set("date", to.day);
        form.set("time", clock(to.start));
        form.set("minutes", String(to.end - to.start));
        form.set("location", ev.location ?? "");
        form.set("scope", scope);
        const res = await changeSessionTime(null, form);
        if (res?.error) {
          toast.error(res.error);
          setPending((p) => {
            const rest = { ...p.moves };
            delete rest[ev.key];
            return { ...p, moves: rest };
          });
          return;
        }
        const back = { day: ev.day, start: ev.start, end: ev.end };
        toast.success(res?.ok ?? t.session.moved, undoable && scope === "this"
          ? { action: { label: t.calendar.undo, onClick: () => save({ ...ev, ...to }, back, "this", false) } }
          : undefined);
        router.refresh();
      });
    },
    [events, router, t],
  );

  const drop = (ev: CalEvent, to: Pos) => {
    if (to.day === ev.day && to.start === ev.start && to.end === ev.end) return;
    if (ev.seriesId) setAsk({ ev, to });
    else save(ev, to, "this");
  };

  const title = periodTitle(view, anchor, days, locale);

  return (
    <div className="relative left-1/2 w-screen -translate-x-1/2 px-3 sm:px-4 lg:px-6">
      <RememberCalendar layout="grid" view={view} />
      <div className="mx-auto max-w-7xl">
        <header className="pt-safe flex flex-wrap items-center gap-x-2 gap-y-2 pb-3">
          <div className="relative flex min-w-0 flex-1 items-center">
            <button
              type="button"
              onClick={() => setPickerOpen((o) => !o)}
              aria-expanded={pickerOpen}
              aria-label={t.calendar.pickDate}
              className="-ml-1 flex min-w-0 items-center gap-1 rounded-lg px-1 py-1 text-left text-xl font-semibold tracking-tight hover:bg-muted lg:pointer-events-none"
            >
              <span className="truncate first-letter:uppercase">{title}</span>
              <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform lg:hidden", pickerOpen && "rotate-180")} />
            </button>
            {pickerOpen ? (
              <div className="absolute top-full left-0 z-30 mt-1 w-72 rounded-2xl border border-border bg-card p-3 shadow-lg lg:hidden">
                <MiniMonth
                  key={startOfMonth(anchor)}
                  anchor={anchor}
                  days={days}
                  today={today}
                  onPick={(d) => {
                    setPickerOpen(false);
                    router.push(calUrl(view, d));
                  }}
                />
              </div>
            ) : null}
          </div>
          <Link
            href={`/t/calendar/new?date=${anchor < today ? today : anchor}`}
            className={cn(buttonVariants({ size: "sm" }), "lg:hidden")}
            aria-label={t.calendar.newSession}
          >
            <Plus /> <span className="hidden sm:inline">{t.calendar.newSession}</span>
          </Link>

          <div className="flex w-full items-center gap-1.5 sm:gap-2 lg:w-auto">
            <Link href={calUrl(view, today)} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-8")}>
              {t.common.today}
            </Link>
            <div className="flex items-center">
              <Link href={calUrl(view, stepAnchor(view, anchor, -1))} className="rounded-full p-1.5 hover:bg-muted" aria-label={t.calendar.prev}>
                <ChevronLeft className="size-5" />
              </Link>
              <Link href={calUrl(view, stepAnchor(view, anchor, 1))} className="rounded-full p-1.5 hover:bg-muted" aria-label={t.calendar.next}>
                <ChevronRight className="size-5" />
              </Link>
            </div>
            <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
              <ViewPicker view={view} anchor={anchor} />
              <LayoutSwitch current="grid" date={anchor} compact />
            </div>
          </div>
        </header>

        <div className="flex gap-6">
          <aside className="hidden w-60 shrink-0 lg:block">
            <Link href={`/t/calendar/new?date=${anchor < today ? today : anchor}`} className={cn(buttonVariants(), "mb-5 w-full")}>
              <Plus /> {t.calendar.newSession}
            </Link>
            <MiniMonth key={startOfMonth(anchor)} anchor={anchor} days={days} today={today} onPick={(d) => router.push(calUrl(view, d))} />
            <Link href={`/t/series/new?date=${anchor < today ? today : anchor}`} className="mt-5 inline-flex items-center gap-1 text-xs font-medium text-primary">
              <Repeat className="size-3.5" /> {t.series.add}
            </Link>
            <Legend />
          </aside>
          <div className="min-w-0 flex-1">
            {view === "month" ? (
              <MonthGrid {...props} events={shown} />
            ) : (
              <TimeGrid {...props} events={shown} onDrop={drop} />
            )}
            <p className="mt-2 hidden text-xs text-muted-foreground sm:block">{t.calendar.dragHint}</p>
          </div>
        </div>
      </div>

      {ask ? (
        <MoveDialog
          ev={ask.ev}
          to={ask.to}
          onCancel={() => setAsk(null)}
          onConfirm={(scope) => {
            save(ask.ev, ask.to, scope);
            setAsk(null);
          }}
        />
      ) : null}
    </div>
  );
}

// ------------------------------------------------------------------ toolbar

function ViewPicker({ view, anchor }: { view: CalView; anchor: string }) {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <>
      <select
        aria-label={t.calendar.view}
        value={view}
        onChange={(e) => router.push(calUrl(e.target.value as CalView, anchor))}
        className="h-8 rounded-xl border border-border bg-background px-2 text-sm font-medium md:hidden"
      >
        {CAL_VIEWS.map((v) => (
          <option key={v} value={v}>{t.calendar.views[v]}</option>
        ))}
      </select>
      <div role="group" aria-label={t.calendar.view} className="hidden rounded-xl bg-muted p-0.5 text-xs font-medium md:inline-flex">
        {CAL_VIEWS.map((v) => (
          <Link
            key={v}
            href={calUrl(v, anchor)}
            aria-current={v === view ? "page" : undefined}
            className={cn(
              "rounded-[0.6rem] px-2.5 py-1.5 transition-colors",
              v === view ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.calendar.views[v]}
          </Link>
        ))}
      </div>
    </>
  );
}

function periodTitle(view: CalView, anchor: string, days: string[], locale: ReturnType<typeof useI18n>["locale"]) {
  if (view === "month") return fmtDate(anchor, locale, { month: "long", year: "numeric" });
  if (view === "day") return fmtDate(anchor, locale, { weekday: "long", day: "numeric", month: "long" });
  const a = days[0];
  const b = days[days.length - 1];
  if (a.slice(0, 7) === b.slice(0, 7)) {
    return `${fmtDate(a, locale, { day: "numeric" })}–${fmtDate(b, locale, { day: "numeric", month: "long", year: "numeric" })}`;
  }
  return `${fmtDate(a, locale, { day: "numeric", month: "short" })} – ${fmtDate(b, locale, { day: "numeric", month: "short", year: "numeric" })}`;
}

function Legend() {
  const { t } = useI18n();
  const item = (cls: string, label: string) => (
    <li className="flex items-center gap-2">
      <span className={cn("size-3 rounded-sm", cls)} /> {label}
    </li>
  );
  return (
    <ul className="mt-5 grid gap-1.5 text-xs text-muted-foreground">
      {item("border-l-4 border-primary bg-primary/15", t.session.status.confirmed)}
      {item("border-l-4 border-slate-400 bg-slate-400/15", t.session.status.completed)}
      {item("border-l-4 border-red-500 bg-red-500/10", t.session.status.no_show)}
      {item("border border-dashed border-amber-500 bg-amber-50 dark:bg-amber-950/40", t.calendar.request)}
      {item("cal-blocked border border-border", t.calendar.blocked)}
    </ul>
  );
}

// --------------------------------------------------------------- mini month

function MiniMonth({ anchor, days, today, onPick }: { anchor: string; days: string[]; today: string; onPick: (d: string) => void }) {
  const { t, locale } = useI18n();
  const [month, setMonth] = useState(startOfMonth(anchor));
  const cells = viewDays("month", month);
  const first = days[0];
  const last = days[days.length - 1];
  const inView = (d: string) => days.length < 42 && d >= first && d <= last;
  return (
    <div className="select-none">
      <div className="mb-1 flex items-center">
        <span className="flex-1 pl-1 text-sm font-semibold first-letter:uppercase">{fmtDate(month, locale, { month: "long", year: "numeric" })}</span>
        <button type="button" onClick={() => setMonth(addMonths(month, -1))} className="rounded-full p-1 hover:bg-muted" aria-label={t.calendar.prev}>
          <ChevronLeft className="size-4" />
        </button>
        <button type="button" onClick={() => setMonth(addMonths(month, 1))} className="rounded-full p-1 hover:bg-muted" aria-label={t.calendar.next}>
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center text-[11px] text-muted-foreground">
        {cells.slice(0, 7).map((d) => (
          <div key={d} className="py-1">{fmtDate(d, locale, { weekday: "narrow" })}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5 text-center text-xs">
        {cells.map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => onPick(d)}
            className={cn(
              "mx-auto flex size-8 items-center justify-center rounded-full tabular-nums hover:bg-muted",
              d.slice(0, 7) !== month.slice(0, 7) && "text-muted-foreground/60",
              inView(d) && "bg-primary/10",
              d === anchor && "ring-1 ring-primary",
              d === today && "bg-primary font-semibold text-primary-foreground hover:bg-primary/90",
            )}
          >
            {Number(d.slice(8))}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- time grid

type DragState = {
  ev: CalEvent;
  mode: "move" | "resize";
  pointerId: number;
  x: number;
  y: number;
  touch: boolean;
  grab: number;
  active: boolean;
  timer?: ReturnType<typeof setTimeout>;
};

function TimeGrid({
  days, today, tz, events, hours, defaultMinutes, onDrop,
}: Props & { onDrop: (ev: CalEvent, to: Pos) => void }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const scroller = useRef<HTMLDivElement>(null);
  const cols = useRef<Map<string, HTMLDivElement>>(new Map());
  const drag = useRef<DragState | null>(null);
  const justDragged = useRef(false);
  const [preview, setPreview] = useState<(Pos & { key: string }) | null>(null);
  const [select, setSelect] = useState<Pos | null>(null);
  const selecting = useRef<{ day: string; from: number; pointerId: number } | null>(null);
  const [now, setNow] = useState<{ day: string; min: number } | null>(null);
  const [height, setHeight] = useState<number | null>(null);

  const allDay = events.filter((e) => e.allDay);
  const timed = events.filter((e) => !e.allDay);
  const narrow = days.length >= 5;

  // The current time, for the red line (set after load so server and phone agree).
  useEffect(() => {
    const tick = () => {
      const d = new TZDate(Date.now(), tz);
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      setNow({ day, min: d.getHours() * 60 + d.getMinutes() });
    };
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, [tz]);

  // Fill the screen down to the tab bar; the grid scrolls inside.
  useLayoutEffect(() => {
    const fit = () => {
      const el = scroller.current;
      if (!el) return;
      const nav = document.querySelector("nav")?.getBoundingClientRect().height ?? 72;
      setHeight(Math.max(320, window.innerHeight - el.getBoundingClientRect().top - window.scrollY - nav - 12));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  // Open at the current time, or at the first thing of the day.
  const firstKey = days[0];
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const d = new TZDate(Date.now(), tz);
    const nowMin = d.getHours() * 60 + d.getMinutes();
    const starts = [
      ...timed.map((e) => e.start),
      ...days.flatMap((day) => (hours[day] ?? []).map(([s]) => s)),
    ];
    const first = Math.min(8 * 60, ...starts) - 30;
    const target = days.includes(today) ? Math.min(first, nowMin - 90) : first;
    el.scrollTop = Math.max(0, (target / 60) * HOUR);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstKey, days.length]);

  // While dragging on a phone, the finger moves the session, not the page.
  useEffect(() => {
    const stop = (e: TouchEvent) => {
      if (drag.current?.active) e.preventDefault();
    };
    document.addEventListener("touchmove", stop, { passive: false });
    return () => document.removeEventListener("touchmove", stop);
  }, []);

  const minuteAt = (day: string, clientY: number) => {
    const col = cols.current.get(day);
    if (!col) return 0;
    return ((clientY - col.getBoundingClientRect().top) / HOUR) * 60;
  };
  const dayAt = (clientX: number, fallback: string) => {
    for (const [day, col] of cols.current) {
      const r = col.getBoundingClientRect();
      if (clientX >= r.left && clientX < r.right) return day;
    }
    return fallback;
  };

  const startDrag = (e: React.PointerEvent, ev: CalEvent, mode: DragState["mode"]) => {
    if (!ev.movable || e.button !== 0) return;
    e.stopPropagation();
    const touch = e.pointerType !== "mouse";
    const state: DragState = {
      ev, mode, touch, pointerId: e.pointerId, x: e.clientX, y: e.clientY,
      grab: minuteAt(ev.day, e.clientY) - ev.start, active: false,
    };
    drag.current = state;
    const activate = () => {
      state.active = true;
      setPreview({ key: ev.key, day: ev.day, start: ev.start, end: ev.end });
      navigator.vibrate?.(15);
    };
    if (touch) state.timer = setTimeout(activate, 350);

    const onMove = (m: PointerEvent) => {
      if (m.pointerId !== state.pointerId) return;
      const moved = Math.hypot(m.clientX - state.x, m.clientY - state.y);
      if (!state.active) {
        if (touch) {
          if (moved > 8) end(); // the finger is scrolling
          return;
        }
        if (moved < 4) return;
        activate();
      }
      // Scroll when dragging near the top or bottom edge.
      const box = scroller.current?.getBoundingClientRect();
      if (box && scroller.current) {
        if (m.clientY < box.top + 40) scroller.current.scrollTop -= 12;
        else if (m.clientY > box.bottom - 40) scroller.current.scrollTop += 12;
      }
      const length = ev.end - ev.start;
      if (state.mode === "move") {
        const day = dayAt(m.clientX, ev.day);
        const start = clamp(snap(minuteAt(day, m.clientY) - state.grab), 0, DAY_MIN - length);
        setPreview({ key: ev.key, day, start, end: start + length });
      } else {
        const endMin = clamp(snap(minuteAt(ev.day, m.clientY)), ev.start + SNAP, DAY_MIN);
        setPreview({ key: ev.key, day: ev.day, start: ev.start, end: endMin });
      }
    };
    const onUp = (u: PointerEvent) => {
      if (u.pointerId !== state.pointerId) return;
      if (state.active) {
        justDragged.current = true;
        setTimeout(() => (justDragged.current = false), 0);
        setPreview((p) => {
          if (p && u.type === "pointerup") queueMicrotask(() => onDrop(ev, { day: p.day, start: p.start, end: p.end }));
          return null;
        });
      }
      end();
    };
    const end = () => {
      clearTimeout(state.timer);
      drag.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  // Empty time: click picks a slot (click it again to add a session), a mouse drag picks a range.
  const slotDown = (e: React.PointerEvent, day: string) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const from = Math.floor(minuteAt(day, e.clientY) / 30) * 30;
    selecting.current = { day, from, pointerId: e.pointerId };
    const onMove = (m: PointerEvent) => {
      const sel = selecting.current;
      if (!sel || m.pointerId !== sel.pointerId) return;
      const at = clamp(Math.ceil(minuteAt(day, m.clientY) / 30) * 30, 0, DAY_MIN);
      if (at > sel.from + 30) setSelect({ day, start: sel.from, end: at });
    };
    const onUp = () => {
      selecting.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };
  const slotClick = (e: React.MouseEvent, day: string) => {
    if (justDragged.current) return;
    const at = minuteAt(day, e.clientY);
    if (select && select.day === day && at >= select.start && at < select.end) return;
    if (select && select.end - select.start > 30 && select.day === day) return; // just finished a range
    const start = clamp(Math.floor(at / 30) * 30, 0, DAY_MIN - 30);
    setSelect({ day, start, end: Math.min(DAY_MIN, start + defaultMinutes) });
  };
  const newHref = (p: Pos) => `/t/calendar/new?date=${p.day}&time=${clock(p.start)}&minutes=${p.end - p.start}`;

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setSelect(null);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);

  const placedByDay = useMemo(() => {
    const map = new Map<string, Placed[]>();
    for (const day of days) {
      map.set(day, placeOverlaps(timed.filter((e) => e.day === day && e.kind !== "blocked")));
    }
    return map;
  }, [days, timed]);

  const dragged = preview ? events.find((e) => e.key === preview.key) : null;

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      {/* Day headings and the all-day row */}
      <div className="flex border-b border-border">
        <div className="w-11 shrink-0 sm:w-14" />
        {days.map((day) => (
          <Link
            key={day}
            href={calUrl("day", day)}
            className={cn("min-w-0 flex-1 border-l border-border px-1 py-1.5 text-center hover:bg-muted/60", isWeekend(day) && "bg-muted/30")}
          >
            <div className={cn("truncate text-[11px] uppercase tracking-wide", day === today ? "text-primary" : "text-muted-foreground")}>
              {fmtDate(day, locale, { weekday: narrow ? "short" : "long" })}
            </div>
            <div
              className={cn(
                "mx-auto mt-0.5 flex size-8 items-center justify-center rounded-full text-base font-semibold tabular-nums",
                day === today && "bg-primary text-primary-foreground",
              )}
            >
              {Number(day.slice(8))}
            </div>
          </Link>
        ))}
      </div>
      {allDay.length ? (
        <div className="flex border-b border-border">
          <div className="flex w-11 shrink-0 items-center justify-end pr-1 text-[10px] text-muted-foreground sm:w-14">{t.calendar.allDay}</div>
          {days.map((day) => (
            <div key={day} className="grid min-w-0 flex-1 gap-0.5 border-l border-border p-0.5">
              {allDay.filter((e) => e.day === day).map((e) => (
                <Link key={e.key} href={e.href} className="cal-blocked truncate rounded-md border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">
                  {e.title}
                </Link>
              ))}
            </div>
          ))}
        </div>
      ) : null}

      <div ref={scroller} className="relative overflow-y-auto overscroll-contain" style={{ height: height ?? "60dvh" }}>
        <div className="relative flex" style={{ height: 24 * HOUR }}>
          {/* Hour labels */}
          <div className="relative w-11 shrink-0 sm:w-14">
            {Array.from({ length: 23 }, (_, i) => i + 1).map((h) => (
              <div key={h} className="absolute right-1.5 -translate-y-1/2 text-[10px] text-muted-foreground tabular-nums sm:text-[11px]" style={{ top: h * HOUR }}>
                {clock(h * 60)}
              </div>
            ))}
          </div>

          {days.map((day) => {
            const work = hours[day] ?? [];
            const blocks = timed.filter((e) => e.day === day && e.kind === "blocked");
            return (
              <div
                key={day}
                ref={(el) => {
                  if (el) cols.current.set(day, el);
                  else cols.current.delete(day);
                }}
                onPointerDown={(e) => slotDown(e, day)}
                onClick={(e) => slotClick(e, day)}
                onDoubleClick={(e) => {
                  const start = clamp(Math.floor(minuteAt(day, e.clientY) / 30) * 30, 0, DAY_MIN - 30);
                  router.push(newHref({ day, start, end: Math.min(DAY_MIN, start + defaultMinutes) }));
                }}
                className="cal-hours relative min-w-0 flex-1 border-l border-border select-none"
              >
                {/* Outside working hours is shaded */}
                {offHours(work).map(([s, e]) => (
                  <div key={s} className="pointer-events-none absolute inset-x-0 bg-muted/70" style={{ top: (s / 60) * HOUR, height: ((e - s) / 60) * HOUR }} />
                ))}
                {allDay.some((b) => b.day === day) ? (
                  <div className="cal-blocked pointer-events-none absolute inset-0 opacity-60" />
                ) : null}
                {blocks.map((b) => (
                  <div
                    key={b.key}
                    className="cal-blocked pointer-events-none absolute inset-x-0 border-y border-border px-1 text-[10px] text-muted-foreground"
                    style={{ top: (b.start / 60) * HOUR, height: ((b.end - b.start) / 60) * HOUR }}
                    title={`${b.title} · ${b.time}`}
                  >
                    <span className="line-clamp-2">{b.title}</span>
                  </div>
                ))}

                {select && select.day === day ? (
                  <Link
                    href={newHref(select)}
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="absolute inset-x-0.5 z-10 flex flex-col rounded-md border-2 border-primary bg-primary/10 px-1 py-0.5 text-[11px] font-medium text-primary"
                    style={{ top: (select.start / 60) * HOUR, height: Math.max(((select.end - select.start) / 60) * HOUR, 22) }}
                  >
                    <span className="flex items-center gap-0.5 truncate"><Plus className="size-3 shrink-0" /> {t.calendar.newHere}</span>
                    <span className="truncate tabular-nums opacity-80">{clock(select.start)}–{clock(select.end)}</span>
                  </Link>
                ) : null}

                {(placedByDay.get(day) ?? []).map((ev) => (
                  <EventBlock
                    key={ev.key}
                    ev={ev}
                    narrow={narrow}
                    faded={preview?.key === ev.key}
                    onPointerDown={(e, mode) => startDrag(e, ev, mode)}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (justDragged.current) e.preventDefault();
                    }}
                  />
                ))}

                {preview && dragged && preview.day === day ? (
                  <div
                    className="pointer-events-none absolute inset-x-0.5 z-20 rounded-md border-2 border-primary bg-primary/25 px-1.5 py-0.5 text-[11px] shadow-lg"
                    style={{ top: (preview.start / 60) * HOUR, height: ((preview.end - preview.start) / 60) * HOUR }}
                  >
                    <div className="truncate font-semibold">{dragged.title}</div>
                    <div className="tabular-nums">{clock(preview.start)}–{clock(preview.end)}</div>
                  </div>
                ) : null}

                {now && now.day === day ? (
                  <div className="pointer-events-none absolute inset-x-0 z-20 flex items-center" style={{ top: (now.min / 60) * HOUR }}>
                    <span className="-ml-1 size-2 rounded-full bg-red-500" />
                    <span className="h-0.5 flex-1 bg-red-500" />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** The parts of a day outside the working hours. */
function offHours(work: [number, number][]): [number, number][] {
  const sorted = [...work].sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  let at = 0;
  for (const [s, e] of sorted) {
    if (s > at) out.push([at, s]);
    at = Math.max(at, e);
  }
  if (at < DAY_MIN) out.push([at, DAY_MIN]);
  return out;
}

const TONE: Record<string, string> = {
  confirmed: "border-primary bg-primary/15 hover:bg-primary/25",
  completed: "border-slate-400 bg-slate-400/15 text-muted-foreground hover:bg-slate-400/25",
  no_show: "border-red-500 bg-red-500/10 hover:bg-red-500/20",
  cancelled: "border-muted-foreground bg-muted line-through opacity-70",
};

function EventBlock({
  ev, narrow, faded, onPointerDown, onClick,
}: {
  ev: Placed;
  narrow: boolean;
  faded: boolean;
  onPointerDown: (e: React.PointerEvent, mode: "move" | "resize") => void;
  onClick: (e: React.MouseEvent) => void;
}) {
  const { t } = useI18n();
  const minutes = ev.end - ev.start;
  const px = (minutes / 60) * HOUR;
  const tall = px >= 40;
  const isRequest = ev.kind === "request";
  return (
    <Link
      href={ev.href}
      draggable={false}
      onClick={onClick}
      onPointerDown={(e) => onPointerDown(e, "move")}
      onContextMenu={(e) => ev.movable && e.preventDefault()}
      title={`${ev.time} ${ev.title}${ev.location ? ` · ${ev.location}` : ""}`}
      className={cn(
        "absolute z-10 overflow-hidden rounded-md px-1.5 py-0.5 text-[11px] leading-tight text-foreground [-webkit-touch-callout:none]",
        isRequest
          ? "border border-dashed border-amber-500 bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/60"
          : cn("border-l-4", TONE[ev.status ?? "confirmed"]),
        ev.movable && "cursor-grab active:cursor-grabbing",
        faded && "opacity-40",
      )}
      style={{
        top: (ev.start / 60) * HOUR + 1,
        height: Math.max(px - 2, 18),
        left: `calc(${(ev.col / ev.cols) * 100}% + 2px)`,
        width: `calc(${100 / ev.cols}% - 4px)`,
      }}
    >
      <div className={cn("flex items-center gap-1", !tall && "whitespace-nowrap")}>
        {!tall ? <span className={cn("shrink-0 tabular-nums opacity-80", narrow && "hidden sm:inline")}>{ev.time.split("–")[0]}</span> : null}
        <span className="truncate font-semibold">{ev.title}</span>
        {ev.seriesId ? <Repeat className="size-3 shrink-0 opacity-70" aria-hidden /> : null}
      </div>
      {tall ? <div className="truncate tabular-nums opacity-80">{ev.time}</div> : null}
      {tall && isRequest ? (
        <div className="truncate font-medium text-amber-800 dark:text-amber-300">{ev.requestKind === "change" ? t.calendar.moveRequest : t.calendar.request}</div>
      ) : null}
      {tall && !isRequest && ev.status && ev.status !== "confirmed" ? (
        <div className="truncate font-medium opacity-90">{t.session.status[ev.status]}</div>
      ) : null}
      {px >= 72 && ev.location && !narrow ? <div className="truncate opacity-70">{ev.location}</div> : null}
      {ev.movable ? (
        <span
          aria-hidden
          onPointerDown={(e) => onPointerDown(e, "resize")}
          className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize"
        />
      ) : null}
    </Link>
  );
}

// --------------------------------------------------------------- month grid

function MonthGrid({ anchor, days, today, events }: Props) {
  const { t, locale } = useI18n();
  const month = anchor.slice(0, 7);
  const byDay = useMemo(() => {
    const map = new Map<string, CalEvent[]>();
    for (const e of [...events].sort((a, b) => Number(!!b.allDay) - Number(!!a.allDay) || a.start - b.start)) {
      map.set(e.day, [...(map.get(e.day) ?? []), e]);
    }
    return map;
  }, [events]);
  const MAX = 3;
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="grid grid-cols-7 border-b border-border text-center text-[11px] uppercase tracking-wide text-muted-foreground">
        {days.slice(0, 7).map((d) => (
          <div key={d} className="py-1.5">{fmtDate(d, locale, { weekday: "short" })}</div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day) => {
          const items = byDay.get(day) ?? [];
          const more = items.length - MAX;
          return (
            <Link
              key={day}
              href={calUrl("day", day)}
              className={cn(
                "flex min-h-20 min-w-0 flex-col gap-0.5 border-b border-l border-border p-0.5 hover:bg-muted/40 sm:min-h-28 sm:p-1",
                isoWeekday(day) === 1 && "border-l-0",
                day.slice(0, 7) !== month && "bg-muted/40 text-muted-foreground",
              )}
            >
              <span
                className={cn(
                  "flex size-6 items-center justify-center self-center rounded-full text-xs font-medium tabular-nums sm:self-start",
                  day === today && "bg-primary text-primary-foreground",
                )}
              >
                {Number(day.slice(8))}
              </span>
              {items.slice(0, more > 0 ? MAX - 1 : MAX).map((e) => (
                <span
                  key={e.key}
                  className={cn(
                    "truncate rounded px-1 text-[10px] leading-4 sm:text-[11px]",
                    e.kind === "blocked"
                      ? "cal-blocked text-muted-foreground"
                      : e.kind === "request"
                        ? "border border-dashed border-amber-500 bg-amber-50 dark:bg-amber-950/60"
                        : cn("border-l-2", TONE[e.status ?? "confirmed"]),
                  )}
                >
                  {e.kind !== "blocked" ? <span className="hidden tabular-nums opacity-80 sm:inline">{e.time.split("–")[0]} </span> : null}
                  {e.title}
                </span>
              ))}
              {more > 0 ? <span className="px-1 text-[10px] font-medium text-primary sm:text-[11px]">{t.calendar.more(more + 1)}</span> : null}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

// -------------------------------------------------------------- move dialog

/** Moving one session of a permanent session asks: this one, or this and following. */
function MoveDialog({ ev, to, onCancel, onConfirm }: { ev: CalEvent; to: Pos; onCancel: () => void; onConfirm: (scope: "this" | "following") => void }) {
  const { t, locale } = useI18n();
  const [scope, setScope] = useState<"this" | "following">("this");
  const when = `${fmtDate(to.day, locale)}, ${clock(to.start)}–${clock(to.end)}`;
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 p-3 sm:items-center" onClick={onCancel}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="move-title"
        className="pb-safe w-full max-w-sm rounded-2xl bg-card p-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="move-title" className="text-lg font-semibold">{t.calendar.moveTitle}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {ev.title} · {ev.time}
        </p>
        <p className="mt-2 text-sm font-medium">{t.calendar.moveTo(when)}</p>
        <fieldset className="mt-3 grid gap-2 rounded-xl bg-muted p-3">
          <legend className="sr-only">{t.series.scope}</legend>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="scope" checked={scope === "this"} onChange={() => setScope("this")} className="size-4 accent-primary" />
            {t.series.thisOne}
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="radio" name="scope" checked={scope === "following"} onChange={() => setScope("following")} className="mt-0.5 size-4 accent-primary" />
            <span>
              {t.series.following}
              <span className="block text-xs text-muted-foreground">
                {t.series.followingMoveHint}
              </span>
            </span>
          </label>
        </fieldset>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={onCancel} className={buttonVariants({ variant: "outline" })}>{t.common.cancel}</button>
          <button type="button" onClick={() => onConfirm(scope)} className={buttonVariants()} autoFocus>{t.calendar.move}</button>
        </div>
      </div>
    </div>
  );
}

