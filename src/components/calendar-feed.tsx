"use client";

import { CalendarPlus, Copy, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Button, buttonVariants } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/client";
import type { ActionState } from "@/lib/types";

/**
 * The private calendar subscription link: one tap adds it to Google Calendar
 * or to the phone's calendar (Apple Calendar, Outlook read webcal:// links).
 */
export function CalendarFeed({
  url,
  reset,
}: {
  url: string | null;
  reset: (state: ActionState, form: FormData) => Promise<ActionState>;
}) {
  const { t } = useI18n();
  const c = t.calendarSync;
  if (!url) {
    return (
      <ActionForm action={reset}>
        <SubmitButton><CalendarPlus /> {c.create}</SubmitButton>
      </ActionForm>
    );
  }
  const webcal = url.replace(/^https?:\/\//, "webcal://");
  const google = `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`;

  async function copy() {
    await navigator.clipboard.writeText(url!);
    toast.success(t.common.copied);
  }

  return (
    <div className="grid gap-3">
      <div className="grid gap-2">
        <a href={google} target="_blank" rel="noreferrer" className={buttonVariants()}><CalendarPlus /> {c.google}</a>
        <a href={webcal} className={buttonVariants({ variant: "outline" })}><CalendarPlus /> {c.apple}</a>
        <Button variant="outline" onClick={copy}><Copy /> {c.copyLink}</Button>
      </div>
      <p className="text-xs text-muted-foreground">{c.privateHint}</p>
      <details>
        <summary className="cursor-pointer text-xs text-muted-foreground">{c.reset}…</summary>
        <ActionForm action={reset} className="mt-2 gap-2">
          <p className="text-xs text-muted-foreground">{c.resetHint}</p>
          <SubmitButton size="sm" variant="outline"><RefreshCw /> {c.reset}</SubmitButton>
        </ActionForm>
      </details>
    </div>
  );
}
