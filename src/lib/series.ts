import { addDays, isoWeekday, localDate } from "@/lib/time";
import type { MembershipBalance } from "@/lib/types";

/** The first date on or after `date` that falls on the ISO weekday (1 = Monday). */
export function firstOnOrAfter(date: string, weekday: number): string {
  return addDays(date, (weekday - isoWeekday(date) + 7) % 7);
}

/** Whole days from a to b ("YYYY-MM-DD"). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export type Coverage = { total: number; covered: number; lastCoveredDay: string | null };

/**
 * How many of the client's next `upcoming` sessions their memberships cover,
 * using the same rule as the database when a session is done: the membership
 * valid on that day with sessions left that expires first. Confirmed sessions
 * in the past that are not marked yet count first, because they will use a
 * session when they are marked as done. Nothing is deducted here.
 */
export function membershipCoverage(
  confirmed: { starts_at: string }[],
  memberships: MembershipBalance[],
  tz: string,
  upcoming = 8,
): Coverage {
  const left = new Map<string, number>();
  const usable = memberships.filter((m) => m.state === "active" || m.state === "upcoming");
  for (const m of usable) left.set(m.id, m.sessions_left);
  const order = [...usable].sort(
    (a, b) =>
      (a.expires_on ?? "9999-12-31").localeCompare(b.expires_on ?? "9999-12-31") ||
      a.purchased_on.localeCompare(b.purchased_on) ||
      a.created_at.localeCompare(b.created_at),
  );
  const now = Date.now();
  let total = 0;
  let covered = 0;
  let lastCoveredDay: string | null = null;
  for (const s of [...confirmed].sort((a, b) => a.starts_at.localeCompare(b.starts_at))) {
    const day = localDate(s.starts_at, tz);
    const pick = order.find(
      (m) => (left.get(m.id) ?? 0) > 0 && m.purchased_on <= day && (!m.expires_on || m.expires_on >= day),
    );
    if (pick) left.set(pick.id, (left.get(pick.id) ?? 0) - 1);
    if (new Date(s.starts_at).getTime() <= now) continue;
    if (pick) lastCoveredDay = day;
    if (total < upcoming) {
      total++;
      if (pick) covered++;
    }
  }
  return { total, covered, lastCoveredDay };
}
