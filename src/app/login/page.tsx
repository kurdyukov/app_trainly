import type { Metadata } from "next";
import { safeNext } from "@/lib/origin";
import { Logo } from "@/components/logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { getI18n } from "@/lib/i18n/server";
import { LoginForm } from "./login-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.auth.signInTitle };
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  return (
    <main className="pt-safe mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 px-5 py-10">
      <Logo />
      <LoginForm next={safeNext(sp.next)} initialMode={sp.mode === "signup" ? "signup" : "signin"} />
      <LanguageSwitcher />
    </main>
  );
}
