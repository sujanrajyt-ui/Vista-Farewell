# Deploying The Last Waltz for free, permanently

```
Guests' phones ──► Cloudflare Pages (the website, free, unlimited bandwidth)
                         │
                         └──► Oracle Cloud Always Free server
                                 ├─ Caddy (free HTTPS)
                                 └─ Supabase (self-hosted): database, login, photo/voice storage, live updates
```

Nothing here pauses, expires or is capped by a plan. You own the server, so you also own the backups (a nightly job is installed).

> I wrote these steps and scripts but have **not** run them on a real Oracle server. They follow Supabase's official
> self-hosting setup, whose `.env` keys change between versions. If `docker compose up` complains about a missing
> variable, add it to `~/lastwaltz/stack/.env` (the official `.env.example` in that folder lists everything).

## 1. Oracle Cloud (about 15 minutes)

1. Create an account at <https://cloud.oracle.com> and choose a **home region close to your guests** (Mumbai or Hyderabad). It asks for a card to verify identity; the Always Free resources are never charged.
2. **Compute → Instances → Create instance**
   - Image: **Canonical Ubuntu 22.04** (aarch64)
   - Shape: **VM.Standard.A1.Flex**, **4 OCPU, 24 GB memory** (the Always Free maximum)
   - Boot volume: 100 GB. Add your SSH public key (or let Oracle generate one and download it).
   - If it says "out of capacity", try another availability domain, or retry in an hour or two. This is common.
3. **Open the web ports:** instance → subnet → **Security List → Add Ingress Rules**: source `0.0.0.0/0`, TCP, destination ports `80` and `443`. Do **not** open 5432 (the database).
4. **Stop Oracle reclaiming an idle free server:** Billing → **Upgrade to Pay As You Go**. You still pay nothing while you stay inside the free resources, and the server is never reclaimed for being idle. Add a **$0 budget alert** as a safeguard.

## 2. Install everything (about 10 minutes)

On your PC, in the project folder (replace the key path and IP):

```bash
scp -i ~/oracle.key -r deploy supabase/migrations ubuntu@<SERVER-IP>:~/
ssh -i ~/oracle.key ubuntu@<SERVER-IP>
bash ~/deploy/oracle-setup.sh <SERVER-IP-with-dashes>.sslip.io
```

Example: for IP `129.154.10.20`, use `129-154-10-20.sslip.io`. (If you own a domain, point an A record at the IP and use that name.)

The script installs Docker and Caddy, generates secrets, starts Supabase, gets an HTTPS certificate, applies all database migrations, and schedules nightly backups. At the end it prints your **API URL** and **anon key**.

Create your admin login:

```bash
bash ~/deploy/create-organizer.sh you@example.com 'a-strong-password'
```

## 3. Deploy the website to Cloudflare Pages (about 5 minutes)

1. Put the printed API URL and anon key into `src/config.ts` (`supabaseUrl`, `supabaseAnonKey`). These two are public by design. **Never** put the service-role key anywhere in the website.
2. Build and publish (the first command opens a browser window to sign in to Cloudflare; the account is free):

```bash
npx wrangler login
npm run build
npx wrangler pages deploy dist --project-name last-waltz
```

3. Cloudflare prints your address, `https://last-waltz.pages.dev`. Optionally add your own domain in the Cloudflare dashboard.
4. Set `siteUrl` in `src/config.ts` to that address, rebuild and redeploy once, so QR codes point at the right place.

## 4. Before the event

- Sign in at `/admin`. Under **Site music**, upload a track you have the rights to (guests hear it after tapping the speaker icon).
- Create the awards and nominees, and test a registration + check-in on a real phone (the camera scanner needs HTTPS, which you now have).
- Run one full rehearsal with a few friends' phones.
- Restore test: `gunzip -c ~/lastwaltz/backups/db-*.sql.gz | sudo docker exec -i supabase-db psql -U postgres` on a spare machine, at least once.

## What 1000 guests means for this setup

- Guest phones poll every 25 to 30 seconds instead of holding live connections, so the database is never swamped. Only `/admin` and `/projector` use live websockets.
- Rate limits count per phone, not per Wi-Fi address, so a crowded venue isn't blocked.
- Photos get a 420 px thumbnail, and the Eiffel model is 3.6 MB, so mobile data use stays small.
- An Always Free A1 server is comfortably larger than this load needs.

## Updating the site later

```bash
npm run build && npx wrangler pages deploy dist --project-name last-waltz
```

New database changes: add a file to `supabase/migrations/`, copy it to `~/migrations/` on the server, run `bash ~/deploy/apply-migrations.sh`.
