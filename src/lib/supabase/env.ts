// Both values are public by design (they are sent to the browser); the data is
// protected by Row Level Security in the database. Set them in Vercel under
// Project Settings > Environment Variables, and in .env.local for local runs.
export function supabaseEnv() {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!raw || !key) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. See README.md > Setup.",
    );
  }
  // Keep only "https://<project>.supabase.co": a copied URL often ends in
  // "/rest/v1/" or a slash, which makes every login call fail.
  return { url: new URL(raw).origin, key: key.trim() };
}
