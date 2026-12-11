import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { getI18n } from "@/lib/i18n/server";
import { fmtMoney } from "@/lib/money";
import { fmtDate, fmtDayOfInstant } from "@/lib/time";
import type { ChargeState, MoneyBalance } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATE: Record<ChargeState, BadgeVariant> = { paid: "success", partly_paid: "warning", unpaid: "destructive" };

export async function ChargeStateBadge({ state }: { state: ChargeState }) {
  return <Badge variant={STATE[state]}>{(await getI18n()).t.payments.state[state]}</Badge>;
}

const DATE_OPTS: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

/**
 * A client's balance in one line plus totals: "Owes 1 200 Kč", "All paid" or
 * "300 Kč paid in advance". `balances` are the client's rows of
 * client_money_balances (one per currency, normally just one).
 */
export async function BalanceCard({ balances, currency, href }: { balances: MoneyBalance[]; currency: string; href?: string }) {
  const { t, locale } = await getI18n();
  const p = t.payments;
  const rows = balances.length ? balances : [{ balance: 0, charged: 0, paid: 0, currency, last_payment_on: null } as MoneyBalance];
  const body = (
    <>
      {rows.map((b) => {
        const amount = fmtMoney(Math.abs(b.balance), b.currency, locale);
        return (
          <div key={b.currency} className="grid gap-1">
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "flex-1 text-2xl font-semibold tabular-nums",
                  b.balance > 0 ? "text-red-700 dark:text-red-400" : b.balance < 0 ? "text-emerald-700 dark:text-emerald-400" : "",
                )}
              >
                {b.balance > 0 ? p.owes(amount) : b.balance < 0 ? p.credit(amount) : p.settled}
              </span>
              {href ? <ChevronRight className="size-4 text-muted-foreground" /> : null}
            </div>
            {b.charged || b.paid ? (
              <div className="flex flex-wrap gap-x-4 text-xs text-muted-foreground">
                <span>{p.charged}: {fmtMoney(b.charged, b.currency, locale)}</span>
                <span>{p.paid}: {fmtMoney(b.paid, b.currency, locale)}</span>
                {b.last_payment_on ? <span>{p.lastPayment(fmtDate(b.last_payment_on, locale, DATE_OPTS))}</span> : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </>
  );
  const cls = "grid gap-3 rounded-2xl border border-border bg-card p-4 text-sm";
  return href ? <Link href={href} className={cn(cls, "hover:bg-muted/50")}>{body}</Link> : <div className={cls}>{body}</div>;
}

/** What a ledger row is for, in the reader's language. */
export type LedgerRow = {
  kind: "charge" | "payment";
  source: "membership" | "session" | "manual" | null;
  method: "cash" | "bank_transfer" | "card" | "other" | null;
  description: string | null;
  package: { name: string } | null;
  session: { starts_at: string } | null;
};

export async function ledgerLabel(r: LedgerRow, tz: string): Promise<string> {
  const { t, locale } = await getI18n();
  const p = t.payments;
  if (r.kind === "payment") return `${p.kind.payment} · ${r.method ? p.methods[r.method] : ""}`;
  if (r.source === "membership") return p.membershipCharge(r.package?.name ?? "");
  if (r.source === "session") {
    const base = r.session ? p.sessionCharge(fmtDayOfInstant(r.session.starts_at, tz, locale)) : p.sessionChargeShort;
    return r.description ? `${base} · ${r.description}` : base;
  }
  return r.description ?? p.kind.charge;
}
