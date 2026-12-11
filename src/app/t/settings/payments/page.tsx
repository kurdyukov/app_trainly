import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { PageHeader } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { updatePaymentSettings } from "../../actions";

export default async function PaymentSettingsPage() {
  const { trainer } = await requireTrainer();
  const { t } = await getI18n();

  return (
    <>
      <PageHeader title={t.payments.settingsTitle} backHref="/t/settings" />
      <Card className="p-4">
        <ActionForm action={updatePaymentSettings}>
          <Field label={t.payments.sessionPrice(trainer.currency)} htmlFor="session_price" hint={t.payments.sessionPriceHint}>
            <Input id="session_price" name="session_price" inputMode="decimal" defaultValue={trainer.session_price ?? ""} />
          </Field>
          <SubmitButton>{t.common.save}</SubmitButton>
        </ActionForm>
      </Card>
    </>
  );
}
