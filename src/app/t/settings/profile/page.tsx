import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { PageHeader } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { updateProfile } from "../../actions";

export default async function ProfileSettingsPage() {
  const { trainer } = await requireTrainer();
  const { t } = await getI18n();
  const s = t.settings;

  return (
    <>
      <PageHeader title={s.profile} backHref="/t/settings" />
      <Card className="p-4">
        <ActionForm action={updateProfile}>
          <Field label={s.displayName} htmlFor="display_name"><Input id="display_name" name="display_name" defaultValue={trainer.display_name} required /></Field>
          <Field label={`${s.businessName} (${t.common.optional})`} htmlFor="business_name"><Input id="business_name" name="business_name" defaultValue={trainer.business_name ?? ""} /></Field>
          <Field label={`${s.phone} (${t.common.optional})`} htmlFor="tphone"><Input id="tphone" name="phone" type="tel" defaultValue={trainer.phone ?? ""} /></Field>
          <SubmitButton>{t.common.save}</SubmitButton>
        </ActionForm>
      </Card>
    </>
  );
}
