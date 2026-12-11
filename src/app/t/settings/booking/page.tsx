import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { PageHeader } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { updateBookingRules } from "../../actions";
import { FieldGroup, NumberField } from "../settings-ui";

export default async function BookingSettingsPage() {
  const { trainer } = await requireTrainer();
  const { t } = await getI18n();
  const s = t.settings;

  return (
    <>
      <PageHeader title={s.bookingAndCancel} backHref="/t/settings" />
      <ActionForm action={updateBookingRules} className="gap-6">
        <FieldGroup title={s.secApproval}>
          <Field label={s.bookingMode} htmlFor="booking_mode" hint={s.modeHint}>
            <NativeSelect id="booking_mode" name="booking_mode" defaultValue={trainer.booking_mode}>
              <option value="manual">{s.modeManual}</option>
              <option value="automatic">{s.modeAutomatic}</option>
            </NativeSelect>
          </Field>
          <NumberField label={s.holdHours} name="request_hold_hours" value={trainer.request_hold_hours} min={1} max={168} />
        </FieldGroup>

        <FieldGroup title={s.secTiming}>
          <NumberField label={s.sessionMinutes} name="default_session_minutes" value={trainer.default_session_minutes} min={10} max={480} step={5} />
          <NumberField label={s.slotInterval} name="slot_interval_minutes" value={trainer.slot_interval_minutes} min={5} max={240} step={5} />
          <NumberField label={s.bufferMinutes} name="buffer_minutes" value={trainer.buffer_minutes} min={0} max={240} step={5} />
        </FieldGroup>

        <FieldGroup title={s.secAhead}>
          <NumberField label={s.noticeHours} name="notice_hours" value={trainer.min_booking_notice_minutes / 60} min={0} max={336} step={0.5} />
          <NumberField label={s.horizonDays} name="max_booking_horizon_days" value={trainer.max_booking_horizon_days} min={1} max={365} />
        </FieldGroup>

        <FieldGroup title={s.cancellation} hint={s.cancellationHint}>
          <NumberField label={s.lateCancelHours} name="late_cancel_hours" value={trainer.late_cancel_hours} min={0} max={168} />
          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" name="late_cancel_deducts" defaultChecked={trainer.late_cancel_deducts} className="size-5 shrink-0 accent-primary" />
            {s.lateCancelDeducts}
          </label>
          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" name="no_show_deducts" defaultChecked={trainer.no_show_deducts} className="size-5 shrink-0 accent-primary" />
            {s.noShowDeducts}
          </label>
        </FieldGroup>

        <SubmitButton>{t.common.save}</SubmitButton>
      </ActionForm>
    </>
  );
}
