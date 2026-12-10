import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { getI18n } from "@/lib/i18n/server";

export async function PageHeader({
  title,
  backHref,
  action,
  subtitle,
}: {
  title: string;
  backHref?: string;
  action?: React.ReactNode;
  subtitle?: React.ReactNode;
}) {
  const { t } = await getI18n();
  return (
    <header className="pt-safe sticky top-0 z-10 -mx-4 mb-4 border-b border-border/60 bg-background/85 px-4 pb-3 backdrop-blur">
      <div className="flex min-h-10 items-center gap-2">
        {backHref ? (
          <Link href={backHref} className="-ml-2 rounded-full p-2 hover:bg-muted" aria-label={t.common.back}>
            <ChevronLeft className="size-5" />
          </Link>
        ) : null}
        <h1 className="flex-1 truncate text-xl font-semibold tracking-tight">{title}</h1>
        {action}
      </div>
      {subtitle ? <div className="mt-1 text-sm text-muted-foreground">{subtitle}</div> : null}
    </header>
  );
}

export function Section({
  title,
  action,
  children,
}: {
  title?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="mb-6">
      {title ? (
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-2xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}
