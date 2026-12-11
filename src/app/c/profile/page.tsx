import { requireClient } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { PageHeader, Section } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SignOutButton } from "@/components/sign-out";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { ClientInfoFields, ClientStats, sessionsDoneQuery } from "@/components/client-info";
import { CalendarFeed } from "@/components/calendar-feed";
import { siteOrigin } from "@/lib/origin";
import { resetMyCalendarFeed, updateMyInfo, updateMyName } from "../actions";

export default async function ProfilePage() {
  const { supabase, user, trainer, client } = await requireClient();
  const { t } = await getI18n();
  const [{ data: profile }, { data: feed }, { count: sessionsDone }] = await Promise.all([
    supabase.from("profiles").select("full_name").eq("user_id", user.id).maybeSingle(),
    supabase.from("calendar_feeds").select("token").eq("client_id", client.id).maybeSingle(),
    sessionsDoneQuery(supabase, client.id, new Date().toISOString()),
  ]);
  const feedUrl = feed ? `${await siteOrigin()}/cal/${feed.token}.ics` : null;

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
      <Section title={t.client.aboutMe}>
        <p className="mb-3 text-sm text-muted-foreground">{t.client.aboutMeHint}</p>
        <div className="mb-4">
          <ClientStats client={client} sessionsDone={sessionsDone ?? 0} />
        </div>
        <ActionForm action={updateMyInfo}>
          <ClientInfoFields info={client} />
          <SubmitButton>{t.common.save}</SubmitButton>
        </ActionForm>
      </Section>
      <Section title={t.calendarSync.title}>
        <Card className="grid gap-3 p-4">
          <p className="text-sm text-muted-foreground">{t.calendarSync.clientHint}</p>
          <CalendarFeed url={feedUrl} reset={resetMyCalendarFeed} />
        </Card>
      </Section>
      <Section title={t.language.title}>
        <LanguageSwitcher />
        <p className="mt-2 text-xs text-muted-foreground">{t.language.hint}</p>
      </Section>
      <Section title={t.settings.installTitle}>
        <p className="mb-4 text-sm text-muted-foreground">{t.settings.installSteps}</p>
        <SignOutButton />
      </Section>
    </>
  );
}
