import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getI18n } from "@/lib/i18n/server";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { buttonVariants } from "@/components/ui/button";
import { Logo } from "@/components/logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { acceptInvite } from "./actions";

// The link a trainer sends to a client. Works for new and existing accounts.
export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const { t } = await getI18n();
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const here = `/invite/${encodeURIComponent(token)}`;

  return (
    <main className="pt-safe mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-5 py-10">
      <Logo />
      <div className="grid gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{t.invite.title}</h1>
        <p className="text-muted-foreground">{t.invite.intro}</p>
      </div>
      {data.user ? (
        <ActionForm action={acceptInvite}>
          <p className="text-sm text-muted-foreground">{t.invite.acceptAs(data.user.email ?? "")}</p>
          <input type="hidden" name="token" value={token} />
          <SubmitButton size="lg">{t.invite.accept}</SubmitButton>
        </ActionForm>
      ) : (
        <div className="grid gap-3">
          <Link href={`/login?mode=signup&next=${encodeURIComponent(here)}`} className={buttonVariants({ size: "lg" })}>
            {t.invite.createAccount}
          </Link>
          <Link href={`/login?next=${encodeURIComponent(here)}`} className={buttonVariants({ variant: "outline", size: "lg" })}>
            {t.invite.signIn}
          </Link>
        </div>
      )}
      <LanguageSwitcher />
    </main>
  );
}
