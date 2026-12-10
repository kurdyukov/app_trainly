import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmtMoney } from "@/lib/money";
import { today } from "@/lib/time";
import { PageHeader, Empty } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { assignMembership } from "../../../../actions";

// Sell a membership to a client. Empty fields take the template's values.
export default async function NewMembershipPage({ params }: PageProps<"/t/clients/[id]/memberships/new">) {
  const { id } = await params;
  const { supabase, trainer } = await requireTrainer();
  const { t, locale } = await getI18n();
  const m = t.membership;

  const [{ data: client }, { data: templates }] = await Promise.all([
    supabase.from("clients").select("id, full_name").eq("id", id).maybeSingle(),
    supabase.from("package_templates").select("*").eq("trainer_id", trainer.id).eq("is_active", true).order("name"),
  ]);
  if (!client) notFound();

  return (
    <>
      <PageHeader title={m.assignTitle} subtitle={client.full_name} backHref={`/t/clients/${client.id}`} />
      {templates?.length ? (
        <Card className="p-4">
          <ActionForm action={assignMembership}>
            <input type="hidden" name="client_id" value={client.id} />
            <Field label={m.template} htmlFor="template_id">
              <NativeSelect id="template_id" name="template_id" required>
                {templates.map((x) => (
                  <option key={x.id} value={x.id}>
                    {[x.name, m.sessionsCount(x.session_count), x.validity_days ? m.validFor(x.validity_days) : m.noExpiry,
                      x.price != null ? fmtMoney(x.price, x.currency, locale) : null].filter(Boolean).join(" · ")}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={m.startDate} htmlFor="purchased_on" className="content-end">
                <Input id="purchased_on" name="purchased_on" type="date" defaultValue={today(trainer.timezone)} required />
              </Field>
              <Field label={`${m.expiryDate} (${t.common.optional})`} htmlFor="expires_on" className="content-end">
                <Input id="expires_on" name="expires_on" type="date" />
              </Field>
              <Field label={`${m.sessions} (${t.common.optional})`} htmlFor="session_count" className="content-end">
                <Input id="session_count" name="session_count" type="number" inputMode="numeric" min={1} max={1000} />
              </Field>
              <Field label={`${m.price}, ${trainer.currency} (${t.common.optional})`} htmlFor="price" className="content-end">
                <Input id="price" name="price" inputMode="decimal" />
              </Field>
            </div>
            <p className="-mt-2 text-xs text-muted-foreground">{m.expiryHint}</p>
            <Field label={`${m.note} (${t.common.optional})`} htmlFor="note">
              <Textarea id="note" name="note" rows={2} />
            </Field>
            <SubmitButton>{m.assign}</SubmitButton>
          </ActionForm>
        </Card>
      ) : (
        <div className="grid gap-3">
          <Empty>{m.needTemplate}</Empty>
          <Link href="/t/memberships" className={buttonVariants({ variant: "secondary" })}>{t.settings.membershipsLink}</Link>
        </div>
      )}
    </>
  );
}
