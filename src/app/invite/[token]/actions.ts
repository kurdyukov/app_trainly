"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import type { ActionState } from "@/lib/types";

export async function acceptInvite(_: ActionState, form: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const { supabase } = await requireUser();
  const { error } = await supabase.rpc("accept_client_invite", { p_token: String(form.get("token") ?? "") });
  if (error) {
    if (error.code === "23505") return { error: t.invite.alreadyClient };
    return { error: t.invite.invalid };
  }
  redirect("/c");
}
