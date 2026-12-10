import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { getI18n } from "@/lib/i18n/server";
import { addDays, fmtDate, fmtTime, localDate, today } from "@/lib/time";
import type { Trainer } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Empty } from "@/components/page-header";

/**
 * Day strip + free start times, read from get_available_slots. Clients never
 * see other clients or why a time is busy, only which start times are free.
 * Choosing a time adds ?at=<instant> to the address.
 */
export async function SlotPicker({
  supabase,
  trainer,
  baseHref,
  date,
  at,
  rescheduleSessionId,
}: {
  supabase: SupabaseClient<Database>;
  trainer: Pick<Trainer, "id" | "timezone" | "max_booking_horizon_days">;
  baseHref: string;
  date?: string;
  at?: string;
  rescheduleSessionId?: string;
}) {
  const { t, locale } = await getI18n();
  const tz = trainer.timezone;
  const first = today(tz);
  const last = addDays(first, trainer.max_booking_horizon_days);
  const selected = date && date >= first && date <= last ? date : first;
  // Show a week at a time, starting from the week the selected day falls in.
  const offset = Math.floor(daysBetween(first, selected) / 7) * 7;
  const stripStart = addDays(first, offset);
  const strip = Array.from({ length: 7 }, (_, i) => addDays(stripStart, i)).filter((d) => d <= last);

  const { data: slots, error } = await supabase.rpc("get_available_slots", {
    p_trainer_id: trainer.id,
    p_from: strip[0],
    p_to: strip[strip.length - 1],
    p_reschedule_session: rescheduleSessionId,
  });
  if (error) console.error("[slots]", error.message);
  const byDay = new Map<string, string[]>();
  for (const s of slots ?? []) {
    const d = localDate(s.starts_at, tz);
    byDay.set(d, [...(byDay.get(d) ?? []), s.starts_at]);
  }
  // Open the first day with free times if the chosen day has none.
  const day = date || byDay.has(selected) ? selected : (strip.find((d) => byDay.has(d)) ?? selected);
  const times = byDay.get(day) ?? [];
  const sep = baseHref.includes("?") ? "&" : "?";
  const href = (d: string, extra = "") => `${baseHref}${sep}date=${d}${extra}`;

  return (
    <div className="grid gap-5">
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{t.client.pickDay}</h2>
          <div className="flex gap-1">
            <NavArrow href={offset > 0 ? href(addDays(stripStart, -7)) : undefined} dir="left" />
            <NavArrow href={addDays(stripStart, 7) <= last ? href(addDays(stripStart, 7)) : undefined} dir="right" />
          </div>
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {strip.map((d) => {
            const has = byDay.has(d);
            const active = d === day;
            return (
              <Link
                key={d}
                href={href(d)}
                scroll={false}
                className={cn(
                  "flex flex-col items-center rounded-xl border py-2 text-xs",
                  active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card",
                  !has && !active && "opacity-40",
                )}
              >
                <span>{fmtDate(d, locale, { weekday: "short" })}</span>
                <span className="text-lg font-semibold tabular-nums">{Number(d.slice(8))}</span>
                <span className={cn("size-1.5 rounded-full", has ? (active ? "bg-primary-foreground" : "bg-primary") : "bg-transparent")} />
              </Link>
            );
          })}
        </div>
      </div>

      <div>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          {t.client.pickTime} · {fmtDate(day, locale, { weekday: "long", day: "numeric", month: "long" })}
        </h2>
        {times.length ? (
          <div className="grid grid-cols-4 gap-2">
            {times.map((s) => (
              <Link
                key={s}
                href={href(day, `&at=${encodeURIComponent(s)}`)}
                scroll={false}
                className={cn(
                  "rounded-xl border py-2.5 text-center text-sm font-medium tabular-nums",
                  at === s ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:border-primary",
                )}
              >
                {fmtTime(s, tz, locale)}
              </Link>
            ))}
          </div>
        ) : (
          <Empty>{t.client.noSlots}</Empty>
        )}
      </div>
    </div>
  );
}

function NavArrow({ href, dir }: { href?: string; dir: "left" | "right" }) {
  const Icon = dir === "left" ? ChevronLeft : ChevronRight;
  return href ? (
    <Link href={href} scroll={false} className="rounded-full p-1.5 hover:bg-muted"><Icon className="size-5" /></Link>
  ) : (
    <span className="p-1.5 opacity-30"><Icon className="size-5" /></span>
  );
}

function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}
