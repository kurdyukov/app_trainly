import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmtDateTime, fmtTimeRange, fmtDayOfInstant, localDate } from "@/lib/time";
import { PageHeader, Section } from "@/components/page-header";
import { SessionStatusBadge } from "@/components/status-badge";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { ToastOnLoad } from "@/components/toast-on-load";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { setSessionStatus } from "../../actions";

export default async function SessionPage({ params, searchParams }: PageProps<"/t/sessions/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, trainer } = await requireTrainer();
  const { t, locale } = await getI18n();
  const tz = trainer.timezone;

  const [{ data: s }, { data: change }] = await Promise.all([
    supabase.from("training_sessions").select("*, client:clients(id, full_name, phone, email)").eq("id", id).maybeSingle(),
    supabase.from("booking_requests").select("requested_starts_at").eq("session_id", id).eq("status", "pending").maybeSingle(),
  ]);
  if (!s) notFound();
  const past = new Date(s.starts_at) < new Date();

  return (
    <>
      <ToastOnLoad message={sp.ok as string | undefined} />
      <PageHeader title={s.client?.full_name ?? t.session.title} backHref={`/t/calendar?week=${localDate(s.starts_at, tz)}#${localDate(s.starts_at, tz)}`} />

      <Card className="mb-6 grid gap-3 p-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm text-muted-foreground">{fmtDayOfInstant(s.starts_at, tz, locale)}</div>
            <div className="text-2xl font-semibold tabular-nums">{fmtTimeRange(s.starts_at, s.ends_at, tz, locale)}</div>
          </div>
          <SessionStatusBadge status={s.status} />
        </div>
        {s.location ? <div className="text-sm">📍 {s.location}</div> : null}
        {s.notes ? <div className="rounded-xl bg-muted p-3 text-sm">{s.notes}</div> : null}
        {s.cancellation_reason ? <div className="text-sm text-muted-foreground">{t.session.cancelReason}: {s.cancellation_reason}</div> : null}
        <div className="text-xs text-muted-foreground">{t.session.origin[s.origin]}</div>
        {s.client ? (
          <div className="flex flex-wrap gap-3 border-t border-border pt-3 text-sm">
            <Link href={`/t/clients/${s.client.id}`} className="font-medium text-primary">{s.client.full_name}</Link>
            {s.client.phone ? <a href={`tel:${s.client.phone}`} className="text-primary">{s.client.phone}</a> : null}
          </div>
        ) : null}
      </Card>

      {change ? (
        <Link href="/t/requests" className="mb-6 block rounded-2xl border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-800 dark:bg-amber-950/30">
          {t.session.pendingChange(fmtDateTime(change.requested_starts_at, tz, locale))}
        </Link>
      ) : null}

      <Section>
        {s.status === "confirmed" ? (
          <div className="grid gap-3">
            {past ? (
              <div className="grid grid-cols-2 gap-3">
                <StatusButton id={s.id} status="completed" label={t.session.markCompleted} />
                <StatusButton id={s.id} status="no_show" label={t.session.markNoShow} variant="outline" />
              </div>
            ) : null}
            <Card className="p-4">
              <ActionForm action={setSessionStatus}>
                <input type="hidden" name="id" value={s.id} />
                <input type="hidden" name="status" value="cancelled" />
                <Input name="reason" placeholder={`${t.session.cancelReason} (${t.common.optional})`} />
                <SubmitButton variant="destructive">{t.session.cancelConfirm}</SubmitButton>
              </ActionForm>
            </Card>
          </div>
        ) : s.status !== "cancelled" ? (
          <StatusButton id={s.id} status="confirmed" label={t.session.reopen} variant="outline" />
        ) : null}
      </Section>
    </>
  );
}

function StatusButton({ id, status, label, variant }: { id: string; status: string; label: string; variant?: "outline" }) {
  return (
    <ActionForm action={setSessionStatus}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value={status} />
      <SubmitButton variant={variant} className="w-full">{label}</SubmitButton>
    </ActionForm>
  );
}
