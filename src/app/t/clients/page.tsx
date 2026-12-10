import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { PageHeader, Empty } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { accountState } from "@/lib/client-state";

export default async function ClientsPage({ searchParams }: PageProps<"/t/clients">) {
  const { supabase, trainer } = await requireTrainer();
  const { t } = await getI18n();
  const showInactive = (await searchParams).inactive === "1";
  let query = supabase.from("clients").select("*").eq("trainer_id", trainer.id).order("full_name");
  if (!showInactive) query = query.eq("status", "active");
  const { data: clients } = await query;

  return (
    <>
      <PageHeader
        title={t.clients.title}
        action={<Link href="/t/clients/new" className={buttonVariants({ size: "sm" })}><Plus /> {t.clients.add}</Link>}
      />
      {clients?.length ? (
        <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {clients.map((c) => {
            const state = accountState(c);
            return (
              <Link key={c.id} href={`/t/clients/${c.id}`} className="flex items-center gap-3 p-3 hover:bg-muted/50">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-sm font-semibold">
                  {c.full_name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{c.full_name}</div>
                  <div className="truncate text-xs text-muted-foreground">{c.phone || c.email}</div>
                </div>
                {c.status === "inactive" ? (
                  <Badge variant="secondary">{t.clients.inactive}</Badge>
                ) : (
                  <Badge variant={state === "joined" ? "success" : state === "invited" ? "warning" : "secondary"}>
                    {t.clients.account[state]}
                  </Badge>
                )}
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            );
          })}
        </div>
      ) : (
        <Empty>{t.clients.empty}</Empty>
      )}
      <div className="mt-4 text-center">
        <Link href={showInactive ? "/t/clients" : "/t/clients?inactive=1"} className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          {showInactive ? t.clients.active : t.clients.showInactive}
        </Link>
      </div>
    </>
  );
}
