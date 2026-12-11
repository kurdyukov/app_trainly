import Link from "next/link";
import { getI18n } from "@/lib/i18n/server";
import { fmtDate, localDate } from "@/lib/time";
import { exerciseName, fmtNum, markRecords, metricsFor, metricValue, type Metric } from "@/lib/training";
import type { Exercise, ExerciseProgress } from "@/lib/types";
import { Card } from "@/components/ui/card";
import { Empty, Section } from "@/components/page-header";
import { cn } from "@/lib/utils";

/**
 * Progress of one exercise over time: a line chart of the chosen measure,
 * best set, estimated 1-rep max and every session it was done in.
 */
export async function ProgressView({
  progress,
  exercises,
  exerciseId,
  metric,
  tz,
  href,
}: {
  progress: ExerciseProgress[];
  exercises: Map<string, Exercise>;
  exerciseId?: string;
  metric?: string;
  tz: string;
  href: (params: { ex: string; m?: Metric }) => string;
}) {
  const { t, locale } = await getI18n();
  if (!progress.length) return <Empty>{t.training.noProgress}</Empty>;

  // Exercises done most often first.
  const counts = new Map<string, number>();
  for (const p of progress) counts.set(p.exercise_id, (counts.get(p.exercise_id) ?? 0) + 1);
  const ids = [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)! || exerciseName(exercises.get(a), locale).localeCompare(exerciseName(exercises.get(b), locale)));
  const current = exerciseId && counts.has(exerciseId) ? exerciseId : ids[0];
  const ex = exercises.get(current);
  const kind = ex?.kind ?? "weight_reps";
  const metrics = metricsFor(kind);
  const m = (metrics as string[]).includes(metric ?? "") ? (metric as Metric) : metrics[0];

  const rows = progress.filter((p) => p.exercise_id === current).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const { records } = markRecords(rows, () => kind);
  const points = rows.map((r) => ({ at: r.starts_at, v: metricValue(r, m) ?? 0, record: records.has(r.entry_id) }));
  const first = points[0]?.v ?? 0;
  const last = points.at(-1)?.v ?? 0;
  const unit = m === "seconds" ? ` ${t.training.sec}` : m === "reps" ? "" : ` ${t.training.kg}`;
  const fmt = (v: number) => `${fmtNum(m === "volume" ? Math.round(v) : v, locale)}${unit}`;
  const change = last - first;

  const best = rows.reduce<ExerciseProgress | null>((b, r) => (!b || (r.max_weight ?? 0) > (b.max_weight ?? 0) ? r : b), null);
  const bestE1rm = Math.max(...rows.map((r) => Number(r.est_1rm ?? 0)));
  const bestReps = Math.max(...rows.map((r) => Number(r.max_reps ?? 0)));
  const bestSec = Math.max(...rows.map((r) => Number(r.max_seconds ?? 0)));

  return (
    <>
      <div className="-mx-4 mb-3 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {ids.map((id) => (
          <Link
            key={id}
            href={href({ ex: id })}
            replace
            scroll={false}
            className={cn(
              "shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-sm",
              id === current ? "bg-primary/15 font-medium text-primary" : "bg-muted text-muted-foreground",
            )}
          >
            {exerciseName(exercises.get(id), locale)}
          </Link>
        ))}
      </div>

      <Card className="grid gap-3 p-4">
        <div>
          <div className="text-xs text-muted-foreground">
            {exerciseName(ex, locale)} · {t.training.metricTitle[m]}
          </div>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-3xl font-bold tabular-nums">{fmt(last)}</span>
            {points.length > 1 && change !== 0 ? (
              <span className={cn("text-sm font-medium", change > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400")}>
                {t.training.change(`${change > 0 ? "+" : "−"}${fmt(Math.abs(change))}`)}
              </span>
            ) : null}
          </div>
        </div>
        {metrics.length > 1 ? (
          <div className="flex flex-wrap gap-1.5">
            {metrics.map((x) => (
              <Link
                key={x}
                href={href({ ex: current, m: x })}
                replace
                scroll={false}
                className={cn("rounded-full px-3 py-1 text-xs", x === m ? "bg-primary/15 font-medium text-primary" : "bg-muted text-muted-foreground")}
              >
                {t.training.metric[x]}
              </Link>
            ))}
          </div>
        ) : null}
        {points.length > 1 ? (
          <Chart points={points} label={(v) => fmt(v)} dateLabel={(at) => fmtDate(localDate(at, tz), locale, { day: "numeric", month: "short" })} />
        ) : (
          <p className="text-sm text-muted-foreground">{t.training.notEnough}</p>
        )}
        {m === "e1rm" ? <p className="text-xs text-muted-foreground">{t.training.e1rmHint}</p> : null}
      </Card>

      <div className="mt-3 mb-6 grid grid-cols-3 gap-2">
        {kind === "weight_reps" && best?.max_weight != null ? (
          <>
            <Stat label={t.training.bestSet} value={`${fmtNum(best.max_weight, locale)}×${best.reps_at_max ?? "?"}`} />
            <Stat label={t.training.est1rm} value={`${fmtNum(bestE1rm, locale)} ${t.training.kg}`} />
          </>
        ) : kind === "time" ? (
          <Stat label={t.training.bestSet} value={`${bestSec} ${t.training.sec}`} />
        ) : (
          <Stat label={t.training.bestSet} value={String(bestReps)} />
        )}
        <Stat label={t.training.sessions} value={String(rows.length)} />
      </div>

      <Section title={t.training.everyTime}>
        <Card className="divide-y divide-border px-4 py-1">
          {[...rows].reverse().map((r) => (
            <div key={r.entry_id} className="flex items-center gap-3 py-2 text-sm">
              <span className="w-20 shrink-0 text-muted-foreground">{fmtDate(localDate(r.starts_at, tz), locale, { day: "numeric", month: "short" })}</span>
              <span className="flex-1 text-muted-foreground">{t.training.setsCount(r.sets_done)}</span>
              <span className="font-semibold tabular-nums">
                {kind === "time" ? `${r.max_seconds ?? 0} ${t.training.sec}` : kind === "reps" || r.max_weight == null ? `${r.max_reps ?? 0}` : `${fmtNum(r.max_weight, locale)} ${t.training.kg} × ${r.reps_at_max ?? "?"}`}
              </span>
            </div>
          ))}
        </Card>
      </Section>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
    </Card>
  );
}

