import { requireClient } from "@/lib/auth";
import { getMessages } from "@/lib/i18n";
import { PageHeader, Section } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SignOutButton } from "@/components/sign-out";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { updateMyName } from "../actions";

export default async function ProfilePage() {
  const { supabase, user, trainer } = await requireClient();
  const t = getMessages();
  const { data: profile } = await supabase.from("profiles").select("full_name").eq("user_id", user.id).maybeSingle();

  return (
    <>
      <PageHeader title={t.client.profileTitle} />
      <Section>
        <Card className="grid gap-1 p-4 text-sm">
          <div className="text-muted-foreground">{t.client.yourTrainer(trainer.display_name)}</div>
          {trainer.phone ? <a className="font-medium text-primary" href={`tel:${trainer.phone}`}>{trainer.phone}</a> : null}
          <div className="text-muted-foreground">{user.email}</div>
        </Card>
      </Section>
      <Section>
        <ActionForm action={updateMyName}>
          <Field label={t.client.name} htmlFor="full_name">
            <Input id="full_name" name="full_name" defaultValue={profile?.full_name ?? ""} required />
          </Field>
          <SubmitButton>{t.common.save}</SubmitButton>
        </ActionForm>
      </Section>
      <Section title={t.settings.installTitle}>
        <p className="mb-4 text-sm text-muted-foreground">{t.settings.installSteps}</p>
        <SignOutButton />
      </Section>
    </>
  );
}
