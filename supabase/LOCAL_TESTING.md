# Local testing credentials

These exist ONLY in the local Docker Supabase database (`supabase_db_farewell`). They are not valid on any hosted project.

- Organizer email: `organizer@lastwaltz.test`
- Password: `waltz-organizer-2026`

Create it again after a `supabase db reset`:

```sh
SERVICE=$(npx supabase status -o env | grep '^SERVICE_ROLE_KEY' | cut -d= -f2 | tr -d '"')
curl -X POST http://127.0.0.1:54321/auth/v1/admin/users -H "apikey: $SERVICE" -H "Authorization: Bearer $SERVICE" \
  -H "Content-Type: application/json" \
  -d '{"email":"organizer@lastwaltz.test","password":"waltz-organizer-2026","email_confirm":true}'
docker exec supabase_db_farewell psql -U postgres -c "insert into public.organizers(user_id) select id from auth.users where email='organizer@lastwaltz.test' on conflict do nothing;"
```

Never put the service role key in frontend code or commit it. Then open http://localhost:5173/admin.
