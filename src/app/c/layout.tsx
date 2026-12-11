import { requireClient } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { BottomNav } from "@/components/bottom-nav";

// Client portal: everything under /c needs an accepted invite.
export default async function ClientLayout({ children }: LayoutProps<"/c">) {
  await requireClient();
  const { t } = await getI18n();
  return (
    <div className="mx-auto min-h-dvh max-w-xl px-4 pb-28">
      {children}
      <BottomNav
        items={[
          { href: "/c", label: t.nav.schedule, icon: "home", exact: true },
          { href: "/c/book", label: t.nav.book, icon: "book" },
          { href: "/c/training", label: t.nav.training, icon: "training" },
          { href: "/c/membership", label: t.nav.membership, icon: "membership" },
          { href: "/c/profile", label: t.nav.profile, icon: "profile" },
        ]}
      />
    </div>
  );
}
