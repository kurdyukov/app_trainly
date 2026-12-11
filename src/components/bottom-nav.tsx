"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, CalendarPlus, Dumbbell, Home, Inbox, Settings, Ticket, User, Users } from "lucide-react";
import { cn } from "@/lib/utils";

const ICONS = { home: Home, calendar: CalendarDays, clients: Users, requests: Inbox, settings: Settings, book: CalendarPlus, profile: User, membership: Ticket, training: Dumbbell };

export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; badge?: number; exact?: boolean };

/** Phone tab bar, fixed at the bottom above the iPhone home bar. */
export function BottomNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 backdrop-blur">
      <ul className="mx-auto flex max-w-xl">
        {items.map((item) => {
          const Icon = ICONS[item.icon];
          const active = item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/");
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                className={cn(
                  "relative flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium",
                  active ? "text-primary" : "text-muted-foreground",
                )}
              >
                <Icon className="size-6" strokeWidth={active ? 2.2 : 1.8} />
                {item.label}
                {item.badge ? (
                  <span className="absolute top-1 left-1/2 ml-2 min-w-5 rounded-full bg-red-500 px-1.5 text-center text-[11px] leading-5 text-white">
                    {item.badge}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
