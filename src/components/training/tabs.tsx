import Link from "next/link";
import { cn } from "@/lib/utils";

/** Segmented switch between sibling views, as links (works without JavaScript). */
export function Tabs({ items, active }: { items: { key: string; label: string; href: string }[]; active: string }) {
  return (
    <nav className="mb-4 flex rounded-xl border border-border bg-card p-1 text-sm">
      {items.map((i) => (
        <Link
          key={i.key}
          href={i.href}
          replace
          scroll={false}
          className={cn(
            "flex-1 rounded-lg px-3 py-1.5 text-center",
            i.key === active ? "bg-muted font-semibold text-foreground" : "text-muted-foreground",
          )}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
