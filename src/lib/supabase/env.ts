// Both values are public by design (they are sent to the browser); the data is
// protected by Row Level Security in the database. Set them in Vercel under
// Project Settings > Environment Variables, and in .env.local for local runs.
export function supabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. See README.md > Setup.",
    );
  }
  return { url, key };
}
