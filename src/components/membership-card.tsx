import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { getI18n } from "@/lib/i18n/server";
import { fmtDate } from "@/lib/time";
import type { MembershipBalance, MembershipState } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATE: Record<MembershipState, BadgeVariant> = {
  active: "success",
  upcoming: "default",
  used_up: "secondary",
  expired: "secondary",
  cancelled: "destructive",
};

export async function MembershipStateBadge({ state }: { state: MembershipState }) {
  return <Badge variant={STATE[state]}>{(await getI18n()).t.membership.state[state]}</Badge>;
}

const DATE_OPTS: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

/** One membership: name, state, sessions left with a bar, validity dates. */
export async function MembershipCard({ m, href }: { m: MembershipBalance; href?: string }) {
  const { t, locale } = await getI18n();
  const total = m.session_count + Math.max(m.sessions_adjusted, 0);
  const left = Math.max(m.sessions_left, 0);
  const live = m.state === "active" || m.state === "upcoming";
  const body = (
    <>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{m.name}</div>
          <div className="text-xs text-muted-foreground">
            {m.state === "upcoming" ? t.membership.from(fmtDate(m.purchased_on, locale, DATE_OPTS)) + " · " : null}
            {m.expires_on ? t.membership.until(fmtDate(m.expires_on, locale, DATE_OPTS)) : t.membership.noExpiry}
          </div>
        </div>
        <MembershipStateBadge state={m.state} />
        {href ? <ChevronRight className="size-4 self-center text-muted-foreground" /> : null}
      </div>
      <div className="flex items-baseline gap-2">
        <span className={cn("text-2xl font-semibold tabular-nums", !live && "text-muted-foreground")}>{left}</span>
        <span className="text-sm text-muted-foreground">{t.membership.ofTotal(total)}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className={cn("h-full rounded-full", live ? "bg-primary" : "bg-muted-foreground/40")}
          style={{ width: `${total ? Math.min(100, (left / total) * 100) : 0}%` }}
        />
      </div>
      <div className="flex gap-4 text-xs text-muted-foreground">
        <span>{t.membership.purchased}: {m.session_count}</span>
        <span>{t.membership.used}: {m.sessions_used}</span>
        {m.sessions_adjusted ? <span>{t.membership.adjusted}: {m.sessions_adjusted > 0 ? "+" : ""}{m.sessions_adjusted}</span> : null}
      </div>
      {m.state === "expired" && left > 0 ? (
        <div className="text-xs text-amber-700 dark:text-amber-400">{t.membership.expiredUnused(left)}</div>
      ) : null}
    </>
  );
  const cls = "grid gap-2 rounded-2xl border border-border bg-card p-4 text-sm";
  return href ? <Link href={href} className={cn(cls, "hover:bg-muted/50")}>{body}</Link> : <div className={cls}>{body}</div>;
}

/** Active and upcoming first, then by expiry. */
export function sortMemberships<T extends MembershipBalance>(list: T[]): T[] {
  const rank = (m: T) => (m.state === "active" ? 0 : m.state === "upcoming" ? 1 : 2);
  return [...list].sort(
    (a, b) => rank(a) - rank(b) || (a.expires_on ?? "9999").localeCompare(b.expires_on ?? "9999") || a.created_at.localeCompare(b.created_at),
  );
}
