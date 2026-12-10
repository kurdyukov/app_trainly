import { requireClient } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmtDateTime } from "@/lib/time";
import { PageHeader, Section, Empty } from "@/components/page-header";
import { MembershipCard, sortMemberships } from "@/components/membership-card";
import { Card } from "@/components/ui/card";

// Client portal: My Membership. Read-only; balances come from the ledger.
export default async function MyMembershipPage() {
  const { supabase, client, trainer } = await requireClient();
  const { t, locale } = await getI18n();
  const m = t.membership;
  const tz = trainer.timezone;

  const [{ data: memberships }, { data: uses }] = await Promise.all([
    supabase.from("client_package_balances").select("*").eq("client_id", client.id),
    supabase.from("package_transactions")
      .select("id, kind, sessions_delta, client_package_id, session_id, session_status, session:training_sessions(starts_at)")
      .eq("client_id", client.id)
      .in("kind", ["session_used", "session_returned"])
      .order("created_at", { ascending: false })
      .limit(60),
  ]);

  const sorted = sortMemberships(memberships ?? []);
  const current = sorted.filter((x) => x.state === "active" || x.state === "upcoming");
  const past = sorted.filter((x) => !(x.state === "active" || x.state === "upcoming"));
  const names = new Map(sorted.map((x) => [x.id, x.name]));

  // Sessions that still count: a use not undone by a later return.
  const net = new Map<string, number>();
  for (const u of uses ?? []) {
    const key = `${u.client_package_id}:${u.session_id}`;
    net.set(key, (net.get(key) ?? 0) + u.sessions_delta);
  }
  const seen = new Set<string>();
  const shown = (uses ?? []).filter((u) => {
    const key = `${u.client_package_id}:${u.session_id}`;
    if (u.kind !== "session_used" || (net.get(key) ?? 0) >= 0 || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => (b.session?.starts_at ?? "").localeCompare(a.session?.starts_at ?? ""));

  return (
    <>
      <PageHeader title={m.title} subtitle={t.client.yourTrainer(trainer.display_name)} />

      <Section>
        {current.length ? (
          <div className="grid gap-2">{current.map((x) => <MembershipCard key={x.id} m={x} />)}</div>
        ) : (
          <Empty>{m.clientEmpty}</Empty>
        )}
      </Section>

      {shown.length ? (
        <Section title={m.history}>
          <Card className="divide-y divide-border">
            {shown.slice(0, 20).map((u) => (
              <div key={u.id} className="flex items-center gap-3 p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{u.session ? fmtDateTime(u.session.starts_at, tz, locale) : m.kind.session_used}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {names.get(u.client_package_id)}
                    {u.session_status && u.session_status !== "completed" ? ` · ${t.session.status[u.session_status]}` : ""}
                  </div>
                </div>
                <div className="font-semibold tabular-nums">−1</div>
              </div>
            ))}
          </Card>
        </Section>
      ) : null}

      {past.length ? (
        <Section title={m.clientPast}>
          <div className="grid gap-2">{past.map((x) => <MembershipCard key={x.id} m={x} />)}</div>
        </Section>
      ) : null}
    </>
  );
}
