import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { BottomNav } from "@/components/bottom-nav";

// Trainer workspace: everything under /t needs a trainer account.
export default async function TrainerLayout({ children }: LayoutProps<"/t">) {
  const { supabase, trainer } = await requireTrainer();
  await supabase.rpc("expire_my_stale_requests");
  const { count } = await supabase
    .from("booking_requests")
    .select("id", { count: "exact", head: true })
    .eq("trainer_id", trainer.id)
    .eq("status", "pending");
  const { t } = await getI18n();

  return (
    <div className="mx-auto min-h-dvh max-w-xl px-4 pb-28">
      {children}
      <BottomNav
        items={[
          { href: "/t", label: t.nav.today, icon: "home", exact: true },
          { href: "/t/calendar", label: t.nav.calendar, icon: "calendar" },
          { href: "/t/clients", label: t.nav.clients, icon: "clients" },
          { href: "/t/requests", label: t.nav.requests, icon: "requests", badge: count ?? 0 },
          { href: "/t/settings", label: t.nav.settings, icon: "settings" },
        ]}
      />
    </div>
  );
}
