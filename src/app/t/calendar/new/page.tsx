import Link from "next/link";
import { ChevronRight, Repeat, Ticket } from "lucide-react";
import { requireTrainer } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmtDate, isValidDate, today } from "@/lib/time";
import { PageHeader } from "@/components/page-header";
import { ToastOnLoad } from "@/components/toast-on-load";
import { ClientPicker } from "./client-picker";
import { SessionForm, type MembershipChoice } from "./session-form";

type Kind = "single" | "membership";

/**
 * New session, in up to three steps that live in the address, so a slot
 * tapped in either calendar (date, time, length) carries through:
 *   1. client: search, or add a new one
 *   2. how they pay: one-time or membership session
 *   3. details: time, price and payment, or membership
 */
export default async function NewSessionPage({ searchParams }: PageProps<"/t/calendar/new">) {
  const { supabase, trainer } = await requireTrainer();
  const { t, locale } = await getI18n();
  const sp = await searchParams;
  const date = isValidDate(sp.date as string) ? (sp.date as string) : today(trainer.timezone);
  // A slot picked in the calendar grid brings its start time and length.
  const time = /^\d{2}:\d{2}$/.test(sp.time as string) ? (sp.time as string) : "09:00";
  const picked = Number(sp.minutes);
  const minutes = picked >= 10 && picked <= 480 ? picked : trainer.default_session_minutes;
  const type: Kind | null = sp.type === "single" || sp.type === "membership" ? sp.type : null;
  const clientId = typeof sp.client === "string" ? sp.client : null;

  const base = { date, ...(sp.time ? { time } : {}), ...(sp.minutes ? { minutes: String(minutes) } : {}) };
  const href = (over: Record<string, string | null>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...base, type, client: clientId, ...over })) if (v) q.set(k, v);
    return `/t/calendar/new?${q}`;
  };
  const when = `${fmtDate(date, locale, { weekday: "short", day: "numeric", month: "short" })}${sp.time ? `, ${time}` : ""}`;
  const back = `/t/calendar?week=${date}`;

  const { data: client } = clientId
    ? await supabase.from("clients").select("id, full_name, phone, email, status").eq("id", clientId).eq("trainer_id", trainer.id).maybeSingle()
    : { data: null };

  // ---- Step 1: who (search, or add a new client)
  if (!client || client.status !== "active") {
    const [{ data: clients }, { data: balances }] = await Promise.all([
      supabase.from("clients").select("id, full_name, phone, email").eq("trainer_id", trainer.id).eq("status", "active").order("full_name"),
      supabase.from("client_package_balances").select("client_id, sessions_left").eq("trainer_id", trainer.id).in("state", ["active", "upcoming"]),
    ]);
    const left = new Map<string, number>();
    for (const b of balances ?? []) left.set(b.client_id, (left.get(b.client_id) ?? 0) + b.sessions_left);
    return (
      <>
        <ToastOnLoad message={sp.ok as string | undefined} />
        <PageHeader title={t.calendar.newSession} backHref={back} subtitle={when} />
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{t.newSession.pickClient}</h2>
        <ClientPicker
          clients={(clients ?? []).map((c) => ({
            ...c,
            href: href({ client: c.id, type: null }),
            note: left.get(c.id) ? t.newSession.left(left.get(c.id)!) : null,
          }))}
          hidden={{ date, ...(sp.time ? { time } : {}), ...(sp.minutes ? { minutes: String(minutes) } : {}) }}
        />
      </>
    );
  }

  const changeClient = (
    <Link href={href({ client: null, type: null })} className="text-primary underline-offset-4 hover:underline">{t.newSession.change}</Link>
  );

  // ---- Step 2: how the client pays for it
  if (!type) {
    const { data: balances } = await supabase.from("client_package_balances").select("sessions_left")
      .eq("client_id", client.id).in("state", ["active", "upcoming"]);
    const left = (balances ?? []).reduce((n, b) => n + b.sessions_left, 0);
    return (
      <>
        <ToastOnLoad message={sp.ok as string | undefined} />
        <PageHeader title={client.full_name} backHref={href({ client: null, type: null })} subtitle={<>{when} · {changeClient}</>} />
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted-foreground">{t.newSession.pickType}</h2>
        <div className="grid gap-3">
          <KindLink href={href({ type: "single" })} icon={<Ticket className="size-5" />} title={t.newSession.single} hint={t.newSession.singleHint} />
          <KindLink
            href={href({ type: "membership" })}
            icon={<Repeat className="size-5" />}
            title={t.newSession.membership}
            hint={t.newSession.membershipHint}
            note={left ? t.newSession.left(left) : null}
          />
        </div>
      </>
    );
  }

  const kindTitle = type === "single" ? t.newSession.single : t.newSession.membership;
  const changeKind = (
    <Link href={href({ type: null })} className="text-primary underline-offset-4 hover:underline">{t.newSession.change}</Link>
  );

  // ---- Step 3: details
  let memberships: MembershipChoice[] = [];
  let templates: { id: string; name: string; session_count: number; validity_days: number | null; price: number | null }[] = [];
  if (type === "membership") {
    const [{ data: ms }, { data: tpl }] = await Promise.all([
      supabase.from("client_package_balances")
        .select("id, name, sessions_left, purchased_on, expires_on, state")
        .eq("client_id", client.id).in("state", ["active", "upcoming"]).gt("sessions_left", 0)
        .order("expires_on", { ascending: true, nullsFirst: false }),
      supabase.from("package_templates").select("id, name, session_count, validity_days, price")
        .eq("trainer_id", trainer.id).eq("is_active", true).order("name"),
    ]);
    const ids = (ms ?? []).map((m) => m.id);
    const { data: ahead } = ids.length
      ? await supabase.from("training_sessions").select("client_package_id")
          .in("client_package_id", ids).eq("status", "confirmed").gte("starts_at", new Date().toISOString())
      : { data: [] };
    const booked = new Map<string, number>();
    for (const s of ahead ?? []) booked.set(s.client_package_id!, (booked.get(s.client_package_id!) ?? 0) + 1);
    memberships = (ms ?? []).map((m) => ({
      id: m.id,
      name: m.name,
      left: m.sessions_left,
      booked: booked.get(m.id) ?? 0,
      from: m.purchased_on,
      until: m.expires_on,
    }));
    templates = tpl ?? [];
  }

  return (
    <>
      <ToastOnLoad message={sp.ok as string | undefined} />
      <PageHeader title={client.full_name} backHref={href({ type: null })} subtitle={<>{when} · {kindTitle} · {changeKind}</>} />
      <SessionForm
        type={type}
        clientId={client.id}
        date={date}
        time={time}
        minutes={minutes}
        currency={trainer.currency}
        sessionPrice={trainer.session_price}
        memberships={memberships}
        templates={templates}
      />
    </>
  );
}

function KindLink({ href, icon, title, hint, note }: { href: string; icon: React.ReactNode; title: string; hint: string; note?: string | null }) {
  return (
    <Link href={href} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4 hover:bg-muted/50">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/15 text-primary">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{title}</span>
        <span className="block text-sm text-muted-foreground">{hint}</span>
      </span>
      {note ? <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">{note}</span> : null}
      <ChevronRight className="size-4 text-muted-foreground" />
    </Link>
  );
}
