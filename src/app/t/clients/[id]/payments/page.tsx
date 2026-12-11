import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmtMoney } from "@/lib/money";
import { fmtDate, today } from "@/lib/time";
import { PageHeader, Section, Empty } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { BalanceCard, ChargeStateBadge, ledgerLabel } from "@/components/money";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { addCharge, recordPayment, voidMoneyEntry } from "../../../actions";

const DATE_OPTS: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

// One client's money: balance, record a payment, add a charge, full history.
export default async function ClientPaymentsPage({ params }: PageProps<"/t/clients/[id]/payments">) {
  const { id } = await params;
  const { supabase, trainer } = await requireTrainer();
  const { t, locale } = await getI18n();
  const p = t.payments;
  const tz = trainer.timezone;

  const [{ data: client }, { data: balances }, { data: rows }, { data: charges }] = await Promise.all([
    supabase.from("clients").select("id, full_name").eq("id", id).maybeSingle(),
    supabase.from("client_money_balances").select("*").eq("client_id", id),
    supabase.from("money_transactions")
      .select("*, package:client_packages(name), session:training_sessions(id, starts_at)")
      .eq("client_id", id)
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase.from("money_charge_status").select("id, state, paid_amount").eq("client_id", id),
  ]);
  if (!client) notFound();
  const chargeState = new Map((charges ?? []).map((c) => [c.id, c]));
  const labels = await Promise.all((rows ?? []).map((r) => ledgerLabel(r, tz)));

  return (
    <>
      <PageHeader title={p.title} subtitle={client.full_name} backHref={`/t/clients/${client.id}`} />

      <div className="mb-6">
        <BalanceCard balances={balances ?? []} currency={trainer.currency} />
      </div>

      <Section title={p.recordPayment}>
        <Card className="p-4">
          <ActionForm action={recordPayment} resetOnSuccess>
            <input type="hidden" name="client_id" value={client.id} />
            <p className="text-sm text-muted-foreground">{p.recordPaymentHint}</p>
            <div className="grid grid-cols-2 gap-3">
              <Field label={p.amount(trainer.currency)} htmlFor="pay-amount" className="content-end">
                <Input id="pay-amount" name="amount" inputMode="decimal" required />
              </Field>
              <Field label={p.paidOn} htmlFor="paid_on" className="content-end">
                <Input id="paid_on" name="paid_on" type="date" defaultValue={today(tz)} required />
              </Field>
              <Field label={p.method} htmlFor="method" className="content-end">
                <NativeSelect id="method" name="method" defaultValue="cash">
                  {(["cash", "bank_transfer", "card", "other"] as const).map((m) => <option key={m} value={m}>{p.methods[m]}</option>)}
                </NativeSelect>
              </Field>
              <Field label={`${p.notePublic}`} htmlFor="pay-note" className="content-end">
                <Input id="pay-note" name="note" maxLength={1000} />
              </Field>
            </div>
            <SubmitButton>{p.recordPayment}</SubmitButton>
          </ActionForm>
        </Card>
      </Section>

      <Section title={p.addCharge}>
        <Card className="p-4">
          <ActionForm action={addCharge} resetOnSuccess>
            <input type="hidden" name="client_id" value={client.id} />
            <p className="text-sm text-muted-foreground">{p.addChargeHint}</p>
            <Field label={p.chargeFor} htmlFor="description">
              <Input id="description" name="description" maxLength={200} required />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={p.amount(trainer.currency)} htmlFor="charge-amount" className="content-end">
                <Input id="charge-amount" name="amount" inputMode="decimal" defaultValue={trainer.session_price ?? ""} required />
              </Field>
              <Field label={p.chargedOn} htmlFor="charged_on" className="content-end">
                <Input id="charged_on" name="charged_on" type="date" defaultValue={today(tz)} required />
              </Field>
            </div>
            <SubmitButton variant="secondary">{p.addCharge}</SubmitButton>
          </ActionForm>
        </Card>
      </Section>

      <Section title={p.history}>
        {rows?.length ? (
          <Card className="divide-y divide-border">
            {rows.map((r, i) => {
              const voided = !!r.voided_at;
              const status = chargeState.get(r.id);
              return (
                <div key={r.id} className="grid gap-1 p-3 text-sm">
                  <div className="flex items-start gap-3">
                    <div className={cn("min-w-0 flex-1", voided && "text-muted-foreground line-through")}>
                      <div className="font-medium">
                        {r.session ? <Link href={`/t/sessions/${r.session.id}`} className="hover:underline">{labels[i]}</Link> : labels[i]}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {fmtDate(r.occurred_on, locale, DATE_OPTS)}
                        {r.is_auto ? ` · ${p.auto}` : ""}
                      </div>
                      {r.note ? <div className="text-xs text-muted-foreground">{r.note}</div> : null}
                    </div>
                    <div className="grid justify-items-end gap-1">
                      <div className={cn("font-semibold tabular-nums", r.kind === "payment" && !voided && "text-emerald-700 dark:text-emerald-400", voided && "text-muted-foreground line-through")}>
                        {r.kind === "payment" ? "+" : "−"}{fmtMoney(r.amount, r.currency, locale)}
                      </div>
                      {voided ? <span className="text-xs text-muted-foreground">{p.voided}</span> : status ? <ChargeStateBadge state={status.state} /> : null}
                    </div>
                  </div>
                  {voided ? (
                    r.void_reason ? <div className="text-xs text-muted-foreground">{p.voided}: {r.void_reason}</div> : null
                  ) : (
                    <details>
                      <summary className="cursor-pointer text-xs text-muted-foreground">{r.kind === "charge" ? p.voidCharge : p.voidPayment}…</summary>
                      <ActionForm action={voidMoneyEntry} className="mt-2 gap-2">
                        <input type="hidden" name="id" value={r.id} />
                        <p className="text-xs text-muted-foreground">{p.voidHint}</p>
                        <Input name="reason" placeholder={p.voidReason} aria-label={p.voidReason} maxLength={500} />
                        <SubmitButton size="sm" variant="outline">{r.kind === "charge" ? p.voidCharge : p.voidPayment}</SubmitButton>
                      </ActionForm>
                    </details>
                  )}
                </div>
              );
            })}
          </Card>
        ) : (
          <Empty>{p.noEntries}</Empty>
        )}
      </Section>
    </>
  );
}
