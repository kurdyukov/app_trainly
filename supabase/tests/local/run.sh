#!/usr/bin/env bash
# Runs the schema tests against a plain local Postgres (16+) with a minimal
# stand-in for Supabase's auth schema. Usage:
#   PGHOST=... PGPORT=... PGUSER=postgres ./supabase/tests/local/run.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"

fresh_db() {
  psql -q -d postgres -c "drop database if exists trainly_test" -c "create database trainly_test"
  psql -v ON_ERROR_STOP=1 -q -d trainly_test -f "$here/00_supabase_stub.sql" >/dev/null
  for m in "$here"/../../migrations/*.sql; do
    psql -v ON_ERROR_STOP=1 -q -d trainly_test -1 -f "$m"
  done
}

fresh_db
psql -d trainly_test -At -f "$here/10_booking_rules_test.sql" 2>&1 | grep -E "NOTICE|ERROR|PASSED"
PGDATABASE=trainly_test bash "$here/20_concurrency_test.sh"

fresh_db
psql -d trainly_test -At -f "$here/30_memberships_test.sql" 2>&1 | grep -E "NOTICE|ERROR|PASSED"

fresh_db
psql -d trainly_test -At -f "$here/40_client_profile_test.sql" 2>&1 | grep -E "NOTICE|ERROR|PASSED"

fresh_db
psql -d trainly_test -At -f "$here/50_payments_test.sql" 2>&1 | grep -E "NOTICE|ERROR|PASSED"

fresh_db
psql -d trainly_test -At -f "$here/60_recurring_test.sql" 2>&1 | grep -E "NOTICE|ERROR|PASSED"

fresh_db
psql -d trainly_test -At -f "$here/70_session_moved_test.sql" 2>&1 | grep -E "NOTICE|ERROR|PASSED"

fresh_db
psql -d trainly_test -At -f "$here/80_session_booking_types_test.sql" 2>&1 | grep -E "NOTICE|ERROR|PASSED"

fresh_db
psql -d trainly_test -At -f "$here/90_training_plans_test.sql" 2>&1 | grep -E "NOTICE|ERROR|PASSED"

fresh_db
psql -d trainly_test -At -f "$here/95_training_library_test.sql" 2>&1 | grep -E "NOTICE|ERROR|PASSED"
