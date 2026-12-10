import Link from "next/link";
import { X } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Input } from "@/components/ui/input";
import { getI18n } from "@/lib/i18n/server";
import { fmtDateTime } from "@/lib/time";
import type { ActionState } from "@/lib/types";

/** Panel above the tab bar that confirms the chosen time. */
export async function ConfirmSlot({
  at,
  tz,
  closeHref,
  hint,
  submitLabel,
  action,
  hidden,
}: {
  at: string;
  tz: string;
  closeHref: string;
  hint: string;
  submitLabel: string;
  action: (s: ActionState, f: FormData) => Promise<ActionState>;
  hidden?: Record<string, string>;
}) {
  const { t, locale } = await getI18n();
  return (
    <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 px-3 pb-3">
      <div className="mx-auto max-w-xl rounded-2xl border border-border bg-card p-4 shadow-lg">
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <div className="text-xs text-muted-foreground">{t.client.confirmTitle}</div>
            <div className="text-lg font-semibold">{fmtDateTime(at, tz, locale)}</div>
          </div>
          <Link href={closeHref} scroll={false} className="rounded-full p-1.5 hover:bg-muted" aria-label={t.common.close}>
            <X className="size-5" />
          </Link>
        </div>
        <ActionForm action={action} className="gap-3">
          <input type="hidden" name="starts_at" value={at} />
          {Object.entries(hidden ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <Input name="note" placeholder={t.client.noteToTrainer} />
          <p className="text-xs text-muted-foreground">{hint}</p>
          <SubmitButton size="lg">{submitLabel}</SubmitButton>
        </ActionForm>
      </div>
    </div>
  );
}
