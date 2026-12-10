"use client";

import { useActionState } from "react";
import { Copy, Link2, Share } from "lucide-react";
import { toast } from "sonner";
import { SubmitButton } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/client";
import { createInvite } from "../../actions";

/** Creates an invite link and offers the iPhone share sheet (Messages, WhatsApp...). */
export function InviteLink({ clientId, trainerName, hasLink }: { clientId: string; trainerName: string; hasLink: boolean }) {
  const { t } = useI18n();
  const [state, action] = useActionState(createInvite, null);
  const link = state?.data?.link;

  async function share() {
    if (!link) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: t.app.name, text: t.clients.invite.shareText(trainerName), url: link });
      } catch {
        /* closed the share sheet */
      }
    } else {
      await copy();
    }
  }
  async function copy() {
    if (!link) return;
    await navigator.clipboard.writeText(link);
    toast.success(t.common.copied);
  }

  return (
    <div className="grid gap-3">
      {link ? (
        <>
          <div className="break-all rounded-xl bg-muted p-3 font-mono text-xs">{link}</div>
          <div className="grid grid-cols-2 gap-3">
            <Button onClick={share}><Share /> {t.common.share}</Button>
            <Button variant="outline" onClick={copy}><Copy /> {t.common.copy}</Button>
          </div>
        </>
      ) : (
        <form action={action}>
          <input type="hidden" name="id" value={clientId} />
          <SubmitButton className="w-full" variant={hasLink ? "outline" : "default"}>
            <Link2 /> {hasLink ? t.clients.invite.recreate : t.clients.invite.create}
          </SubmitButton>
        </form>
      )}
      {state?.error ? <p className="text-sm text-red-600">{state.error}</p> : null}
    </div>
  );
}
