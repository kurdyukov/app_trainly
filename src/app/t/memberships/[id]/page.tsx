import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmtMoney } from "@/lib/money";
import { fmtDate, fmtDateTime, fmtDayOfInstant } from "@/lib/time";
import { PageHeader, Section } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { MembershipCard } from "@/components/membership-card";
import { ChargeStateBadge } from "@/components/money";
import { ToastOnLoad } from "@/components/toast-on-load";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { adjustMembership, cancelMembership, changeMembershipExpiry } from "../../actions";

const DATE_OPTS: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

// One membership: balance, full history from the ledger, and corrections.
export default async function MembershipPage({ params, searchParams }: PageProps<"/t/memberships/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, trainer } = await requireTrainer();
  const { t, locale } = await getI18n();
  const m = t.membership;
  const tz = trainer.timezone;

  const [{ data: pkg }, { data: rows }, { data: charge }] = await Promise.all([
    supabase.from("client_package_balances").select("*").eq("id", id).maybeSingle(),
    supabase.from("package_transactions").select("*, session:training_sessions(id, starts_at)")
      .eq("client_package_id", id).order("created_at", { ascending: false }),
    supabase.from("money_charge_status").select("amount, currency, paid_amount, state").eq("client_package_id", id).maybeSingle(),
  ]);
  if (!pkg) notFound();
  const { data: client } = await supabase.from("clients").select("id, full_name").eq("id", pkg.client_id).maybeSingle();
  const cancelled = pkg.state === "cancelled";
  const date = (d: string | null) => (d ? fmtDate(d, locale, DATE_OPTS) : m.never);

  return (
    <>
      <ToastOnLoad message={sp.ok as string | undefined} />
      <PageHeader title={pkg.name} subtitle={client?.full_name} backHref={client ? `/t/clients/${client.id}` : "/t/clients"} />

      <div className="mb-6 grid gap-2">
        <MembershipCard m={pkg} />
        <div className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-muted-foreground">
          <span>{m.startDate}: {date(pkg.purchased_on)}</span>
          {pkg.price != null ? <span>{m.price}: {fmtMoney(pkg.price, pkg.currency, locale)}</span> : null}
        </div>
        {charge ? (
          <Link href={`/t/clients/${pkg.client_id}/payments`} className="flex items-center gap-2 rounded-xl border border-border p-3 text-sm hover:bg-muted/50">
            <span className="flex-1">
              {t.payments.title}: {t.payments.paidOf(fmtMoney(charge.paid_amount, charge.currency, locale), fmtMoney(charge.amount, charge.currency, locale))}
            </span>
            <ChargeStateBadge state={charge.state} />
          </Link>
        ) : null}
        {pkg.note ? <div className="rounded-xl bg-muted p-3 text-sm">{pkg.note}</div> : null}
      </div>

      <Section title={m.history}>
        <Card className="divide-y divide-border">
          {(rows ?? []).map((r) => (
            <div key={r.id} className="flex items-start gap-3 p-3 text-sm">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{m.kind[r.kind]}</div>
                {r.session ? (
                  <Link href={`/t/sessions/${r.session.id}`} className="text-xs text-primary">
                    {t.session.title}: {fmtDateTime(r.session.starts_at, tz, locale)}
                    {r.session_status && r.session_status !== "completed" ? ` · ${t.session.status[r.session_status]}` : ""}
                  </Link>
                ) : null}
                {r.kind === "expiry_change" ? (
                  <div className="text-xs text-muted-foreground">{m.expiryChange(date(r.previous_expires_on), date(r.new_expires_on))}</div>
                ) : null}
                {r.note ? <div className="text-xs text-muted-foreground">{r.note}</div> : null}
                <div className="text-xs text-muted-foreground">{fmtDayOfInstant(r.created_at, tz, locale)}</div>
              </div>
              {r.sessions_delta ? (
                <div className={`font-semibold tabular-nums ${r.sessions_delta > 0 ? "text-emerald-700 dark:text-emerald-400" : ""}`}>
                  {r.sessions_delta > 0 ? "+" : "−"}{Math.abs(r.sessions_delta)}
                </div>
              ) : null}
            </div>
          ))}
        </Card>
      </Section>

      {!cancelled ? (
        <>
          <Section title={m.adjust}>
            <Card className="p-4">
              <ActionForm action={adjustMembership} resetOnSuccess>
                <input type="hidden" name="id" value={pkg.id} />
                <p className="text-sm text-muted-foreground">{m.adjustHint}</p>
                <div className="grid grid-cols-3 gap-3">
                  <Field label={m.adjustSessions} htmlFor="sessions" className="content-end">
                    <Input id="sessions" name="sessions" type="number" inputMode="numeric" step={1} min={-1000} max={1000} required />
                  </Field>
                  <Field label={m.adjustNote} htmlFor="adj-note" className="col-span-2 content-end">
                    <Input id="adj-note" name="note" required />
                  </Field>
                </div>
                <SubmitButton variant="secondary">{m.adjustSave}</SubmitButton>
              </ActionForm>
            </Card>
          </Section>

          <Section title={m.changeExpiry}>
            <Card className="p-4">
              <ActionForm action={changeMembershipExpiry}>
                <input type="hidden" name="id" value={pkg.id} />
                <p className="text-sm text-muted-foreground">{m.changeExpiryHint}</p>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={m.expiryDate} htmlFor="expires_on" className="content-end">
                    <Input id="expires_on" name="expires_on" type="date" min={pkg.purchased_on} defaultValue={pkg.expires_on ?? ""} />
                  </Field>
                  <Field label={`${m.adjustNote} (${t.common.optional})`} htmlFor="exp-note" className="content-end">
                    <Input id="exp-note" name="note" />
                  </Field>
                </div>
                <SubmitButton variant="secondary">{t.common.save}</SubmitButton>
              </ActionForm>
            </Card>
          </Section>

          <Section title={m.cancelMembership}>
            <Card className="p-4">
              <ActionForm action={cancelMembership}>
                <input type="hidden" name="id" value={pkg.id} />
                <p className="text-sm text-muted-foreground">{m.cancelHint}</p>
                {charge ? <p className="text-sm text-muted-foreground">{m.cancelChargeHint}</p> : null}
                <Input name="note" placeholder={`${m.adjustNote} (${t.common.optional})`} />
                <SubmitButton variant="destructive">{m.cancelMembership}</SubmitButton>
              </ActionForm>
            </Card>
          </Section>
        </>
      ) : null}
    </>
  );
}
