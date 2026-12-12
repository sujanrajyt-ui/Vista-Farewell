#!/usr/bin/env bash
# Save the second Brevo account's API key (used only for sign-up and pass codes) on the server.
# The key is typed at a hidden prompt and goes straight to the database: it is never shown,
# never written to a file and never kept in this repository.
#   bash scripts/set-otp-key.sh          save or replace the key
#   bash scripts/set-otp-key.sh --clear  remove it (codes go back to the main account)
set -euo pipefail
source "$HOME/.ssh/lw.sh"

if [ "${1:-}" = "--clear" ]; then
  lw "docker exec -i supabase-db psql -U postgres -d postgres -X -q -c \"delete from private.secrets where name = 'otp_api_key'\"" </dev/null
  echo "Removed. Codes now go through the main Brevo account."
  exit 0
fi

read -rsp "Paste the second Brevo account's API key (hidden): " KEY; echo
KEY=$(printf '%s' "$KEY" | tr -d '[:space:]')
if ! [[ "$KEY" =~ ^[A-Za-z0-9_-]{20,}$ ]]; then echo "That doesn't look like a Brevo API key. Nothing saved."; exit 1; fi

printf '%s' "$KEY" | lw 'K=$(cat); printf "insert into private.secrets (name, value) values ('"'"'otp_api_key'"'"', '"'"'%s'"'"') on conflict (name) do update set value = excluded.value;\n" "$K" | docker exec -i supabase-db psql -U postgres -d postgres -X -q -v ON_ERROR_STOP=1 && echo saved'
unset KEY
echo "Done. Sign-up and pass codes now go through the second Brevo account."
