import { Input, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { getI18n } from "@/lib/i18n/server";
import { fmtDate, today } from "@/lib/time";
import type { Client } from "@/lib/types";

// Client information that both the trainer and the client see and can edit:
// phone, birth date, goals, health and injuries, emergency contact.

type Info = Pick<Client, "phone" | "birth_date" | "goals" | "health_notes" | "emergency_contact">;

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
      <Field label={opt(t.clients.goals)} htmlFor="goals">
        <Textarea id="goals" name="goals" rows={2} maxLength={2000} defaultValue={info?.goals ?? ""} />
      </Field>
      <Field label={opt(t.clients.health)} htmlFor="health_notes">
        <Textarea id="health_notes" name="health_notes" rows={2} maxLength={2000} defaultValue={info?.health_notes ?? ""} />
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
  if (client.goals) rows.push([t.clients.goals, client.goals]);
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
