import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { getI18n } from "@/lib/i18n/server";
import type { Client } from "@/lib/types";

export async function ClientFields({ client }: { client?: Client }) {
  const { t } = await getI18n();
  return (
    <>
      <Field label={t.clients.fullName} htmlFor="full_name">
        <Input id="full_name" name="full_name" defaultValue={client?.full_name} autoComplete="off" required />
      </Field>
      <Field label={`${t.clients.phone} (${t.common.optional})`} htmlFor="phone">
        <Input id="phone" name="phone" type="tel" inputMode="tel" defaultValue={client?.phone ?? ""} autoComplete="off" />
      </Field>
      <Field label={`${t.clients.email} (${t.common.optional})`} htmlFor="email">
        <Input id="email" name="email" type="email" inputMode="email" defaultValue={client?.email ?? ""} autoComplete="off" />
      </Field>
    </>
  );
}
