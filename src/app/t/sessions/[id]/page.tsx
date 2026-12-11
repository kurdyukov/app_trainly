import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmtDateTime, fmtTimeRange, fmtDayOfInstant, fmtTime, localDate } from "@/lib/time";
import { PageHeader, Section } from "@/components/page-header";
import { SessionStatusBadge } from "@/components/status-badge";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { ToastOnLoad } from "@/components/toast-on-load";
import { Card } from "@/components/ui/card";
import { Lock, Repeat } from "lucide-react";
import { seriesRule, seriesSpan } from "@/components/series";
import { buttonVariants } from "@/components/ui/button";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { fmtMoney } from "@/lib/money";
import { ChargeStateBadge } from "@/components/money";
import { addCharge, changeSessionTime, saveSessionNotes, setSessionMembership, setSessionStatus, voidMoneyEntry } from "../../actions";

export default async function SessionPage({ params, searchParams }: PageProps<"/t/sessions/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase, trainer } = await requireTrainer();
  const { t, locale } = await getI18n();
  const tz = trainer.timezone;

  const [{ data: s }, { data: change }, { data: ledger }, { data: privateNote }, { data: charges }, { data: chargeStatus }] = await Promise.all([
    supabase.from("training_sessions").select("*, client:clients(id, full_name, phone, email, user_id), series:session_series!training_sessions_series_fkey(*)").eq("id", id).maybeSingle(),
    supabase.from("booking_requests").select("requested_starts_at").eq("session_id", id).eq("status", "pending").maybeSingle(),
    supabase.from("package_transactions").select("client_package_id, sessions_delta").eq("session_id", id),
    supabase.from("session_private_notes").select("body").eq("session_id", id).maybeSingle(),
    supabase.from("money_transactions").select("id, amount, currency, voided_at, auto_voided").eq("session_id", id).eq("kind", "charge"),
    supabase.from("money_charge_status").select("id, state").eq("session_id", id).maybeSingle(),
  ]);
  if (!s) notFound();
  const past = new Date(s.starts_at) < new Date();
  const series = s.series;
  const minutes = Math.round((new Date(s.ends_at).getTime() - new Date(s.starts_at).getTime()) / 60_000);
  const lateNow = new Date() > new Date(new Date(s.starts_at).getTime() - trainer.late_cancel_hours * 3_600_000);

  // Does this session use a membership session (same rule as the database)?
  const deducts =
    s.status === "completed" ||
    (s.status === "no_show" && trainer.no_show_deducts) ||
    (s.status === "cancelled" && s.cancelled_by === "client" && s.late_cancellation && trainer.late_cancel_deducts);
  const net = new Map<string, number>();
  for (const r of ledger ?? []) net.set(r.client_package_id, (net.get(r.client_package_id) ?? 0) + r.sessions_delta);
  const usedPackageId = [...net].find(([, n]) => n < 0)?.[0] ?? null;
  const { data: memberships } = deducts
    ? await supabase.from("client_package_balances").select("*").eq("client_id", s.client_id).order("expires_on")
    : { data: null };
  const used = memberships?.find((m) => m.id === usedPackageId) ?? null;
  // Booked on a membership that it has not used yet.
  const { data: bookedOn } = s.client_package_id && !usedPackageId
    ? await supabase.from("client_packages").select("id, name").eq("id", s.client_package_id).maybeSingle()
    : { data: null };
  const liveCharge = (charges ?? []).find((c) => !c.voided_at) ?? null;
  const waived = !liveCharge && (charges ?? []).some((c) => c.voided_at && !c.auto_voided);
  const showPayment = !!liveCharge || (deducts && !usedPackageId);
  const choices = (memberships ?? []).filter((m) => m.state !== "cancelled" && (m.sessions_left > 0 || m.id === usedPackageId));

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
        {s.price != null ? (
          <div className="text-sm text-muted-foreground">{t.session.oneTime(fmtMoney(s.price, trainer.currency, locale))}</div>
        ) : bookedOn ? (
          <Link href={`/t/memberships/${bookedOn.id}`} className="text-sm text-primary">{t.session.bookedOn(bookedOn.name)}</Link>
        ) : null}
        {s.status === "cancelled" ? (
          <div className="text-sm text-muted-foreground">
            {s.cancelled_by === "client" ? (s.late_cancellation ? t.session.cancelledLate : t.session.cancelledInTime) : t.session.cancelledByTrainer}
          </div>
        ) : null}
        {s.cancellation_reason ? <div className="text-sm text-muted-foreground">{t.session.cancelReason}: {s.cancellation_reason}</div> : null}
        {series ? (
          <Link href={`/t/series/${series.id}`} className="grid gap-0.5 rounded-xl bg-muted p-3 text-sm">
            <span className="flex items-center gap-1.5 font-medium text-primary"><Repeat className="size-4" /> {seriesRule(series, t)}</span>
            <span className="text-xs text-muted-foreground">{t.series.one} · {seriesSpan(series, t, locale, tz)}</span>
            {s.series_detached ? <span className="text-xs text-muted-foreground">{t.series.detachedHint}</span> : null}
          </Link>
        ) : (
          <div className="text-xs text-muted-foreground">{t.session.origin[s.origin]}</div>
        )}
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

      {s.status === "confirmed" && !past ? (
        <Section title={t.session.changeTime}>
          <Card className="p-4">
            <details>
              <summary className="cursor-pointer text-sm font-medium text-primary">{t.session.changeTimeOpen}</summary>
              <ActionForm action={changeSessionTime} className="mt-3">
                <input type="hidden" name="id" value={s.id} />
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t.session.date} htmlFor="move-date">
                    <Input id="move-date" name="date" type="date" defaultValue={localDate(s.starts_at, tz)} required />
                  </Field>
                  <Field label={t.session.time} htmlFor="move-time">
                    <Input id="move-time" name="time" type="time" step={300} defaultValue={fmtTime(s.starts_at, tz, "en")} required />
                  </Field>
                </div>
                <Field label={t.session.duration} htmlFor="move-minutes">
                  <Input id="move-minutes" name="minutes" type="number" inputMode="numeric" min={10} max={480} step={5} defaultValue={minutes} required />
                </Field>
                <Field label={`${t.session.location} (${t.common.optional})`} htmlFor="move-location">
                  <Input id="move-location" name="location" maxLength={200} defaultValue={s.location ?? ""} />
                </Field>
                {series ? <ScopeChoice name="scope" t={t} followingHint={t.series.followingMoveHint} /> : null}
                {s.client?.user_id ? <p className="text-xs text-muted-foreground">{t.session.moveClientHint}</p> : null}
                <SubmitButton variant="secondary">{t.common.save}</SubmitButton>
              </ActionForm>
            </details>
          </Card>
        </Section>
      ) : null}

      <Section title={t.session.notesTitle}>
        <Card className="p-4">
          <ActionForm action={saveSessionNotes}>
            <input type="hidden" name="id" value={s.id} />
            <Field label={t.session.notes} hint={t.session.notesClientHint} htmlFor="notes">
              <Textarea id="notes" name="notes" rows={3} maxLength={5000} defaultValue={s.notes ?? ""} />
            </Field>
            <Field label={t.session.privateNote} hint={t.session.privateNoteHint} htmlFor="private_note">
              <div className="relative">
                <Textarea id="private_note" name="private_note" rows={3} maxLength={5000} defaultValue={privateNote?.body ?? ""} className="bg-amber-50/60 pr-9 dark:bg-amber-950/20" />
                <Lock className="pointer-events-none absolute top-3 right-3 size-4 text-muted-foreground" />
              </div>
            </Field>
            <SubmitButton size="sm" variant="secondary">{t.common.save}</SubmitButton>
          </ActionForm>
        </Card>
      </Section>

      {deducts ? (
        <Section title={t.session.membership}>
          <Card className="grid gap-3 p-4 text-sm">
            {used ? (
              <Link href={`/t/memberships/${used.id}`} className="font-medium text-primary">{t.session.usesMembership(used.name)}</Link>
            ) : (
              <div>
                <div className="font-medium text-amber-700 dark:text-amber-400">{t.session.notCovered}</div>
                <div className="text-xs text-muted-foreground">{t.session.notCoveredHint}</div>
              </div>
            )}
            {choices.length ? (
              <ActionForm action={setSessionMembership} className="gap-2">
                <input type="hidden" name="id" value={s.id} />
                <Field label={t.session.changeMembership} htmlFor="package_id">
                  <NativeSelect id="package_id" name="package_id" defaultValue={usedPackageId ?? ""}>
                    <option value="">{t.session.noMembership}</option>
                    {choices.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} · {m.sessions_left} · {t.membership.state[m.state]}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                <SubmitButton size="sm" variant="secondary">{t.common.save}</SubmitButton>
              </ActionForm>
            ) : null}
          </Card>
        </Section>
      ) : null}

      {showPayment ? (
        <Section title={t.payments.sessionTitle}>
          <Card className="grid gap-3 p-4 text-sm">
            {liveCharge ? (
              <>
                <div className="flex items-center gap-2">
                  <span className="flex-1 font-medium">{t.payments.sessionCharged(fmtMoney(liveCharge.amount, liveCharge.currency, locale))}</span>
                  {chargeStatus ? <ChargeStateBadge state={chargeStatus.state} /> : null}
                </div>
                {s.client ? <Link href={`/t/clients/${s.client.id}/payments`} className="text-xs text-primary">{t.payments.seeAll}</Link> : null}
                <details>
                  <summary className="cursor-pointer text-xs text-muted-foreground">{t.payments.voidCharge}…</summary>
                  <ActionForm action={voidMoneyEntry} className="mt-2 gap-2">
                    <input type="hidden" name="id" value={liveCharge.id} />
                    <p className="text-xs text-muted-foreground">{t.payments.voidHint}</p>
                    <Input name="reason" placeholder={t.payments.voidReason} aria-label={t.payments.voidReason} maxLength={500} />
                    <SubmitButton size="sm" variant="outline">{t.payments.voidCharge}</SubmitButton>
                  </ActionForm>
                </details>
              </>
            ) : (
              <>
                <div className="text-xs text-muted-foreground">{waived ? t.payments.sessionWaived : t.payments.sessionNoPrice}</div>
                <ActionForm action={addCharge} className="gap-2">
                  <input type="hidden" name="client_id" value={s.client_id} />
                  <input type="hidden" name="session_id" value={s.id} />
                  <Field label={t.payments.amount(trainer.currency)} htmlFor="charge-amount">
                    <Input id="charge-amount" name="amount" inputMode="decimal" defaultValue={trainer.session_price ?? ""} required />
                  </Field>
                  <SubmitButton size="sm" variant="secondary">{t.payments.chargeSession}</SubmitButton>
                </ActionForm>
              </>
            )}
          </Card>
        </Section>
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
            {!series && !past ? (
              <Link
                href={`/t/series/new?client=${s.client_id}&date=${localDate(s.starts_at, tz)}&time=${fmtTime(s.starts_at, tz, "en")}&minutes=${minutes}${s.location ? `&location=${encodeURIComponent(s.location)}` : ""}`}
                className={buttonVariants({ variant: "outline" })}
              >
                <Repeat /> {t.series.makePermanent}
              </Link>
            ) : null}
            <Card className="p-4">
              <ActionForm action={setSessionStatus}>
                <input type="hidden" name="id" value={s.id} />
                <input type="hidden" name="status" value="cancelled" />
                {series ? <ScopeChoice name="scope" t={t} followingHint={t.series.followingCancelHint} /> : null}
                <fieldset className="grid gap-2">
                  <legend className="mb-2 text-sm font-medium">{t.session.whoCancelled}</legend>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="radio" name="cancelled_by" value="trainer" defaultChecked className="size-4 accent-primary" />
                    {t.session.cancelledByMe}
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="radio" name="cancelled_by" value="client" className="size-4 accent-primary" />
                    {t.session.cancelledByClient}
                  </label>
                  <label className="ml-6 flex items-start gap-2 text-sm">
                    <input type="checkbox" name="late" defaultChecked={lateNow} className="mt-0.5 size-4 accent-primary" />
                    <span>
                      {t.session.lateCancellation}
                      <span className="block text-xs text-muted-foreground">{t.session.lateHint(trainer.late_cancel_hours)}</span>
                    </span>
                  </label>
                </fieldset>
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

function ScopeChoice({ name, t, followingHint }: { name: string; t: Awaited<ReturnType<typeof getI18n>>["t"]; followingHint: string }) {
  return (
    <fieldset className="grid gap-2 rounded-xl bg-muted p-3">
      <legend className="sr-only">{t.series.scope}</legend>
      <label className="flex items-center gap-2 text-sm">
        <input type="radio" name={name} value="this" defaultChecked className="size-4 accent-primary" />
        {t.series.thisOne}
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="radio" name={name} value="following" className="mt-0.5 size-4 accent-primary" />
        <span>
          {t.series.following}
          <span className="block text-xs text-muted-foreground">{followingHint}</span>
        </span>
      </label>
    </fieldset>
  );
}
