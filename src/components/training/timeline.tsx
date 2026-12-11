import Link from "next/link";
import { Trophy } from "lucide-react";
import { getI18n } from "@/lib/i18n/server";
import { fmtDayOfInstant, fmtTime } from "@/lib/time";
import { bestText, exerciseName, fmtNum, markRecords, setText } from "@/lib/training";
import type { LoggedWorkout } from "@/lib/training-data";
import type { Exercise, ExerciseProgress } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Empty } from "@/components/page-header";
import { SessionStatusBadge } from "@/components/status-badge";
import { cn } from "@/lib/utils";

/**
 * The client's training history: one card per logged session, newest first,
 * with each exercise's best result, the change since last time and records.
 */
export async function TrainingTimeline({
  logs,
  progress,
  exercises,
  tz,
  sessionHref,
  emptyText,
}: {
  logs: LoggedWorkout[];
  progress: ExerciseProgress[];
  exercises: Map<string, Exercise>;
  tz: string;
  /** Link each card to its session (trainer). */
  sessionHref?: (sessionId: string) => string;
  emptyText: string;
}) {
  const { t, locale } = await getI18n();
  if (!logs.length) return <Empty>{emptyText}</Empty>;
  const kindOf = (id: string) => exercises.get(id)?.kind ?? "weight_reps";
  const { records, delta } = markRecords(progress, kindOf);
  const byEntry = new Map(progress.map((p) => [p.entry_id, p]));

  return (
    <ol className="relative grid grid-cols-1 gap-3 pl-5 before:absolute before:top-2 before:bottom-2 before:left-[5px] before:w-0.5 before:bg-border">
      {logs.map((log) => {
        const skipped = log.status === "cancelled" || log.status === "no_show";
        const done = log.entries.map((e) => ({ e, p: byEntry.get(e.id) })).filter((x) => x.p);
        const setsDone = done.reduce((n, x) => n + (x.p?.sets_done ?? 0), 0);
        const recordCount = done.filter((x) => records.has(x.e.id)).length;
        const head = (
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <div className="text-xs text-muted-foreground">
                {fmtDayOfInstant(log.starts_at, tz, locale)} · {fmtTime(log.starts_at, tz, locale)}
              </div>
              <div className="font-semibold">{log.name ?? t.training.workout}</div>
            </div>
            {skipped ? <SessionStatusBadge status={log.status} /> : null}
            {recordCount ? (
              <Badge variant="success" title={t.training.recordHint}>
                <Trophy className="size-3" /> {recordCount}
              </Badge>
            ) : done.length ? (
              <span className="text-xs text-muted-foreground">{t.training.summary(done.length, setsDone)}</span>
            ) : null}
          </div>
        );
        return (
          <li key={log.id} className="relative min-w-0">
            <span
              className={cn(
                "absolute top-4 -left-5 size-3 rounded-full border-2 border-background",
                done.length ? "bg-primary" : "bg-muted-foreground/50",
              )}
            />
            <Card className="grid min-w-0 grid-cols-1 gap-2 p-3">
              {sessionHref ? <Link href={sessionHref(log.session_id)}>{head}</Link> : head}
              {done.length ? (
                <ul className="grid grid-cols-1 gap-1 text-sm">
                  {done.map(({ e, p }) => {
                    const ex = exercises.get(e.exercise_id);
                    const kind = ex?.kind ?? "weight_reps";
                    const d = delta.get(e.id);
                    const doneSets = e.sets.filter((s) => s.done);
                    const sameReps = doneSets.every((s) => s.reps === doneSets[0]?.reps);
                    // "4 × 8", or "8/8/7" when the reps differ; time sets: "3 ×".
                    const shape =
                      kind === "time"
                        ? `${doneSets.length} ×`
                        : sameReps && doneSets[0]?.reps != null
                          ? `${doneSets.length} × ${doneSets[0].reps}`
                          : doneSets.map((s) => s.reps ?? "–").join("/");
                    return (
                      <li key={e.id} className="flex min-w-0 items-baseline gap-2">
                        <span className="flex min-w-0 flex-1 items-center gap-1">
                          <span className="truncate">{exerciseName(ex, locale)}</span>
                          {records.has(e.id) ? <Trophy className="size-3.5 shrink-0 text-amber-500" aria-label={t.training.recordHint} /> : null}
                        </span>
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground" title={doneSets.map((s) => setText(s, kind, t, locale)).join(", ")}>
                          {shape}
                        </span>
                        <span className="w-16 shrink-0 text-right font-semibold tabular-nums">{bestText(p!, kind, t, locale)}</span>
                        <span
                          className={cn(
                            "w-10 shrink-0 text-right text-xs tabular-nums",
                            d && d > 0 ? "text-emerald-600 dark:text-emerald-400" : d && d < 0 ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground",
                          )}
                        >
                          {d == null ? "" : d === 0 ? "=" : `${d > 0 ? "+" : "−"}${fmtNum(Math.abs(d), locale)}`}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </Card>
          </li>
        );
      })}
    </ol>
  );
}
