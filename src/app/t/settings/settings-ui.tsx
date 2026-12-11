import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { Input } from "@/components/ui/input";

/** A titled block of rows on the Settings menu, iOS-settings style. */
export function SettingsGroup({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="mb-6">
      {title ? <h2 className="mb-2 px-1 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2> : null}
      <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-xs">{children}</div>
    </section>
  );
}

/** One row that opens a settings sub-page, with the current value under its name. */
export function SettingsRow({ href, icon: Icon, label, value }: { href: string; icon: LucideIcon; label: string; value?: React.ReactNode }) {
  return (
    <Link href={href} className="flex min-h-14 items-center gap-3 px-4 py-3 text-sm hover:bg-muted/50 active:bg-muted">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon className="size-4.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{label}</span>
        {value ? <span className="block truncate text-muted-foreground">{value}</span> : null}
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

/** A number setting: the label on the left, a small input on the right. */
export function NumberField({ label, name, value, min, max, step = 1 }: { label: string; name: string; value: number; min: number; max: number; step?: number }) {
  return (
    <div className="flex items-center gap-3">
      <label htmlFor={name} className="flex-1 text-sm leading-snug">{label}</label>
      <Input id={name} name={name} type="number" inputMode="decimal" min={min} max={max} step={step} defaultValue={value} required className="w-20 shrink-0 text-right tabular-nums" />
    </div>
  );
}

/** A card with a small heading, for grouping fields inside one form. */
export function FieldGroup({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="mb-2 px-1 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2>
      <div className="grid gap-4 rounded-2xl border border-border bg-card p-4 shadow-xs">{children}</div>
      {hint ? <p className="mt-2 px-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
