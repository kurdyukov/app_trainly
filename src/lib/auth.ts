import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

/** The logged-in user, or a redirect to the login page. */
export const requireUser = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  return { supabase, user: data.user };
});

/** The trainer workspace of the logged-in user, or null. */
export const getTrainer = cache(async () => {
  const { supabase, user } = await requireUser();
  const { data } = await supabase.from("trainers").select("*").eq("user_id", user.id).maybeSingle();
  return data;
});

export async function requireTrainer() {
  const trainer = await getTrainer();
  if (!trainer) redirect("/");
  const { supabase, user } = await requireUser();
  return { supabase, user, trainer };
}

/**
 * The client card of the logged-in user (with their trainer). The prototype
 * assumes one trainer per client; with several, the first active card is used.
 */
export const getClientCard = cache(async () => {
  const { supabase, user } = await requireUser();
  const { data } = await supabase
    .from("clients")
    .select("*, trainer:trainers(*)")
    .eq("user_id", user.id)
    .eq("status", "active")
    .order("joined_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  return data;
});

export async function requireClient() {
  const card = await getClientCard();
  if (!card || !card.trainer) redirect("/");
  const { supabase, user } = await requireUser();
  return { supabase, user, client: card, trainer: card.trainer };
}
