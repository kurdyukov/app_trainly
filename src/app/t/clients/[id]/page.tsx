import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus } from "lucide-react";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmtDateTime } from "@/lib/time";
import { PageHeader, Section, Empty } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SessionRow } from "@/components/session-row";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ClientFields } from "../client-fields";
import { accountState } from "@/lib/client-state";
import { InviteLink } from "./invite-link";
import { MembershipCard, sortMemberships } from "@/components/membership-card";
import { setClientStatus, updateClientCard } from "../../actions";

export default async function ClientPage({ params }: PageProps<"/t/clients/[id]">) {
  const { id } = await params;
  const { supabase, trainer } = await requireTrainer();
  const { t, locale } = await getI18n();
  const tz = trainer.timezone;

  const [{ data: client }, { data: sessions }, { data: memberships }] = await Promise.all([
    supabase.from("clients").select("*").eq("id", id).maybeSingle(),
    supabase.from("training_sessions").select("*").eq("client_id", id).eq("status", "confirmed")
      .gte("starts_at", new Date().toISOString()).order("starts_at").limit(10),
    supabase.from("client_package_balances").select("*").eq("client_id", id),
  ]);
  if (!client) notFound();
  const state = accountState(client);
  const active = client.status === "active";
  const sorted = sortMemberships(memberships ?? []);
  const current = sorted.filter((m) => m.state === "active" || m.state === "upcoming");
  const past = sorted.filter((m) => !(m.state === "active" || m.state === "upcoming"));

  return (
    <>
      <PageHeader title={client.full_name} backHref="/t/clients" />

      <Section title={t.clients.invite.title}>
        <Card className="grid gap-3 p-4">
          <div>
            <Badge variant={state === "joined" ? "success" : state === "invited" ? "warning" : "secondary"}>{t.clients.account[state]}</Badge>
          </div>
          {state === "joined" ? (
            <p className="text-sm text-muted-foreground">{t.clients.invite.joinedExplain}</p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">{t.clients.invite.explain}</p>
              {state === "invited" && client.invite_expires_at ? (
                <p className="text-xs text-muted-foreground">{t.clients.invite.expires(fmtDateTime(client.invite_expires_at, tz, locale))}</p>
              ) : null}
              <InviteLink clientId={client.id} trainerName={trainer.display_name} hasLink={state === "invited"} />
            </>
          )}
        </Card>
      </Section>

      <Section
        title={t.clients.upcoming}
        action={active ? <Link href={`/t/calendar/new?client=${client.id}`} className={buttonVariants({ size: "sm", variant: "ghost" })}><Plus /> {t.clients.bookForClient}</Link> : null}
      >
        {sessions?.length ? (
          <div className="grid gap-2">
            {sessions.map((s) => (
              <SessionRow key={s.id} href={`/t/sessions/${s.id}`} startsAt={s.starts_at} endsAt={s.ends_at} tz={tz} title={s.location ?? t.session.title} showDay />
            ))}
          </div>
        ) : (
          <Empty>{t.clients.noUpcoming}</Empty>
        )}
      </Section>

      <Section
        title={t.membership.clientMemberships}
        action={<Link href={`/t/clients/${client.id}/memberships/new`} className={buttonVariants({ size: "sm", variant: "ghost" })}><Plus /> {t.membership.assign}</Link>}
      >
        {current.length ? (
          <div className="grid gap-2">
            {current.map((m) => <MembershipCard key={m.id} m={m} href={`/t/memberships/${m.id}`} />)}
          </div>
        ) : (
          <Empty>{t.membership.noMemberships}</Empty>
        )}
        {past.length ? (
          <details className="mt-2">
            <summary className="cursor-pointer py-2 text-sm font-medium text-primary">{t.membership.clientPast} ({past.length})</summary>
            <div className="grid gap-2">
              {past.map((m) => <MembershipCard key={m.id} m={m} href={`/t/memberships/${m.id}`} />)}
            </div>
          </details>
        ) : null}
      </Section>

      <Section title={t.common.edit}>
        <ActionForm action={updateClientCard}>
          <input type="hidden" name="id" value={client.id} />
          <ClientFields client={client} />
          <SubmitButton>{t.common.save}</SubmitButton>
        </ActionForm>
      </Section>

      <Section>
        <ActionForm action={setClientStatus}>
          <input type="hidden" name="id" value={client.id} />
          <input type="hidden" name="status" value={active ? "inactive" : "active"} />
          <SubmitButton variant="outline">{active ? t.clients.deactivate : t.clients.activate}</SubmitButton>
          {active ? <p className="text-xs text-muted-foreground">{t.clients.deactivateHint}</p> : null}
        </ActionForm>
      </Section>
    </>
  );
}
