import Link from "next/link";
import { ChevronRight, Repeat } from "lucide-react";
import { SessionStatusBadge } from "@/components/status-badge";
import { getI18n } from "@/lib/i18n/server";
import { fmtDayOfInstant, fmtTimeRange } from "@/lib/time";
import type { SessionStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

export async function SessionRow({
  href,
  startsAt,
  endsAt,
  tz,
  title,
  status,
  showDay = false,
  extra,
  repeat = false,
}: {
  href?: string;
  startsAt: string;
  endsAt: string;
  tz: string;
  title: string;
  status?: SessionStatus;
  showDay?: boolean;
  extra?: React.ReactNode;
  /** Part of a permanent session: shows a small repeat icon. */
  repeat?: boolean;
}) {
  const { locale } = await getI18n();
  const body = (
    <>
      <div className="w-24 shrink-0 tabular-nums">
        {showDay ? <div className="text-xs text-muted-foreground">{fmtDayOfInstant(startsAt, tz, locale)}</div> : null}
        <div className="font-medium">{fmtTimeRange(startsAt, endsAt, tz, locale)}</div>
      </div>
      <div className={cn("min-w-0 flex-1", status === "cancelled" && "line-through opacity-60")}>
        <div className="flex items-center gap-1.5">
          <span className="truncate font-medium">{title}</span>
          {repeat ? <Repeat className="size-3.5 shrink-0 text-muted-foreground" aria-hidden /> : null}
        </div>
        {extra ? <div className="text-xs text-muted-foreground">{extra}</div> : null}
      </div>
      {status && status !== "confirmed" ? <SessionStatusBadge status={status} /> : null}
      {href ? <ChevronRight className="size-4 text-muted-foreground" /> : null}
    </>
  );
  const cls = "flex items-center gap-3 rounded-2xl border border-border bg-card p-3 text-sm";
  return href ? (
    <Link href={href} className={cn(cls, "hover:bg-muted/50")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
