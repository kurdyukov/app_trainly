import { redirect } from "next/navigation";
import { getClientCard, getTrainer, requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Logo } from "@/components/logo";
import { SignOutButton } from "@/components/sign-out";
import { LanguageSwitcher } from "@/components/language-switcher";
import { createWorkspace } from "./actions";

export default async function OnboardingPage() {
  const { user } = await requireUser();
  if (await getTrainer()) redirect("/t");
  if (await getClientCard()) redirect("/c");
  const { t } = await getI18n();
  const name = (user.user_metadata?.full_name as string | undefined) ?? "";

  return (
    <main className="pt-safe mx-auto flex min-h-dvh max-w-sm flex-col gap-6 px-5 py-10">
      <Logo />
      <div className="grid gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{t.onboarding.title}</h1>
        <p className="text-sm text-muted-foreground">{t.onboarding.intro}</p>
      </div>
      <ActionForm action={createWorkspace}>
        <Field label={t.onboarding.displayName} htmlFor="display_name">
          <Input id="display_name" name="display_name" defaultValue={name} required />
        </Field>
        <Field label={`${t.onboarding.businessName} (${t.common.optional})`} htmlFor="business_name">
          <Input id="business_name" name="business_name" />
        </Field>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="default_hours" defaultChecked className="mt-0.5 size-5 accent-[var(--primary)]" />
          {t.onboarding.defaultHours}
        </label>
        <SubmitButton size="lg">{t.onboarding.create}</SubmitButton>
      </ActionForm>
      <p className="text-sm text-muted-foreground">{t.onboarding.clientHint}</p>
      <div className="mt-auto grid gap-3">
        <LanguageSwitcher />
        <SignOutButton />
      </div>
    </main>
  );
}
