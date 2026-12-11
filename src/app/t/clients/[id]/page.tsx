import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Lock, Plus, Repeat, Trash2 } from "lucide-react";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmtDateTime } from "@/lib/time";
import { PageHeader, Section, Empty } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SessionRow } from "@/components/session-row";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { ClientInfoCard } from "@/components/client-info";
import { ClientFields } from "../client-fields";
import { accountState } from "@/lib/client-state";
import { InviteLink } from "./invite-link";
import { MembershipCard, sortMemberships } from "@/components/membership-card";
import { BalanceCard } from "@/components/money";
import { ToastOnLoad } from "@/components/toast-on-load";
import { CoverageHint, seriesIsOver, seriesRule, seriesSpan } from "@/components/series";
import { membershipCoverage } from "@/lib/series";
import { addClientNote, deleteClientNote, setClientStatus, updateClientCard } from "../../actions";

export default async function ClientPage({ params, searchParams }: PageProps<"/t/clients/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, trainer } = await requireTrainer();
  const { t, locale } = await getI18n();
  const tz = trainer.timezone;

  const now = new Date().toISOString();
  const [{ data: client }, { data: sessions }, { data: memberships }, { data: notes }, { data: history }, { data: balances }] = await Promise.all([
    supabase.from("clients").select("*").eq("id", id).maybeSingle(),
    supabase.from("training_sessions").select("*").eq("client_id", id).eq("status", "confirmed")
      .gte("starts_at", now).order("starts_at").limit(10),
    supabase.from("client_package_balances").select("*").eq("client_id", id),
    supabase.from("client_notes").select("*").eq("client_id", id).order("created_at", { ascending: false }),
    supabase.from("training_sessions").select("*").eq("client_id", id)
      .lt("starts_at", now).order("starts_at", { ascending: false }).limit(30),
    supabase.from("client_money_balances").select("*").eq("client_id", id),
  ]);
  const [{ data: allSeries }, { data: confirmed }] = await Promise.all([
    supabase.from("session_series").select("*").eq("client_id", id).order("weekday").order("start_time"),
    supabase.from("training_sessions").select("starts_at").eq("client_id", id).eq("status", "confirmed")
      .order("starts_at").limit(300),
  ]);
  const series = (allSeries ?? []).filter((x) => !seriesIsOver(x, tz));
  const coverage = membershipCoverage(confirmed ?? [], memberships ?? [], tz);
  if (!client) notFound();
  const { data: privateNotes } = history?.length
    ? await supabase.from("session_private_notes").select("session_id, body").in("session_id", history.map((s) => s.id))
    : { data: [] };
  const privateBySession = new Map((privateNotes ?? []).map((n) => [n.session_id, n.body]));
  const state = accountState(client);
  const active = client.status === "active";
  const sorted = sortMemberships(memberships ?? []);
  const current = sorted.filter((m) => m.state === "active" || m.state === "upcoming");
  const past = sorted.filter((m) => !(m.state === "active" || m.state === "upcoming"));

  return (
    <>
      <ToastOnLoad message={sp.ok as string | undefined} />
      <PageHeader title={client.full_name} backHref="/t/clients" />

      <Section title={t.clients.info}>
        <ClientInfoCard client={client} tz={tz} />
      </Section>

      <Section title={t.payments.title}>
        <BalanceCard balances={balances ?? []} currency={trainer.currency} href={`/t/clients/${client.id}/payments`} />
      </Section>

      <Section title={t.clients.privateNotes}>
        <Card className="grid gap-3 p-4">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Lock className="size-3.5" /> {t.clients.privateNotesHint}</p>
          <ActionForm action={addClientNote} resetOnSuccess className="gap-2">
            <input type="hidden" name="client_id" value={client.id} />
            <Textarea name="body" rows={2} maxLength={5000} placeholder={t.clients.newNote} aria-label={t.clients.newNote} required />
            <SubmitButton size="sm" variant="secondary">{t.clients.addNote}</SubmitButton>
          </ActionForm>
          {notes?.length ? (
            <ul className="grid gap-2">
              {notes.map((n) => (
                <li key={n.id} className="flex items-start gap-2 rounded-xl bg-muted p-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-muted-foreground">{fmtDateTime(n.created_at, tz, locale)}</div>
                    <div className="whitespace-pre-line break-words">{n.body}</div>
                  </div>
                  <ActionForm action={deleteClientNote} className="block">
                    <input type="hidden" name="id" value={n.id} />
                    <SubmitButton size="icon" variant="ghost" aria-label={t.common.delete}><Trash2 className="size-4" /></SubmitButton>
                  </ActionForm>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t.clients.noNotes}</p>
          )}
        </Card>
      </Section>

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
        title={t.series.title}
        action={active ? <Link href={`/t/series/new?client=${client.id}`} className={buttonVariants({ size: "sm", variant: "ghost" })}><Plus /> {t.series.addShort}</Link> : null}
      >
        {series.length ? (
          <div className="grid gap-2">
            {series.map((x) => (
              <Link key={x.id} href={`/t/series/${x.id}`} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3 text-sm hover:bg-muted/50">
                <Repeat className="size-4 shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{seriesRule(x, t)}</div>
                  <div className="text-xs text-muted-foreground">{x.duration_minutes} {t.common.minutes} · {seriesSpan(x, t, locale, tz)}</div>
                </div>
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            ))}
          </div>
        ) : (
          <Empty>{t.series.none}</Empty>
        )}
        <CoverageHint coverage={coverage} className="mt-2" />
      </Section>

      <Section
        title={t.clients.upcoming}
        action={active ? <Link href={`/t/calendar/new?client=${client.id}`} className={buttonVariants({ size: "sm", variant: "ghost" })}><Plus /> {t.clients.bookForClient}</Link> : null}
      >
        {sessions?.length ? (
          <div className="grid gap-2">
            {sessions.map((s) => (
              <SessionRow key={s.id} href={`/t/sessions/${s.id}`} startsAt={s.starts_at} endsAt={s.ends_at} tz={tz} title={s.location ?? t.session.title} showDay repeat={!!s.series_id} />
            ))}
          </div>
        ) : (
          <Empty>{t.clients.noUpcoming}</Empty>
        )}
      </Section>

      <Section title={t.clients.history}>
        {history?.length ? (
          <div className="grid gap-2">
            {history.map((s) => {
              const privateNote = privateBySession.get(s.id);
              return (
                <SessionRow
                  key={s.id}
                  href={`/t/sessions/${s.id}`}
                  startsAt={s.starts_at}
                  endsAt={s.ends_at}
                  tz={tz}
                  showDay
                  status={s.status}
                  title={s.location ?? t.session.title}
                  extra={
                    s.notes || privateNote ? (
                      <span className="grid gap-0.5">
                        {s.notes ? <span className="line-clamp-2 whitespace-pre-line">{s.notes}</span> : null}
                        {privateNote ? (
                          <span className="flex items-start gap-1 line-clamp-2 whitespace-pre-line"><Lock className="mt-0.5 size-3 shrink-0" />{privateNote}</span>
                        ) : null}
                      </span>
                    ) : null
                  }
                />
              );
            })}
          </div>
        ) : (
          <Empty>{t.clients.noHistory}</Empty>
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
