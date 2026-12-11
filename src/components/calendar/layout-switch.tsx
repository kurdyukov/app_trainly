"use client";

import { useEffect } from "react";
import Link from "next/link";
import { CalendarRange, List } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";
import { CAL_LAYOUT_COOKIE, CAL_VIEW_COOKIE, type CalLayout, type CalView } from "@/lib/calendar";
import { cn } from "@/lib/utils";

const YEAR = 60 * 60 * 24 * 365;

/** Remembers the layout (and grid view) the trainer last used, on this device. */
export function RememberCalendar({ layout, view }: { layout: CalLayout; view?: CalView }) {
  useEffect(() => {
    document.cookie = `${CAL_LAYOUT_COOKIE}=${layout}; path=/; max-age=${YEAR}; samesite=lax`;
    if (view) document.cookie = `${CAL_VIEW_COOKIE}=${view}; path=/; max-age=${YEAR}; samesite=lax`;
  }, [layout, view]);
  return null;
}

/** "List | Grid" switch between the two calendar layouts. */
export function LayoutSwitch({ current, date, compact = false, className }: {
  current: CalLayout;
  date: string;
  /** Icons only on a phone. */
  compact?: boolean;
  className?: string;
}) {
  const { t } = useI18n();
  const items = [
    { layout: "list" as const, label: t.calendar.layoutList, icon: List, href: `/t/calendar?layout=list&week=${date}` },
    { layout: "grid" as const, label: t.calendar.layoutGrid, icon: CalendarRange, href: `/t/calendar?layout=grid&date=${date}` },
  ];
  return (
    <div role="group" aria-label={t.calendar.layout} className={cn("inline-flex rounded-xl bg-muted p-0.5 text-xs font-medium", className)}>
      {items.map(({ layout, label, icon: Icon, href }) => (
        <Link
          key={layout}
          href={href}
          aria-current={current === layout ? "page" : undefined}
          aria-label={label}
          className={cn(
            "inline-flex items-center gap-1 rounded-[0.6rem] px-2.5 py-1.5 transition-colors",
            current === layout ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <Icon className="size-3.5" /> <span className={cn(compact && "hidden sm:inline")}>{label}</span>
        </Link>
      ))}
    </div>
  );
}
