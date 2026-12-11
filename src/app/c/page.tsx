import Link from "next/link";
import { CalendarClock, CalendarPlus } from "lucide-react";
import { requireClient } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { daysAgo, fmtDateTime, fmtDayOfInstant, fmtTimeRange, isoWeekday, localDate } from "@/lib/time";
import { PageHeader, Section, Empty } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SessionRow } from "@/components/session-row";
import { RequestStatusBadge } from "@/components/status-badge";
import { ToastOnLoad } from "@/components/toast-on-load";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { markNoticesRead, withdrawRequest } from "./actions";

export default async function ClientHome({ searchParams }: PageProps<"/c">) {
  const { supabase, client, trainer } = await requireClient();
  const { t, locale } = await getI18n();
  const tz = trainer.timezone;
  const done = (await searchParams).done;
  const now = new Date().toISOString();
  const recentCutoff = daysAgo(14);

  // Permanent sessions: make sure the coming weeks are in place.
  await supabase.rpc("top_up_series", { p_trainer_id: trainer.id });

  const [{ data: upcoming }, { data: past }, { data: requests }, { data: notices }] = await Promise.all([
    supabase.from("training_sessions").select("*").eq("client_id", client.id)
      .eq("status", "confirmed").gte("ends_at", now).order("starts_at"),
    supabase.from("training_sessions").select("*").eq("client_id", client.id)
      .lt("starts_at", now).order("starts_at", { ascending: false }).limit(10),
    supabase.from("booking_requests").select("*").eq("client_id", client.id)
      .or(`status.eq.pending,decided_at.gte.${recentCutoff}`)
      .order("created_at", { ascending: false }).limit(10),
    supabase.from("client_notifications").select("*").eq("client_id", client.id)
      .is("read_at", null).order("created_at", { ascending: false }).limit(100),
  ]);

  const pendingMoves = new Set((requests ?? []).filter((r) => r.status === "pending" && r.session_id).map((r) => r.session_id));
  const doneMsg = done === "booked" ? t.client.booked : done === "requested" ? t.client.requestSent : done === "moved" ? t.client.moveSent : undefined;
  // Approved requests already show up as sessions.
  const shownRequests = (requests ?? []).filter((r) => r.status !== "approved");

  // "Your trainer moved a session": only for sessions still coming up at that
  // new time. A permanent-session change ("this and following") is one message.
  const live = new Map((upcoming ?? []).map((s) => [s.id, s]));
  const ms = (iso: string) => new Date(iso).getTime();
  const moved = (notices ?? []).filter((n) => {
    const s = live.get(n.session_id);
    return !!s && ms(s.starts_at) === ms(n.new_starts_at);
  });
  const groups: (typeof moved)[] = [];
  const bySeries = new Map<string, typeof moved>();
  for (const n of moved) {
    if (!n.series_id) {
      groups.push([n]);
      continue;
    }
    const key = `${n.series_id}|${n.created_at}`;
    if (!bySeries.has(key)) groups.push(bySeries.set(key, []).get(key)!);
    bySeries.get(key)!.push(n);
  }
  for (const g of groups) g.sort((a, b) => a.new_starts_at.localeCompare(b.new_starts_at));
  const slot = (start: string, end: string) =>
    t.series.everyDay(isoWeekday(localDate(start, tz)), fmtTimeRange(start, end, tz, locale));
  const when = (start: string, end: string) => `${fmtDayOfInstant(start, tz, locale)}, ${fmtTimeRange(start, end, tz, locale)}`;

  return (
    <>
      <ToastOnLoad message={doneMsg} />
      <PageHeader title={t.nav.schedule} subtitle={t.client.yourTrainer(trainer.display_name)} />

      <Link href="/c/book" className={buttonVariants({ size: "lg", className: "mb-6 w-full" })}>
        <CalendarPlus /> {t.client.bookNow}
      </Link>

      {groups.length ? (
        <div className="mb-6 grid gap-2">
          {groups.map((g) => {
            const first = g[0];
            const series = g.length > 1;
            return (
              <Card key={first.id} className="border-primary/40 bg-primary/5 p-3 text-sm">
                <div className="flex items-start gap-3">
                  <CalendarClock className="mt-0.5 size-5 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium">{series ? t.client.movedSeriesTitle : t.client.movedTitle}</div>
                    <div className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">
                      <span className="text-muted-foreground">{t.client.movedWas}</span>
                      <span className="text-muted-foreground line-through">
                        {series ? slot(first.old_starts_at, first.old_ends_at) : when(first.old_starts_at, first.old_ends_at)}
                      </span>
                      <span className="text-muted-foreground">{t.client.movedNow}</span>
                      <span className="font-medium">
                        {series ? slot(first.new_starts_at, first.new_ends_at) : when(first.new_starts_at, first.new_ends_at)}
                      </span>
                    </div>
                    {series ? (
                      <div className="mt-1 text-xs text-muted-foreground">
                        {t.client.movedSeriesFrom(fmtDayOfInstant(first.new_starts_at, tz, locale), g.length)}
                      </div>
                    ) : null}
                  </div>
                  <ActionForm action={markNoticesRead} className="block">
                    <input type="hidden" name="ids" value={g.map((n) => n.id).join(",")} />
                    <SubmitButton size="sm" variant="secondary">{t.client.gotIt}</SubmitButton>
                  </ActionForm>
                </div>
              </Card>
            );
          })}
        </div>
      ) : null}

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
