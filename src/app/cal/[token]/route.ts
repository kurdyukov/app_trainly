import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { supabaseEnv } from "@/lib/supabase/env";
import { buildCalendar, type IcsEvent } from "@/lib/ics";
import { getMessages, isLocale } from "@/lib/i18n";

// Calendar subscription link (iCal) for Google Calendar, Apple Calendar and
// Outlook. Their servers fetch it without a login: the secret token in the
// address is the key, and the database function returns only that calendar.

type Feed = {
  kind: "trainer" | "client";
  name: string;
  locale: string;
  events: {
    id: string;
    starts_at: string;
    ends_at: string;
    updated_at: string;
    title: string;
    location: string | null;
    notes: string | null;
  }[];
};

export async function GET(_request: Request, ctx: RouteContext<"/cal/[token]">) {
  const { token: raw } = await ctx.params;
  const token = raw.replace(/\.ics$/, "");
  const { url, key } = supabaseEnv();
  const supabase = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await supabase.rpc("calendar_feed", { p_token: token });
  if (error) {
    console.error("[cal]", error.code, error.message);
    return new Response("Calendar is not available right now", { status: 503 });
  }
  if (!data) return new Response("Not found", { status: 404 });

  const feed = data as unknown as Feed;
  const t = getMessages(isLocale(feed.locale) ? feed.locale : "en").calendarSync;
  const events: IcsEvent[] = feed.events.map((e) => ({
    uid: e.id,
    start: e.starts_at,
    end: e.ends_at,
    updated: e.updated_at,
    title: feed.kind === "client" ? t.eventTitleClient(e.title) : e.title,
    location: e.location,
    description: e.notes,
  }));
  const name = feed.kind === "client" ? t.calendarNameClient : t.calendarNameTrainer;
  const body = buildCalendar(name, events);
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="trainly.ics"',
      "Cache-Control": "private, max-age=900",
    },
  });
}
