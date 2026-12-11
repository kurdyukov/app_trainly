import { TZDate } from "@date-fns/tz";
import { addDays, isoWeekday, startOfWeek } from "@/lib/time";

// Shared by the calendar grid (server page and client component): which days a
// view shows, how it pages, and how overlapping sessions share a day column.

export const CAL_LAYOUTS = ["list", "grid"] as const;
export type CalLayout = (typeof CAL_LAYOUTS)[number];
export const CAL_VIEWS = ["day", "3day", "workweek", "week", "month"] as const;
export type CalView = (typeof CAL_VIEWS)[number];

/** Cookies that remember the trainer's choice on this device. */
export const CAL_LAYOUT_COOKIE = "trainly_cal_layout";
export const CAL_VIEW_COOKIE = "trainly_cal_view";

export const isCalLayout = (v: unknown): v is CalLayout => (CAL_LAYOUTS as readonly unknown[]).includes(v);
export const isCalView = (v: unknown): v is CalView => (CAL_VIEWS as readonly unknown[]).includes(v);

/** First day of the month of a "YYYY-MM-DD". */
export function startOfMonth(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** The same day n months later (clamped to the month's last day). */
export function addMonths(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return addDays(`${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, "0")}-01`, Math.min(d, last) - 1);
}

/** The days a view shows around the anchor date. Month: 6 full weeks. */
export function viewDays(view: CalView, anchor: string): string[] {
  const span = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i));
  switch (view) {
    case "day":
      return [anchor];
    case "3day":
      return span(anchor, 3);
    case "workweek":
      return span(startOfWeek(anchor), 5);
    case "week":
      return span(startOfWeek(anchor), 7);
    case "month":
      return span(startOfWeek(startOfMonth(anchor)), 42);
  }
}

/** The anchor of the previous (-1) or next (+1) page of a view. */
export function stepAnchor(view: CalView, anchor: string, dir: 1 | -1): string {
  switch (view) {
    case "day":
      return addDays(anchor, dir);
    case "3day":
      return addDays(anchor, 3 * dir);
    case "workweek":
    case "week":
      return addDays(anchor, 7 * dir);
    case "month":
      return addMonths(anchor, dir);
  }
}

/** Minutes since local midnight of an instant in tz (0–1439). */
export function minutesOfDay(instant: string | Date, tz: string): number {
  const d = new TZDate(new Date(instant).getTime(), tz);
  return d.getHours() * 60 + d.getMinutes();
}

export const isWeekend = (date: string) => isoWeekday(date) >= 6;

/** "07:30" for minutes since midnight. */
export function clock(min: number): string {
  const m = Math.max(0, Math.min(24 * 60, Math.round(min)));
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** One item placed in the calendar, already cut to a single local day. */
export type CalEvent = {
  /** Unique per rendered piece (an item spanning days gets one per day). */
  key: string;
  id: string;
  kind: "session" | "request" | "blocked";
  day: string;
  /** Minutes since local midnight. */
  start: number;
  end: number;
  allDay?: boolean;
  title: string;
  /** Time range text, e.g. "09:00–10:00". */
  time: string;
  location?: string | null;
  status?: "confirmed" | "completed" | "cancelled" | "no_show";
  /** Part of a permanent session. */
  seriesId?: string | null;
  /** "change" for a client's move request. */
  requestKind?: string;
  /** Can be dragged to another time (confirmed, still ahead). */
  movable?: boolean;
  href: string;
};

export type Placed = CalEvent & { col: number; cols: number };

/**
 * Side-by-side columns for overlapping items of one day, the way desktop
 * calendars do it: each cluster of overlapping items shares the width.
 */
export function placeOverlaps(events: CalEvent[]): Placed[] {
  const sorted = [...events].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Placed[] = [];
  let cluster: Placed[] = [];
  let colEnds: number[] = [];
  let clusterEnd = -1;
  const flush = () => {
    for (const p of cluster) p.cols = colEnds.length;
    out.push(...cluster);
    cluster = [];
    colEnds = [];
  };
  for (const e of sorted) {
    const end = Math.max(e.end, e.start + 15);
    if (e.start >= clusterEnd) flush();
    let col = colEnds.findIndex((c) => c <= e.start);
    if (col === -1) col = colEnds.length;
    colEnds[col] = end;
    cluster.push({ ...e, col, cols: 1 });
    clusterEnd = Math.max(clusterEnd, end);
  }
  flush();
  return out;
}
