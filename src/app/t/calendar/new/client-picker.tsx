"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChevronRight, Search, UserPlus } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { createClientForSession } from "../../actions";

type Row = { id: string; full_name: string; phone: string | null; email: string | null; href: string; note: string | null };

const initials = (name: string) => name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Search the trainer's clients, or add a new one and carry on with the session. */
export function ClientPicker({ clients, hidden }: { clients: Row[]; hidden: Record<string, string> }) {
  const { t } = useI18n();
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(clients.length === 0);

  const shown = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    if (!words.length) return clients;
    return clients.filter((c) => {
      const hay = fold(`${c.full_name} ${c.phone ?? ""} ${c.email ?? ""}`);
      const digits = (c.phone ?? "").replace(/\D/g, "");
      return words.every((w) => hay.includes(w) || (/^\d+$/.test(w) && digits.includes(w)));
    });
  }, [clients, q]);

  return (
    <div className="grid gap-3">
      {clients.length ? (
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t.newSession.search}
            aria-label={t.newSession.search}
            className="pl-9"
            autoComplete="off"
          />
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => setAdding((a) => !a)}
        aria-expanded={adding}
        className={cn(
          "flex items-center gap-3 rounded-2xl border border-dashed border-border p-3 text-left hover:bg-muted/50",
          adding && "border-primary/60",
        )}
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/15 text-primary"><UserPlus className="size-5" /></span>
        <span className="flex-1 font-medium text-primary">{t.newSession.newClient}</span>
      </button>

      {adding ? (
        <div className="rounded-2xl border border-border bg-card p-4">
          <ActionForm action={createClientForSession}>
            {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
            <Field label={t.clients.fullName} htmlFor="new_full_name">
              <Input id="new_full_name" name="full_name" defaultValue={shown.length ? "" : q} autoComplete="off" required autoFocus />
            </Field>
            <Field label={`${t.clients.phone} (${t.common.optional})`} htmlFor="new_phone">
              <Input id="new_phone" name="phone" type="tel" inputMode="tel" autoComplete="off" />
            </Field>
            <Field label={`${t.clients.email} (${t.common.optional})`} htmlFor="new_email" hint={t.newSession.newClientHint}>
              <Input id="new_email" name="email" type="email" inputMode="email" autoComplete="off" />
            </Field>
            <SubmitButton>{t.newSession.createClient}</SubmitButton>
          </ActionForm>
        </div>
      ) : null}

      {clients.length ? (
        shown.length ? (
          <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
            {shown.map((c) => (
              <Link key={c.id} href={c.href} className="flex items-center gap-3 p-3 hover:bg-muted/50">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-sm font-semibold">{initials(c.full_name)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{c.full_name}</span>
                  {c.phone || c.email ? <span className="block truncate text-xs text-muted-foreground">{c.phone || c.email}</span> : null}
                </span>
                {c.note ? <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{c.note}</span> : null}
                <ChevronRight className="size-4 text-muted-foreground" />
              </Link>
            ))}
          </div>
        ) : (
          <p className="rounded-2xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">{t.newSession.noMatch}</p>
        )
      ) : (
        <p className="text-center text-sm text-muted-foreground">{t.newSession.noClients}</p>
      )}
    </div>
  );
}
