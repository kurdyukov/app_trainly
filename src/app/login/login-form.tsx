"use client";

import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n/client";
import type { ActionState } from "@/lib/types";
import { signIn, signUp } from "./actions";

export function LoginForm({ next, initialMode }: { next: string; initialMode: "signin" | "signup" }) {
  const { t } = useI18n();
  const [mode, setMode] = useState(initialMode);
  const [sent, setSent] = useState(false);
  const onDone = (s: ActionState) => setSent(!!s?.data?.checkEmail);

  if (sent) {
    return <p className="rounded-2xl bg-muted p-4 text-sm">{t.auth.checkEmail}</p>;
  }

  return (
    <div className="grid gap-5">
      <h1 className="text-2xl font-semibold tracking-tight">
        {mode === "signin" ? t.auth.signInTitle : t.auth.signUpTitle}
      </h1>
      <ActionForm key={mode} action={mode === "signin" ? signIn : signUp} onDone={onDone}>
        <input type="hidden" name="next" value={next} />
        {mode === "signup" ? (
          <Field label={t.auth.fullName} htmlFor="full_name">
            <Input id="full_name" name="full_name" autoComplete="name" required />
          </Field>
        ) : null}
        <Field label={t.auth.email} htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" inputMode="email" required />
        </Field>
        <Field label={t.auth.password} htmlFor="password" hint={mode === "signup" ? t.auth.passwordHint : undefined}>
          <Input
            id="password"
            name="password"
            type="password"
            minLength={mode === "signup" ? 8 : undefined}
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            required
          />
        </Field>
        <SubmitButton size="lg">{mode === "signin" ? t.auth.signIn : t.auth.signUp}</SubmitButton>
      </ActionForm>
      <p className="text-center text-sm text-muted-foreground">
        {mode === "signin" ? t.auth.noAccount : t.auth.haveAccount}{" "}
        <button
          type="button"
          className="font-medium text-primary underline-offset-4 hover:underline"
          onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
        >
          {mode === "signin" ? t.auth.signUp : t.auth.signIn}
        </button>
      </p>
    </div>
  );
}
