import { Repeat } from "lucide-react";
import { getI18n } from "@/lib/i18n/server";
import type { Messages } from "@/lib/i18n/en";
import type { Locale } from "@/lib/i18n";
import { fmtDate, hhmm, today } from "@/lib/time";
import type { Coverage } from "@/lib/series";
import type { SessionSeries } from "@/lib/types";
import { cn } from "@/lib/utils";

/** "Every Monday at 18:00" (or every 2 weeks). */
export function seriesRule(ser: Pick<SessionSeries, "weekday" | "start_time" | "interval_weeks">, t: Messages): string {
  return ser.interval_weeks > 1
    ? t.series.everyNWeeks(ser.interval_weeks, t.settings.weekdays[ser.weekday - 1], hhmm(ser.start_time))
    : t.series.everyDay(ser.weekday, hhmm(ser.start_time));
}

/** "since 6 Jan" / "from 6 Jan", "until 3 Feb" / "stopped". */
export function seriesSpan(ser: SessionSeries, t: Messages, locale: Locale, tz: string): string {
  const day = { day: "numeric", month: "short" } as const;
  const parts = [
    ser.starts_on <= today(tz) ? t.series.since(fmtDate(ser.starts_on, locale, day)) : t.series.from(fmtDate(ser.starts_on, locale, day)),
  ];
  if (ser.ends_on) parts.push(t.series.until(fmtDate(ser.ends_on, locale, day)));
  return parts.join(" · ");
}

/** A series is over when its last date has passed (or it was replaced before it began). */
export function seriesIsOver(ser: SessionSeries, tz: string): boolean {
  return !!ser.ends_on && (ser.ends_on < today(tz) || ser.ends_on < ser.starts_on);
}

export async function CoverageHint({ coverage, className }: { coverage: Coverage; className?: string }) {
  const { t, locale } = await getI18n();
  const { total, covered, lastCoveredDay } = coverage;
  if (!total) return null;
  const tone = covered === total ? "text-muted-foreground" : "text-amber-700 dark:text-amber-400";
  const text =
    covered === total
      ? t.series.coverAll(total)
      : covered === 0
        ? t.series.coverNone(total)
        : t.series.coverSome(covered, total, fmtDate(lastCoveredDay!, locale, { day: "numeric", month: "short" }));
  return <p className={cn("text-sm", tone, className)}>{text}</p>;
}

export function RepeatIcon({ className }: { className?: string }) {
  return <Repeat className={cn("inline size-3.5 shrink-0 text-muted-foreground", className)} aria-hidden />;
}
