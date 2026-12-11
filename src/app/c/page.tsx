import Link from "next/link";
import { CalendarPlus } from "lucide-react";
import { requireClient } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { daysAgo, fmtDateTime } from "@/lib/time";
import { PageHeader, Section, Empty } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SessionRow } from "@/components/session-row";
import { RequestStatusBadge } from "@/components/status-badge";
import { ToastOnLoad } from "@/components/toast-on-load";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { withdrawRequest } from "./actions";

export default async function ClientHome({ searchParams }: PageProps<"/c">) {
  const { supabase, client, trainer } = await requireClient();
  const { t, locale } = await getI18n();
  const tz = trainer.timezone;
  const done = (await searchParams).done;
  const now = new Date().toISOString();
  const recentCutoff = daysAgo(14);

  // Permanent sessions: make sure the coming weeks are in place.
  await supabase.rpc("top_up_series", { p_trainer_id: trainer.id });

  const [{ data: upcoming }, { data: past }, { data: requests }] = await Promise.all([
    supabase.from("training_sessions").select("*").eq("client_id", client.id)
      .eq("status", "confirmed").gte("ends_at", now).order("starts_at"),
    supabase.from("training_sessions").select("*").eq("client_id", client.id)
      .lt("starts_at", now).order("starts_at", { ascending: false }).limit(10),
    supabase.from("booking_requests").select("*").eq("client_id", client.id)
      .or(`status.eq.pending,decided_at.gte.${recentCutoff}`)
      .order("created_at", { ascending: false }).limit(10),
  ]);

  const pendingMoves = new Set((requests ?? []).filter((r) => r.status === "pending" && r.session_id).map((r) => r.session_id));
  const doneMsg = done === "booked" ? t.client.booked : done === "requested" ? t.client.requestSent : done === "moved" ? t.client.moveSent : undefined;
  // Approved requests already show up as sessions.
  const shownRequests = (requests ?? []).filter((r) => r.status !== "approved");

  return (
    <>
      <ToastOnLoad message={doneMsg} />
      <PageHeader title={t.nav.schedule} subtitle={t.client.yourTrainer(trainer.display_name)} />

      <Link href="/c/book" className={buttonVariants({ size: "lg", className: "mb-6 w-full" })}>
        <CalendarPlus /> {t.client.bookNow}
      </Link>

      {shownRequests.length ? (
        <Section title={t.client.requests}>
          <div className="grid gap-2">
            {shownRequests.map((r) => (
              <Card key={r.id} className="flex items-center gap-3 p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{fmtDateTime(r.requested_starts_at, tz, locale)}</div>
                  <div className="text-xs text-muted-foreground">
                    {r.kind === "change" && r.original_starts_at ? `${t.requests.change}: ${fmtDateTime(r.original_starts_at, tz, locale)} →` : t.requests.newBooking}
                  </div>
                  {r.trainer_note ? <div className="mt-1 text-xs">{r.trainer_note}</div> : null}
                </div>
                <RequestStatusBadge status={r.status} />
                {r.status === "pending" ? (
                  <ActionForm action={withdrawRequest} className="block">
                    <input type="hidden" name="id" value={r.id} />
                    <SubmitButton size="sm" variant="ghost">{t.client.withdraw}</SubmitButton>
                  </ActionForm>
                ) : null}
              </Card>
            ))}
          </div>
        </Section>
      ) : null}

      <Section title={t.client.upcoming}>
        {upcoming?.length ? (
          <div className="grid gap-2">
            {upcoming.map((s) => (
              <SessionRow
                key={s.id}
                startsAt={s.starts_at}
                endsAt={s.ends_at}
                tz={tz}
                showDay
                repeat={!!s.series_id}
                title={s.location || t.session.title}
                extra={
                  pendingMoves.has(s.id) ? (
                    <span className="text-amber-700 dark:text-amber-400">{t.client.moveRequested}</span>
                  ) : new Date(s.starts_at) > new Date() ? (
                    <Link href={`/c/sessions/${s.id}/move`} className="font-medium text-primary">{t.client.askToMove}</Link>
                  ) : null
                }
              />
            ))}
          </div>
        ) : (
          <Empty>{t.client.noUpcoming}</Empty>
        )}
      </Section>

      {past?.length ? (
        <Section title={t.client.past}>
          <div className="grid gap-2">
            {past.map((s) => (
              <SessionRow
                key={s.id}
                startsAt={s.starts_at}
                endsAt={s.ends_at}
                tz={tz}
                showDay
                title={s.location || t.session.title}
                status={s.status}
                extra={s.notes ? <span className="whitespace-pre-line text-foreground/80">{s.notes}</span> : null}
              />
            ))}
          </div>
        </Section>
      ) : null}
    </>
  );
}
