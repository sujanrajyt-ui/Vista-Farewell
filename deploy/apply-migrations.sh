#!/usr/bin/env bash
# Applies every file in ~/migrations (copied from supabase/migrations) once, in order.
set -euo pipefail
DIR="${1:-$HOME/migrations}"
psql_db() { sudo docker exec -i supabase-db psql -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }

psql_db -q <<'SQL'
create table if not exists public._lw_migrations (name text primary key, applied_at timestamptz default now());
SQL

for f in $(ls "$DIR"/*.sql | sort); do
  name=$(basename "$f")
  if psql_db -tAc "select 1 from public._lw_migrations where name = '$name'" | grep -q 1; then
    echo "skip   $name (already applied)"
    continue
  fi
  echo "apply  $name"
  psql_db -q < "$f"
  psql_db -q -c "insert into public._lw_migrations(name) values ('$name')"
done
echo "migrations up to date"
