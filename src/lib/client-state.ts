import type { Client } from "@/lib/types";

/** Whether a client has an account yet: joined, invited (link still valid) or not invited. */
export function accountState(c: Pick<Client, "user_id" | "invite_expires_at">) {
  if (c.user_id) return "joined" as const;
  if (c.invite_expires_at && new Date(c.invite_expires_at) > new Date()) return "invited" as const;
  return "notInvited" as const;
}
