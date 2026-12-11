"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { Check, Minus, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n/client";
import type { PickerGroup } from "@/lib/training";
import type { ExerciseKind } from "@/lib/types";
import { addLogExercise, addLogSet, deleteLogSet, removeLogEntry, removeWorkoutLog, saveLogSet } from "@/app/t/training-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ExercisePicker } from "@/components/training/exercise-picker";
import { cn } from "@/lib/utils";

export type LogSet = { id: string; set_no: number; weight_kg: number | null; reps: number | null; seconds: number | null; done: boolean };
export type LogEntry = { id: string; name: string; kind: ExerciseKind; target: string | null; last: string | null; note: string | null; sets: LogSet[] };

/**
 * The workout log of a session, filled in during the session. Every tap and
 * every changed number is saved at once; prefilled numbers are suggestions
 * until the set is ticked.
 */
export function WorkoutLog({ workoutId, entries, groups }: { workoutId: string; entries: LogEntry[]; groups: PickerGroup[] }) {
  const { t } = useI18n();
  const [done, setDone] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(entries.flatMap((e) => e.sets.map((s) => [s.id, s.done]))),
  );
  const all = entries.reduce((n, e) => n + e.sets.length, 0);
  const doneCount = entries.reduce((n, e) => n + e.sets.filter((s) => done[s.id] ?? s.done).length, 0);

  return (
    <div className="grid gap-3">
      {all ? (
        <div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(doneCount / all) * 100}%` }} />
          </div>
          <div className="mt-1 text-xs text-muted-foreground">{t.training.setsDone(doneCount, all)}</div>
        </div>
      ) : null}

      {entries.length ? (
        <Card className="divide-y divide-border px-4">
          {entries.map((e) => (
            <EntryBlock key={e.id} entry={e} onDone={(id, v) => setDone((d) => ({ ...d, [id]: v }))} />
          ))}
        </Card>
      ) : null}

      <details className="rounded-2xl border border-dashed border-border p-3" open={!entries.length}>
        <summary className="cursor-pointer text-sm font-medium text-primary">
          <Plus className="mr-1 inline size-4" />
          {t.training.addExercise}
        </summary>
        <ActionForm action={addLogExercise} resetOnSuccess className="mt-3 gap-3">
          <input type="hidden" name="session_workout_id" value={workoutId} />
          <ExercisePicker groups={groups} idPrefix="log-add" />
          <SubmitButton variant="secondary">{t.training.addExercise}</SubmitButton>
        </ActionForm>
      </details>

      {entries.length ? <p className="text-xs text-muted-foreground">{t.training.logHint}</p> : null}

      <details>
        <summary className="cursor-pointer text-xs text-muted-foreground">{t.training.removeWorkout}</summary>
        <ActionForm action={removeWorkoutLog} className="mt-2 gap-2">
          <input type="hidden" name="id" value={workoutId} />
          <p className="text-xs text-muted-foreground">{t.training.removeWorkoutHint}</p>
          <SubmitButton size="sm" variant="outline" className="text-destructive">
            <Trash2 /> {t.training.removeWorkout}
          </SubmitButton>
        </ActionForm>
      </details>
    </div>
  );
}

function EntryBlock({ entry, onDone }: { entry: LogEntry; onDone: (id: string, done: boolean) => void }) {
  const { t } = useI18n();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      const r = await fn();
      if (r.error) toast.error(r.error);
    });
  const last = entry.sets.at(-1);
  const hint = [entry.target ? t.training.planTarget(entry.target) : null, entry.last ? t.training.lastTime(entry.last) : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className={cn("py-3", pending && "opacity-60")}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="font-semibold">{entry.name}</div>
          {hint ? <div className="text-xs tabular-nums text-muted-foreground">{hint}</div> : null}
          {entry.note ? <div className="text-xs text-muted-foreground">{entry.note}</div> : null}
        </div>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-8 text-muted-foreground"
          aria-label={t.training.remove}
          onClick={() => {
            if (confirm(`${t.training.remove}: ${entry.name}?`)) run(() => removeLogEntry(entry.id));
          }}
        >
          <Trash2 />
        </Button>
      </div>
      {entry.sets.length ? (
        <table className="mt-2 w-full text-center text-sm">
          <thead>
            <tr className="text-[11px] uppercase text-muted-foreground">
              <th className="w-10 py-1 font-medium">{t.training.setCol}</th>
              {entry.kind === "weight_reps" ? <th className="py-1 font-medium">{t.training.kgCol}</th> : null}
              {entry.kind === "time" ? (
                <th className="py-1 font-medium">{t.training.secCol}</th>
              ) : (
                <th className="py-1 font-medium">{t.training.repsCol}</th>
              )}
              <th className="w-12 py-1" />
            </tr>
          </thead>
          <tbody>
            {entry.sets.map((s) => (
              <SetRow key={s.id} set={s} kind={entry.kind} onDone={onDone} />
            ))}
          </tbody>
        </table>
      ) : null}
      <div className="mt-1 flex gap-1">
        <Button type="button" size="sm" variant="ghost" className="text-primary" disabled={pending} onClick={() => run(() => addLogSet(entry.id))}>
          <Plus /> {t.training.addSet}
        </Button>
        {last ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="text-muted-foreground"
            disabled={pending}
            onClick={() => run(() => deleteLogSet(last.id))}
            aria-label={t.training.deleteSet}
          >
            <Minus /> {t.training.deleteSet}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

const parse = (v: string) => {
  const n = Number(v.trim().replace(",", "."));
  return v.trim() === "" || !Number.isFinite(n) ? null : n;
};

function SetRow({ set, kind, onDone }: { set: LogSet; kind: ExerciseKind; onDone: (id: string, done: boolean) => void }) {
  const { t } = useI18n();
  const [weight, setWeight] = useState(set.weight_kg == null ? "" : String(set.weight_kg));
  const [reps, setReps] = useState(set.reps == null ? "" : String(set.reps));
  const [seconds, setSeconds] = useState(set.seconds == null ? "" : String(set.seconds));
  const [done, setDoneState] = useState(set.done);
  const [saved, setSaved] = useState(() => JSON.stringify([weight, reps, seconds, done]));
  const [error, setError] = useState(false);
  const current = useMemo(() => JSON.stringify([weight, reps, seconds, done]), [weight, reps, seconds, done]);

  // Saves run one after another, so a blur and a tap right after it land in order.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const lastSent = useRef(saved);
  function save(nextDone = done) {
    const key = JSON.stringify([weight, reps, seconds, nextDone]);
    if (key === lastSent.current) return;
    lastSent.current = key;
    const values = { id: set.id, weight_kg: parse(weight), reps: parse(reps), seconds: parse(seconds), done: nextDone };
    queue.current = queue.current.then(async () => {
      const r = await saveLogSet(values).catch(() => ({ error: "network" }));
      if (r.error) {
        lastSent.current = "";
        setError(true);
        toast.error(t.training.saveFailed);
      } else {
        setError(false);
        setSaved(key);
      }
    });
  }

  const input = (value: string, set_: (v: string) => void, label: string, decimal: boolean) => (
    <input
      value={value}
      onChange={(e) => set_(e.target.value)}
      onBlur={() => save()}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
      inputMode={decimal ? "decimal" : "numeric"}
      aria-label={label}
      className={cn(
        "h-10 w-full max-w-24 rounded-xl border border-input bg-background px-2 text-center text-base tabular-nums outline-none focus:ring-2 focus:ring-ring",
        !done && "text-muted-foreground",
      )}
    />
  );

  return (
    <tr className={cn(error && "bg-red-50 dark:bg-red-950/30")} data-unsaved={current !== saved || undefined}>
      <td className="py-1 text-muted-foreground tabular-nums">{set.set_no}</td>
      {kind === "weight_reps" ? <td className="px-1 py-1">{input(weight, setWeight, `${t.training.setCol} ${set.set_no}: ${t.training.kgCol}`, true)}</td> : null}
      {kind === "time" ? (
        <td className="px-1 py-1">{input(seconds, setSeconds, `${t.training.setCol} ${set.set_no}: ${t.training.secCol}`, false)}</td>
      ) : (
        <td className="px-1 py-1">{input(reps, setReps, `${t.training.setCol} ${set.set_no}: ${t.training.repsCol}`, false)}</td>
      )}
      <td className="py-1">
        <button
          type="button"
          aria-pressed={done}
          aria-label={t.training.markDone}
          onClick={() => {
            const next = !done;
            setDoneState(next);
            onDone(set.id, next);
            save(next);
          }}
          className={cn(
            "inline-flex size-10 items-center justify-center rounded-xl border-2 transition-colors",
            done ? "border-primary bg-primary text-primary-foreground" : "border-input text-transparent hover:text-muted-foreground",
          )}
        >
          <Check className="size-5" strokeWidth={3} />
        </button>
      </td>
    </tr>
  );
}
