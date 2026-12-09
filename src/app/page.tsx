import { redirect } from "next/navigation";
import { getClientCard, getTrainer } from "@/lib/auth";

// Sends each person to their part of the app.
export default async function Home() {
  if (await getTrainer()) redirect("/t");
  if (await getClientCard()) redirect("/c");
  redirect("/onboarding");
}
