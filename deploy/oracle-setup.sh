#!/usr/bin/env bash
# One-shot setup of a self-hosted Supabase on an Oracle Cloud Always Free Ubuntu server.
#
#   scp -i <key> -r deploy supabase/migrations ubuntu@<SERVER-IP>:~/
#   ssh -i <key> ubuntu@<SERVER-IP>
#   bash ~/deploy/oracle-setup.sh <SERVER-IP-with-dashes>.sslip.io     # e.g. 129-154-10-20.sslip.io
#
# sslip.io gives a free hostname that points at your IP, so Caddy can get a real HTTPS
# certificate without you owning a domain. If you own one, point an A record at the server
# and pass that name instead.
set -euo pipefail

DOMAIN="${1:?usage: oracle-setup.sh <api-hostname>   e.g. 129-154-10-20.sslip.io}"
HOME_DIR="$HOME/lastwaltz"
mkdir -p "$HOME_DIR/backups"

echo "==> Installing Docker, Caddy and git"
if ! command -v docker >/dev/null; then curl -fsSL https://get.docker.com | sudo sh; fi
sudo apt-get update -y && sudo apt-get install -y git caddy iptables-persistent curl

echo "==> Opening ports 80/443 on the server firewall (also open them in the Oracle security list!)"
sudo iptables -C INPUT -p tcp --dport 80 -j ACCEPT 2>/dev/null || sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -C INPUT -p tcp --dport 443 -j ACCEPT 2>/dev/null || sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save || true

echo "==> Fetching Supabase's official docker files"
cd "$HOME_DIR"
[ -d supabase-src ] || git clone --depth 1 https://github.com/supabase/supabase.git supabase-src
mkdir -p stack
cp -rn supabase-src/docker/. stack/
cd stack

echo "==> Generating secrets (kept in ~/lastwaltz/stack/keys.env)"
if [ ! -f keys.env ]; then
  cp "$HOME/deploy/gen-keys.mjs" ./gen-keys.mjs
  sudo docker run --rm -v "$PWD":/w node:20-alpine node /w/gen-keys.mjs > keys.env
  chmod 600 keys.env
fi
[ -f .env ] || cp .env.example .env
set_env() { # KEY VALUE: replace if present, else append
  local k="$1" v="$2"
  if grep -q "^${k}=" .env; then sed -i "s|^${k}=.*|${k}=${v}|" .env; else echo "${k}=${v}" >> .env; fi
}
while IFS='=' read -r k v; do [ -n "$k" ] && set_env "$k" "$v"; done < keys.env
set_env SUPABASE_PUBLIC_URL "https://${DOMAIN}"
set_env API_EXTERNAL_URL "https://${DOMAIN}"
set_env SITE_URL "https://${DOMAIN}"
# organizers sign in with email + password, with no confirmation email
set_env ENABLE_EMAIL_AUTOCONFIRM true
set_env DISABLE_SIGNUP true
set_env ENABLE_ANONYMOUS_USERS false
set_env FILE_SIZE_LIMIT 20971520

echo "==> Starting Supabase (first start pulls ~2 GB of images)"
sudo docker compose pull
sudo docker compose up -d

echo "==> HTTPS reverse proxy (Caddy) for https://${DOMAIN}"
sudo tee /etc/caddy/Caddyfile >/dev/null <<EOF
${DOMAIN} {
  encode zstd gzip
  reverse_proxy localhost:8000
}
EOF
sudo systemctl restart caddy

echo "==> Waiting for the database"
for i in $(seq 1 60); do
  sudo docker exec supabase-db pg_isready -U postgres >/dev/null 2>&1 && break || sleep 5
done

echo "==> Applying the Last Waltz database migrations"
bash "$HOME/deploy/apply-migrations.sh"

echo "==> Nightly backups at 03:30"
( crontab -l 2>/dev/null | grep -v lastwaltz-backup; echo "30 3 * * * bash $HOME/deploy/backup.sh # lastwaltz-backup" ) | crontab -

ANON=$(grep '^ANON_KEY=' keys.env | cut -d= -f2)
cat <<DONE

================ DONE ================
API URL        : https://${DOMAIN}
Anon (public)  : ${ANON}
Studio login   : https://${DOMAIN}  (user: organizer, password in ~/lastwaltz/stack/keys.env -> DASHBOARD_PASSWORD)

Next, on your PC: put the API URL and anon key into src/config.ts, rebuild and deploy to Cloudflare Pages.
Then create an organizer account:  bash ~/deploy/create-organizer.sh you@example.com 'a-strong-password'
Keep ~/lastwaltz/stack/keys.env private (it contains the service-role key).
DONE