/** A small line chart: time on the x axis (to scale), the value on the y axis. */
function Chart({
  points,
  label,
  dateLabel,
}: {
  points: { at: string; v: number; record: boolean }[];
  label: (v: number) => string;
  dateLabel: (at: string) => string;
}) {
  const W = 320;
  const H = 170;
  const pad = { l: 8, r: 8, t: 22, b: 22 };
  const times = points.map((p) => new Date(p.at).getTime());
  const t0 = times[0];
  const t1 = times.at(-1)!;
  const values = points.map((p) => p.v);
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  if (hi === lo) {
    hi += 1;
    lo = Math.max(0, lo - 1);
  }
  const span = hi - lo;
  lo = Math.max(0, lo - span * 0.15);
  hi = hi + span * 0.15;
  const x = (tm: number) => pad.l + (t1 === t0 ? 0.5 : (tm - t0) / (t1 - t0)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(times[i]).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
  const area = `${path} L${x(t1).toFixed(1)},${H - pad.b} L${x(t0).toFixed(1)},${H - pad.b} Z`;
  const last = points.length - 1;
  const mid = Math.floor(last / 2);
  const ticks = [...new Set([0, mid, last])].filter((i) => i === 0 || i === last || (x(times[i]) - x(t0) > 60 && x(t1) - x(times[i]) > 60));
  const maxI = values.indexOf(Math.max(...values));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={points.map((p) => `${dateLabel(p.at)}: ${label(p.v)}`).join(", ")}>
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1={pad.l} x2={W - pad.r} y1={pad.t + f * (H - pad.t - pad.b)} y2={pad.t + f * (H - pad.t - pad.b)} className="stroke-border" strokeDasharray="2 4" />
      ))}
      <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} className="stroke-border" />
      <path d={area} className="fill-primary/10" />
      <path d={path} className="fill-none stroke-primary" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      {points.map((p, i) => (
        <circle key={i} cx={x(times[i])} cy={y(p.v)} r={p.record ? 4.5 : 3.5} className={p.record ? "fill-amber-500 stroke-card" : "fill-primary stroke-card"} strokeWidth={2} />
      ))}
      <text
        x={Math.min(Math.max(x(times[maxI]), pad.l + 30), W - pad.r - 30)}
        y={y(values[maxI]) - 9}
        textAnchor="middle"
        className="fill-foreground text-[11px] font-semibold"
      >
        {label(values[maxI])}
      </text>
      {ticks.map((i) => (
        <text
          key={i}
          x={x(times[i])}
          y={H - 6}
          textAnchor={i === 0 ? "start" : i === last ? "end" : "middle"}
          className="fill-muted-foreground text-[10px]"
        >
          {dateLabel(points[i].at)}
        </text>
      ))}
    </svg>
  );
}
