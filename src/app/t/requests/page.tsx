import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmtDateTime, fmtDayOfInstant, fmtTimeRange } from "@/lib/time";
import { PageHeader, Section, Empty } from "@/components/page-header";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { RequestStatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { decideRequest } from "../actions";

export default async function RequestsPage() {
  const { supabase, trainer } = await requireTrainer();
  const { t, locale } = await getI18n();
  const tz = trainer.timezone;

  const [{ data: pending }, { data: recent }] = await Promise.all([
    supabase.from("booking_requests").select("*, client:clients(full_name, phone)")
      .eq("trainer_id", trainer.id).eq("status", "pending").order("requested_starts_at"),
    supabase.from("booking_requests").select("*, client:clients(full_name)")
      .eq("trainer_id", trainer.id).neq("status", "pending")
      .order("decided_at", { ascending: false }).limit(15),
  ]);

  return (
    <>
      <PageHeader title={t.requests.title} />
      <Section title={t.requests.pending}>
        {pending?.length ? (
          <div className="grid gap-3">
            {pending.map((r) => (
              <Card key={r.id} className="grid gap-3 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="truncate font-semibold">{r.client?.full_name}</div>
                  <Badge variant={r.kind === "change" ? "warning" : "default"}>
                    {r.kind === "change" ? t.requests.change : t.requests.newBooking}
                  </Badge>
                </div>
                {r.kind === "change" && r.original_starts_at && r.original_ends_at ? (
                  <div className="grid gap-1 text-sm">
                    <div className="text-muted-foreground line-through">
                      {t.requests.from}: {fmtDayOfInstant(r.original_starts_at, tz, locale)}, {fmtTimeRange(r.original_starts_at, r.original_ends_at, tz, locale)}
                    </div>
                    <div className="font-medium">
                      {t.requests.to}: {fmtDayOfInstant(r.requested_starts_at, tz, locale)}, {fmtTimeRange(r.requested_starts_at, r.requested_ends_at, tz, locale)}
                    </div>
                  </div>
                ) : (
                  <div className="text-lg font-medium tabular-nums">
                    {fmtDayOfInstant(r.requested_starts_at, tz, locale)}, {fmtTimeRange(r.requested_starts_at, r.requested_ends_at, tz, locale)}
                  </div>
                )}
                {r.client_note ? (
                  <div className="rounded-xl bg-muted p-3 text-sm">
                    <span className="text-muted-foreground">{t.requests.clientNote}: </span>{r.client_note}
                  </div>
                ) : null}
                <div className="text-xs text-muted-foreground">{t.requests.holdsUntil(fmtDateTime(r.expires_at, tz, locale))}</div>
                <ActionForm action={decideRequest} className="gap-3">
                  <input type="hidden" name="id" value={r.id} />
                  <Input name="note" placeholder={t.requests.noteForClient} />
                  <div className="grid grid-cols-2 gap-3">
                    <SubmitButton name="decision" value="reject" variant="outline">{t.requests.reject}</SubmitButton>
                    <SubmitButton name="decision" value="approve">{t.requests.approve}</SubmitButton>
                  </div>
                </ActionForm>
              </Card>
            ))}
          </div>
        ) : (
          <Empty>{t.requests.noPending}</Empty>
        )}
      </Section>

      {recent?.length ? (
        <Section title={t.requests.recent}>
          <div className="divide-y divide-border rounded-2xl border border-border bg-card">
            {recent.map((r) => (
              <div key={r.id} className="flex items-center gap-3 p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{r.client?.full_name}</div>
                  <div className="text-xs text-muted-foreground">
                    {r.kind === "change" ? `${t.requests.change}: ` : ""}{fmtDateTime(r.requested_starts_at, tz, locale)}
                  </div>
                </div>
                <RequestStatusBadge status={r.status} />
              </div>
            ))}
          </div>
        </Section>
      ) : null}
    </>
  );
}
