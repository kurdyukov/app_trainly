import { getI18n } from "@/lib/i18n/server";
import { PageHeader } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { ClientFields } from "../client-fields";
import { createClientCard } from "../../actions";

export default async function NewClientPage() {
  const { t } = await getI18n();
  return (
    <>
      <PageHeader title={t.clients.new} backHref="/t/clients" />
      <ActionForm action={createClientCard}>
        <ClientFields />
        <SubmitButton size="lg">{t.clients.add}</SubmitButton>
      </ActionForm>
    </>
  );
}
