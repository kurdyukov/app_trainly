import type { Metadata } from "next";
import { safeNext } from "@/lib/origin";
import { Logo } from "@/components/logo";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  return (
    <main className="pt-safe mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-8 px-5 py-10">
      <Logo />
      <LoginForm next={safeNext(sp.next)} initialMode={sp.mode === "signup" ? "signup" : "signin"} />
    </main>
  );
}
