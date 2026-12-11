import { Input, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { getI18n } from "@/lib/i18n/server";
import { fmtDate, today } from "@/lib/time";
import { bmi } from "@/lib/body";
import { intlLocale, type Locale } from "@/lib/i18n";
import type { Client } from "@/lib/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

// Client information that both the trainer and the client see and can edit:
// phone, birth date, start weight, height, goals, target weight, health and
// injuries, emergency contact.

type Info = Pick<
  Client,
  "phone" | "birth_date" | "goals" | "health_notes" | "emergency_contact" | "start_weight_kg" | "height_cm" | "target_weight_kg"
>;

/** "82,5" / "82.5": up to one decimal, in the reader's language. */
function fmtNum(n: number, locale: Locale) {
  return new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 1 }).format(n);
}

/** Full years between a "YYYY-MM-DD" birth date and a "YYYY-MM-DD" day. */
export function ageOn(birthDate: string, day: string): number {
  const [by, bm, bd] = birthDate.split("-").map(Number);
  const [y, m, d] = day.split("-").map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

export async function ClientInfoFields({ info, withPhone = true }: { info?: Partial<Info> | null; withPhone?: boolean }) {
  const { t } = await getI18n();
  const opt = (label: string) => `${label} (${t.common.optional})`;
  return (
    <>
      {withPhone ? (
        <Field label={opt(t.clients.phone)} htmlFor="phone">
          <Input id="phone" name="phone" type="tel" inputMode="tel" defaultValue={info?.phone ?? ""} autoComplete="off" />
        </Field>
      ) : null}
      <Field label={opt(t.clients.birthDate)} htmlFor="birth_date">
        <Input id="birth_date" name="birth_date" type="date" min="1900-01-01" max={today("UTC")} defaultValue={info?.birth_date ?? ""} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t.clients.startWeight} htmlFor="start_weight_kg">
          <Input id="start_weight_kg" name="start_weight_kg" type="number" inputMode="decimal" min={20} max={400} step={0.1} defaultValue={info?.start_weight_kg ?? ""} />
        </Field>
        <Field label={t.clients.height} htmlFor="height_cm">
          <Input id="height_cm" name="height_cm" type="number" inputMode="decimal" min={50} max={250} step={0.1} defaultValue={info?.height_cm ?? ""} />
        </Field>
      </div>
      <Field label={opt(t.clients.goals)} htmlFor="goals">
        <Textarea id="goals" name="goals" rows={2} maxLength={2000} placeholder={t.clients.goalsPlaceholder} defaultValue={info?.goals ?? ""} />
      </Field>
      <Field label={t.clients.targetWeight} htmlFor="target_weight_kg">
        <Input id="target_weight_kg" name="target_weight_kg" type="number" inputMode="decimal" min={20} max={400} step={0.1} defaultValue={info?.target_weight_kg ?? ""} />
      </Field>
      <Field label={opt(t.clients.health)} htmlFor="health_notes">
        <Textarea id="health_notes" name="health_notes" rows={2} maxLength={2000} placeholder={t.clients.healthPlaceholder} defaultValue={info?.health_notes ?? ""} />
      </Field>
      <Field label={opt(t.clients.emergencyContact)} htmlFor="emergency_contact">
        <Input id="emergency_contact" name="emergency_contact" maxLength={200} defaultValue={info?.emergency_contact ?? ""} autoComplete="off" />
      </Field>
    </>
  );
}

/** Read-only summary for the trainer's client page. */
export async function ClientInfoCard({ client, tz }: { client: Client; tz: string }) {
  const { t, locale } = await getI18n();
  const rows: [string, React.ReactNode][] = [];
  if (client.phone) rows.push([t.clients.phone, <a key="p" href={`tel:${client.phone}`} className="text-primary">{client.phone}</a>]);
  if (client.email) rows.push([t.clients.email, <a key="e" href={`mailto:${client.email}`} className="break-all text-primary">{client.email}</a>]);
  if (client.birth_date) {
    const date = fmtDate(client.birth_date, locale, { day: "numeric", month: "long", year: "numeric" });
    rows.push([t.clients.birthDate, `${date} · ${t.clients.age(ageOn(client.birth_date, today(tz)))}`]);
  }
  const body = [
    client.height_cm != null ? t.clients.cm(fmtNum(client.height_cm, locale)) : null,
    client.start_weight_kg != null ? t.clients.kg(fmtNum(client.start_weight_kg, locale)) : null,
  ].filter(Boolean);
  if (body.length) rows.push([t.clients.bodyLabel, body.join(" · ")]);
  if (client.goals) rows.push([t.clients.goals, client.goals]);
  if (client.target_weight_kg != null) rows.push([t.clients.targetLabel, t.clients.kg(fmtNum(client.target_weight_kg, locale))]);
  if (client.health_notes) rows.push([t.clients.health, client.health_notes]);
  if (client.emergency_contact) rows.push([t.clients.emergencyContact, client.emergency_contact]);

  return (
    <Card className="grid gap-3 p-4 text-sm">
      {rows.length ? (
        <dl className="grid gap-3">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="whitespace-pre-line">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="text-muted-foreground">{t.clients.noInfo}</p>
      )}
      <p className="border-t border-border pt-3 text-xs text-muted-foreground">{t.clients.infoShared}</p>
    </Card>
  );
}

/**
 * Three tiles under the profile: sessions done, BMI (from start weight and
 * height) and start weight. A dash where there is nothing to show yet.
 */
export async function ClientStats({ client, sessionsDone }: { client: Info; sessionsDone: number }) {
  const { t, locale } = await getI18n();
  const index = bmi(client.start_weight_kg, client.height_cm);
  const tiles: [string, string][] = [
    [t.clients.stats.sessions, String(sessionsDone)],
    [t.clients.stats.bmi, index != null ? fmtNum(index, locale) : "—"],
    [t.clients.stats.start, client.start_weight_kg != null ? t.clients.kg(fmtNum(client.start_weight_kg, locale)) : "—"],
  ];
  return (
    <div className="grid grid-cols-3 gap-2">
      {tiles.map(([label, value]) => (
        <Card key={label} className="grid gap-1 p-3 text-center">
          <div className="truncate text-xs text-muted-foreground">{label}</div>
          <div className="text-lg font-semibold tabular-nums text-primary">{value}</div>
        </Card>
      ))}
    </div>
  );
}

/**
 * How many sessions the client has done: marked completed, or confirmed and
 * already over (trainers often don't mark them). Count only.
 */
export function sessionsDoneQuery(supabase: SupabaseClient<Database>, clientId: string, nowIso: string) {
  return supabase
    .from("training_sessions")
    .select("id", { count: "exact", head: true })
    .eq("client_id", clientId)
    .or(`status.eq.completed,and(status.eq.confirmed,ends_at.lt.${nowIso})`);
}
