# Trainly

Web app for personal trainers: clients, calendar, booking (prototype), then memberships, payments and workout programs.

Stack: Next.js + TypeScript, Tailwind + shadcn/ui, Supabase (Postgres, Auth, Row Level Security), Vercel.

- Database schema and rules: [docs/database-schema.md](docs/database-schema.md)
- Migrations: `supabase/migrations/`
- Schema tests (plain Postgres, no Supabase needed): `supabase/tests/local/run.sh`
