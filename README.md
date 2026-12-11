# Trainly

Web app for personal trainers: clients, calendar, booking (prototype), then memberships, payments and workout programs.

Stack: Next.js 16 + TypeScript, Tailwind CSS (shadcn/ui-style components), Supabase (Postgres, Auth, Row Level Security), Vercel.

- Database schema and rules: [docs/database-schema.md](docs/database-schema.md)
- Migrations: `supabase/migrations/`
- Schema tests (plain Postgres, no Supabase needed): `supabase/tests/local/run.sh`

## What the prototype does

| Who | Screens |
|---|---|
| Trainer (`/t`) | Today (dashboard), week Calendar, Permanent sessions (weekly slots, kept 8 weeks ahead), Clients (add, edit, invite link), Requests (approve / reject new bookings and moves), Memberships (templates; sell, adjust, extend, cancel; history), Settings (grouped menu: profile; working hours, time off, booking and cancellation rules; membership templates, session price; phone calendar; language) |
| Client (`/c`) | Schedule (upcoming, past, own requests), Book (free times only), Ask to move a session, Membership (balances and used sessions), Profile (incl. phone calendar link) |

Anyone who signs up without an invite link becomes a trainer (gets their own workspace). Clients join only through an invite link from their trainer.

Times are shown in the trainer's timezone (Europe/Prague). The app speaks English, Czech and Russian: see [docs/languages.md](docs/languages.md).

## Setup

### 1. Environment variables

Two values from Supabase: **Project Settings → API Keys** (and **Data API** for the URL).

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL, e.g. `https://abcd.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key (`sb_publishable_...`). The legacy anon key also works. |

Both are public by design (the browser sees them). Data is protected by Row Level Security. Never put the secret / service-role key in this app.

On Vercel: **Project → Settings → Environment Variables**, for Production and Preview. Locally: a `.env.local` file (git ignores it).

### 2. Supabase Auth URLs

**Authentication → URL Configuration**:
- Site URL: the Vercel production address, e.g. `https://trainly.vercel.app`
- Redirect URLs: add `https://*.vercel.app/**` (preview links) and `http://localhost:3000/**`

These make the "confirm your email" link land back in the app.

### 3. Run locally

```bash
npm install
npm run dev        # http://localhost:3000
npm run lint
npm run build
```

Regenerate database types after a schema change:
`npx supabase gen types typescript --project-id <id> --schema public > src/lib/supabase/database.types.ts`
