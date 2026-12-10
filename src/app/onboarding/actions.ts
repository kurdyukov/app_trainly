"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import type { ActionState } from "@/lib/types";

export async function createWorkspace(_: ActionState, form: FormData): Promise<ActionState> {
  const { supabase, user } = await requireUser();
  const { data: trainer, error } = await supabase
    .from("trainers")
    .insert({
      user_id: user.id,
      display_name: String(form.get("display_name") ?? "").trim(),
      business_name: String(form.get("business_name") ?? "").trim() || null,
    })
    .select("id")
    .single();
  if (error) return { error: await friendlyError(error) };

  if (form.get("default_hours") === "on") {
    await supabase.from("availability_rules").insert(
      [1, 2, 3, 4, 5].map((weekday) => ({
        trainer_id: trainer.id,
        weekday,
        start_time: "09:00",
        end_time: "18:00",
      })),
    );
  }
  redirect("/t");
}
