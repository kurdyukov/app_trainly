"use client";

import { useState } from "react";
import { useI18n } from "@/lib/i18n/client";
import type { PickerGroup } from "@/lib/training";
import type { ExerciseKind } from "@/lib/types";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";

/**
 * Exercise select grouped by muscle group. With `targets`, also the target
 * fields that fit the exercise: sets with reps and weight, or with seconds.
 */
export function ExercisePicker({ groups, targets = false, idPrefix }: { groups: PickerGroup[]; targets?: boolean; idPrefix: string }) {
  const { t } = useI18n();
  const kinds = new Map(groups.flatMap((g) => g.options.map((o) => [o.id, o.kind] as const)));
  const [kind, setKind] = useState<ExerciseKind | null>(null);
  return (
    <>
      <Field label={t.training.exercise} htmlFor={`${idPrefix}-exercise`}>
        <NativeSelect
          id={`${idPrefix}-exercise`}
          name="exercise_id"
          required
          defaultValue=""
          onChange={(e) => setKind(kinds.get(e.target.value) ?? null)}
        >
          <option value="" disabled>
            {t.training.pickExercise}
          </option>
          {groups.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </optgroup>
          ))}
        </NativeSelect>
      </Field>
      {targets ? <TargetFields kind={kind ?? "weight_reps"} idPrefix={idPrefix} /> : null}
    </>
  );
}

/** Sets, reps, weight or seconds, and a cue: the targets of a plan exercise. */
export function TargetFields({
  kind,
  idPrefix,
  values,
}: {
  kind: ExerciseKind;
  idPrefix: string;
  values?: { target_sets: number; target_reps: number | null; target_weight: number | null; target_seconds: number | null; note: string | null };
}) {
  const { t } = useI18n();
  const id = (k: string) => `${idPrefix}-${k}`;
  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <Field label={t.training.sets} htmlFor={id("sets")}>
          <Input id={id("sets")} name="target_sets" type="number" inputMode="numeric" min={1} max={20} defaultValue={values?.target_sets ?? 3} required />
        </Field>
        {kind === "time" ? (
          <Field label={t.training.seconds} htmlFor={id("seconds")} className="col-span-2">
            <Input id={id("seconds")} name="target_seconds" type="number" inputMode="numeric" min={1} max={36000} defaultValue={values?.target_seconds ?? ""} />
          </Field>
        ) : (
          <>
            <Field label={t.training.reps} htmlFor={id("reps")}>
              <Input id={id("reps")} name="target_reps" type="number" inputMode="numeric" min={1} max={1000} defaultValue={values?.target_reps ?? ""} />
            </Field>
            {kind === "weight_reps" ? (
              <Field label={t.training.weight} htmlFor={id("weight")}>
                <Input id={id("weight")} name="target_weight" type="text" inputMode="decimal" defaultValue={values?.target_weight ?? ""} />
              </Field>
            ) : null}
          </>
        )}
      </div>
      <Field label={`${t.training.cue} (${t.common.optional})`} htmlFor={id("note")}>
        <Input id={id("note")} name="note" maxLength={300} placeholder={t.training.cuePlaceholder} defaultValue={values?.note ?? ""} />
      </Field>
    </>
  );
}
