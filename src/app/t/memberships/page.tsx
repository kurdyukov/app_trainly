import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmtMoney } from "@/lib/money";
import type { PackageTemplate } from "@/lib/types";
import { PageHeader, Section, Empty } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { createTemplate, setTemplateActive, updateTemplate } from "../actions";

// Membership templates: what the trainer sells.
export default async function MembershipTemplatesPage() {
  const { supabase, trainer } = await requireTrainer();
  const { t, locale } = await getI18n();
  const m = t.membership;

  const { data } = await supabase.from("package_templates").select("*").eq("trainer_id", trainer.id).order("name");
  const active = (data ?? []).filter((x) => x.is_active);
  const archived = (data ?? []).filter((x) => !x.is_active);

  const summary = (x: PackageTemplate) =>
    [
      m.sessionsCount(x.session_count),
      x.validity_days ? m.validFor(x.validity_days) : m.noExpiry,
      x.price != null ? fmtMoney(x.price, x.currency, locale) : null,
    ].filter(Boolean).join(" · ");

  return (
    <>
      <PageHeader title={m.title} backHref="/t/settings" />

      <Section title={m.templates}>
        <p className="mb-3 text-sm text-muted-foreground">{m.templatesHint}</p>
        {active.length ? (
          <div className="grid gap-2">
            {active.map((x) => (
              <details key={x.id} className="group rounded-2xl border border-border bg-card">
                <summary className="flex cursor-pointer list-none items-center gap-3 p-4 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{x.name}</div>
                    <div className="text-xs text-muted-foreground">{summary(x)}</div>
                  </div>
                  <span className="text-xs font-medium text-primary group-open:hidden">{t.common.edit}</span>
                </summary>
                <div className="grid gap-3 border-t border-border p-4">
                  <ActionForm action={updateTemplate}>
                    <input type="hidden" name="id" value={x.id} />
                    <TemplateFields tpl={x} currency={trainer.currency} />
                    <SubmitButton>{t.common.save}</SubmitButton>
                  </ActionForm>
                  <ActionForm action={setTemplateActive}>
                    <input type="hidden" name="id" value={x.id} />
                    <input type="hidden" name="active" value="false" />
                    <SubmitButton variant="outline">{m.archive}</SubmitButton>
                  </ActionForm>
                </div>
              </details>
            ))}
          </div>
        ) : (
          <Empty>{m.noTemplates}</Empty>
        )}
      </Section>

      <Section title={m.newTemplate}>
        <Card className="p-4">
          <ActionForm action={createTemplate} resetOnSuccess>
            <TemplateFields currency={trainer.currency} />
            <SubmitButton>{m.createTemplate}</SubmitButton>
          </ActionForm>
        </Card>
      </Section>

      {archived.length ? (
        <Section title={m.showArchived}>
          <Card className="divide-y divide-border">
            {archived.map((x) => (
              <div key={x.id} className="flex items-center gap-3 p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-muted-foreground">{x.name}</div>
                  <div className="text-xs text-muted-foreground">{summary(x)}</div>
                </div>
                <Badge variant="secondary">{m.archived}</Badge>
                <ActionForm action={setTemplateActive} className="block">
                  <input type="hidden" name="id" value={x.id} />
                  <input type="hidden" name="active" value="true" />
                  <SubmitButton size="sm" variant="ghost">{m.restore}</SubmitButton>
                </ActionForm>
              </div>
            ))}
          </Card>
        </Section>
      ) : null}
    </>
  );
}

async function TemplateFields({ tpl, currency }: { tpl?: PackageTemplate; currency: string }) {
  const { t } = await getI18n();
  const m = t.membership;
  const p = tpl?.id ?? "new";
  return (
    <>
      <Field label={m.name} htmlFor={`name-${p}`}>
        <Input id={`name-${p}`} name="name" defaultValue={tpl?.name ?? ""} placeholder="10 × 60 min" required />
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label={m.sessions} htmlFor={`sc-${p}`} className="content-end">
          <Input id={`sc-${p}`} name="session_count" type="number" inputMode="numeric" min={1} max={1000} defaultValue={tpl?.session_count ?? 10} required />
        </Field>
        <Field label={m.validityDays} htmlFor={`vd-${p}`} className="content-end">
          <Input id={`vd-${p}`} name="validity_days" type="number" inputMode="numeric" min={1} max={3650} defaultValue={tpl ? (tpl.validity_days ?? "") : 90} />
        </Field>
        <Field label={`${m.price} (${currency})`} htmlFor={`pr-${p}`} className="content-end">
          <Input id={`pr-${p}`} name="price" inputMode="decimal" defaultValue={tpl?.price ?? ""} />
        </Field>
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">{m.validityHint}</p>
    </>
  );
}
