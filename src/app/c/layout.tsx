import { requireClient } from "@/lib/auth";
import { getMessages } from "@/lib/i18n";
import { BottomNav } from "@/components/bottom-nav";

// Client portal: everything under /c needs an accepted invite.
export default async function ClientLayout({ children }: LayoutProps<"/c">) {
  await requireClient();
  const t = getMessages();
  return (
    <div className="mx-auto min-h-dvh max-w-xl px-4 pb-28">
      {children}
      <BottomNav
        items={[
          { href: "/c", label: t.nav.schedule, icon: "home", exact: true },
          { href: "/c/book", label: t.nav.book, icon: "book" },
          { href: "/c/profile", label: t.nav.profile, icon: "profile" },
        ]}
      />
    </div>
  );
}
