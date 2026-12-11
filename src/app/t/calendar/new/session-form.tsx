"use client";

import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n/client";
import { fmtMoney } from "@/lib/money";
import { fmtDate } from "@/lib/time";
import { cn } from "@/lib/utils";
import { createSession } from "../../actions";

export type MembershipChoice = {
  id: string;
  name: string;
  left: number;
  booked: number;
  from: string;
  until: string | null;
};

type Template = { id: string; name: string; session_count: number; validity_days: number | null; price: number | null };

const METHODS = ["cash", "bank_transfer", "card", "other"] as const;
const LENGTHS = [30, 45, 60, 90];

/** "YYYY-MM-DD" plus days. */
function plusDays(date: string, days: number) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}
function endClock(time: string, minutes: number) {
  const [h, m] = time.split(":").map(Number);
  const total = (h * 60 + m + minutes) % (24 * 60);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
const num = (s: string) => {
  const n = Number(s.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) && s.trim() !== "" ? n : null;
};
const round2 = (n: number) => String(Math.round(n * 100) / 100);

export function SessionForm({
  type,
  clientId,
  date: initialDate,
  time: initialTime,
  minutes: initialMinutes,
  currency,
  sessionPrice,
  memberships,
  templates,
}: {
  type: "single" | "membership";
  clientId: string;
  date: string;
  time: string;
  minutes: number;
  currency: string;
  sessionPrice: number | null;
  memberships: MembershipChoice[];
  templates: Template[];
}) {
  const { t, locale } = useI18n();
  const ns = t.newSession;
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState(initialTime);
  const [minutes, setMinutes] = useState(String(initialMinutes));
  const [paid, setPaid] = useState(false);
  const [price, setPrice] = useState(sessionPrice != null ? String(sessionPrice) : "");

  // Membership session
  const [packageId, setPackageId] = useState(memberships[0]?.id ?? "new");
  const [count, setCount] = useState("10");
  const [perSession, setPerSession] = useState(sessionPrice != null ? String(sessionPrice) : "");
  const [total, setTotal] = useState(sessionPrice != null ? round2(sessionPrice * 10) : "");
  const [totalTouched, setTotalTouched] = useState(false);
  const [name, setName] = useState("");
  const [from, setFrom] = useState(initialDate);
  const [until, setUntil] = useState(plusDays(initialDate, 29));

  const len = Number(minutes);
  const isNew = type === "membership" && packageId === "new";
  const shortDate = (d: string) => fmtDate(d, locale, { day: "numeric", month: "short", year: "numeric" });

  const recompute = (c: string, p: string) => {
    if (totalTouched) return;
    const cn_ = num(c), pn = num(p);
    setTotal(cn_ != null && pn != null ? round2(cn_ * pn) : "");
  };
  const fillFromTemplate = (id: string) => {
    const tpl = templates.find((x) => x.id === id);
    if (!tpl) return;
    setName(tpl.name);
    setCount(String(tpl.session_count));
    if (tpl.price != null) {
      setTotal(round2(tpl.price));
      setPerSession(round2(tpl.price / tpl.session_count));
      setTotalTouched(true);
    }
    setUntil(tpl.validity_days ? plusDays(from, tpl.validity_days - 1) : "");
  };
  const days = from && until && until >= from
    ? Math.round((Date.parse(until) - Date.parse(from)) / 86_400_000) + 1
    : null;

  const paidAmount = type === "single" ? num(price) : isNew ? num(total) : null;
  const showPayment = type === "single" || isNew;

  return (
    <ActionForm action={createSession}>
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="client_id" value={clientId} />

      <div className="grid grid-cols-2 gap-3">
        <Field label={t.session.date} htmlFor="date">
          <Input id="date" name="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Field label={t.session.time} htmlFor="time">
          <Input id="time" name="time" type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} required />
        </Field>
      </div>
      <Field label={t.session.duration} htmlFor="minutes" hint={len >= 10 && time ? ns.ends(endClock(time, len)) : undefined}>
        <div className="flex gap-2">
          <Input
            id="minutes"
            name="minutes"
            type="number"
            inputMode="numeric"
            min={10}
            max={480}
            step={5}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            className="w-24 shrink-0"
            required
          />
          <div className="flex flex-1 gap-1.5 overflow-x-auto">
            {LENGTHS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMinutes(String(m))}
                className={cn(
                  "h-11 min-w-12 flex-1 rounded-xl border border-border px-2 text-sm tabular-nums",
                  len === m ? "border-primary bg-primary/15 font-medium text-primary" : "hover:bg-muted",
                )}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      </Field>

      {type === "single" ? (
        <Field label={ns.price(currency)} htmlFor="price" hint={ns.priceHint}>
          <Input id="price" name="price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0" />
        </Field>
      ) : (
        <fieldset className="grid gap-2">
          <legend className="mb-1.5 text-sm font-medium">{ns.whichMembership}</legend>
          {memberships.map((m) => {
            const free = m.left - m.booked;
            const valid = date >= m.from && (!m.until || date <= m.until);
            return (
              <Choice key={m.id} name="package_id" value={m.id} checked={packageId === m.id} onChange={setPackageId}>
                <span className="block font-medium">{m.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {ns.left(m.left)}
                  {m.booked ? ` · ${ns.bookedAhead(m.booked)}` : ""}
                  {m.until ? ` · ${t.membership.until(shortDate(m.until))}` : ` · ${t.membership.noExpiry}`}
                </span>
                {!valid ? (
                  <span className="mt-0.5 block text-xs text-amber-700 dark:text-amber-400">{ns.notValidOnDay}</span>
                ) : free <= 0 ? (
                  <span className="mt-0.5 block text-xs text-amber-700 dark:text-amber-400">{ns.allBooked}</span>
                ) : null}
              </Choice>
            );
          })}
          <Choice name="package_id" value="new" checked={isNew} onChange={setPackageId}>
            <span className="flex items-center gap-1.5 font-medium text-primary"><Plus className="size-4" /> {ns.newMembership}</span>
          </Choice>

          {isNew ? (
            <div className="grid gap-4 rounded-2xl border border-border bg-card p-4">
              {templates.length ? (
                <Field label={ns.fromTemplate} htmlFor="template">
                  <NativeSelect id="template" defaultValue="" onChange={(e) => fillFromTemplate(e.target.value)}>
                    <option value="">{ns.templateNone}</option>
                    {templates.map((tpl) => <option key={tpl.id} value={tpl.id}>{tpl.name}</option>)}
                  </NativeSelect>
                </Field>
              ) : null}
              <div className="grid grid-cols-2 gap-3">
                <Field label={t.membership.startDate} htmlFor="purchased_on">
                  <Input id="purchased_on" name="purchased_on" type="date" value={from} onChange={(e) => setFrom(e.target.value)} required />
                </Field>
                <Field label={t.membership.expiryDate} htmlFor="expires_on" hint={days ? ns.validDays(days) : t.membership.noExpiry}>
                  <Input id="expires_on" name="expires_on" type="date" value={until} min={from} onChange={(e) => setUntil(e.target.value)} />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label={ns.sessionCount} htmlFor="session_count">
                  <Input
                    id="session_count"
                    name="session_count"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={1000}
                    value={count}
                    onChange={(e) => { setCount(e.target.value); recompute(e.target.value, perSession); }}
                    required
                  />
                </Field>
                <Field label={ns.pricePerSession(currency)} htmlFor="per_session">
                  <Input
                    id="per_session"
                    inputMode="decimal"
                    value={perSession}
                    onChange={(e) => { setPerSession(e.target.value); recompute(count, e.target.value); }}
                    placeholder="0"
                  />
                </Field>
              </div>
              <Field label={ns.total(currency)} htmlFor="total" hint={ns.totalHint}>
                <Input
                  id="total"
                  name="total"
                  inputMode="decimal"
                  value={total}
                  onChange={(e) => { setTotal(e.target.value); setTotalTouched(e.target.value.trim() !== ""); }}
                  placeholder="0"
                />
              </Field>
              <Field label={`${ns.name} (${t.common.optional})`} htmlFor="name">
                <Input
                  id="name"
                  name="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={ns.namePlaceholder(num(count) ?? 10)}
                  maxLength={100}
                />
              </Field>
            </div>
          ) : null}
        </fieldset>
      )}

      {showPayment ? (
        <fieldset className="grid gap-2">
          <legend className="mb-1.5 text-sm font-medium">{ns.payment}</legend>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
            {[false, true].map((v) => (
              <label
                key={String(v)}
                className={cn(
                  "flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg text-sm",
                  paid === v ? "bg-background font-medium shadow-xs" : "text-muted-foreground",
                  v && paid && "text-emerald-700 dark:text-emerald-400",
                )}
              >
                <input type="radio" name="paid" value={v ? "on" : ""} checked={paid === v} onChange={() => setPaid(v)} className="sr-only" />
                {v ? <Check className="size-4" /> : null}
                {v ? ns.paid : ns.notPaid}
                {v && paid && paidAmount ? <span className="tabular-nums">· {fmtMoney(paidAmount, currency, locale)}</span> : null}
              </label>
            ))}
          </div>
          {paid ? (
            <Field label={t.payments.method} htmlFor="method" hint={ns.paidHint}>
              <NativeSelect id="method" name="method" defaultValue="cash">
                {METHODS.map((m) => <option key={m} value={m}>{t.payments.methods[m]}</option>)}
              </NativeSelect>
            </Field>
          ) : null}
        </fieldset>
      ) : null}

      <Field label={`${t.session.location} (${t.common.optional})`} htmlFor="location">
        <Input id="location" name="location" />
      </Field>
      <Field label={`${t.session.notes} (${t.common.optional})`} htmlFor="notes">
        <Textarea id="notes" name="notes" rows={2} />
      </Field>
      <SubmitButton size="lg">{t.session.create}</SubmitButton>
    </ActionForm>
  );
}

function Choice({
  name,
  value,
  checked,
  onChange,
  children,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-2xl border bg-card p-3",
        checked ? "border-primary ring-1 ring-primary" : "border-border hover:bg-muted/50",
      )}
    >
      <input type="radio" name={name} value={value} checked={checked} onChange={() => onChange(value)} className="mt-1 size-4 accent-primary" />
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
}
