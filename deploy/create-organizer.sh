#!/usr/bin/env bash
# Creates an organizer (admin) account and grants it organizer rights.
#   bash ~/deploy/create-organizer.sh you@example.com 'a-strong-password'
set -euo pipefail
EMAIL="${1:?email}"; PASSWORD="${2:?password (min 8 chars)}"
cd "$HOME/lastwaltz/stack"
SERVICE=$(grep '^SERVICE_ROLE_KEY=' keys.env | cut -d= -f2)

RESP=$(curl -sS -X POST "http://localhost:8000/auth/v1/admin/users" \
  -H "apikey: $SERVICE" -H "Authorization: Bearer $SERVICE" -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\",\"email_confirm\":true}")
ID=$(echo "$RESP" | grep -o '"id":"[0-9a-f-]\{36\}"' | head -1 | cut -d'"' -f4)
[ -n "$ID" ] || { echo "Could not create the user: $RESP"; exit 1; }

sudo docker exec -i supabase-db psql -U postgres -d postgres -q \
  -c "insert into public.organizers (user_id, display_name) values ('$ID', '$EMAIL') on conflict do nothing;"
echo "Organizer created: $EMAIL  (sign in at /admin on your site)"
