#!/bin/bash
# Publish the built site to the VPS (OpenLiteSpeed, CyberPanel website vistafarwell.in).
#
#   bash scripts/deploy-vps.sh             build and publish the app into public_html/farewell/
#   bash scripts/deploy-vps.sh --handoff   also turn the site's root into the hand-off page
#                                          (every old address forwards to vistanmamit.in/farewell/,
#                                          carrying the guest's pass). Only once the Worker is live.
#
# The public address is vistanmamit.in/farewell/: a Cloudflare Worker on vistanmamit.in passes
# /farewell/... on to https://vistafarwell.in/farewell/... here. The app is built with base
# '/farewell/' (vite.config.ts), so it never touches anything outside that folder.
# Uploads dist/ (minus the .br/.gz copies, which LiteSpeed makes itself) and swaps the new folder
# in at once so nobody loads half a deploy. Caching rules live in the site's vhost.conf
# (/farewell/assets/ a year, /farewell/models/ an hour, everything else always rechecked).
set -euo pipefail
HANDOFF=0; [ "${1:-}" = "--handoff" ] && HANDOFF=1
DOMAIN=vistafarwell.in
HOST=root@72.61.246.47
SSH=(ssh -i "$HOME/.ssh/lastwaltz_vps_ed25519" -o UserKnownHostsFile="$HOME/.ssh/lastwaltz_known_hosts" -o BatchMode=yes)
SCP=(scp -q -i "$HOME/.ssh/lastwaltz_vps_ed25519" -o UserKnownHostsFile="$HOME/.ssh/lastwaltz_known_hosts" -o BatchMode=yes)

cd "$(dirname "$0")/.."
# Never let a local .env / .env.local (dev and old-cloud settings) into a production build: an
# empty variable here wins over those files, and the app then uses PUBLIC_CONFIG (src/config.ts).
VITE_SUPABASE_URL= VITE_SUPABASE_ANON_KEY= VITE_SITE_URL= npm run build
[ -f dist/.htaccess ] && [ -f dist/moved.html ] || { echo "dist/.htaccess or dist/moved.html missing"; exit 1; }
grep -q '/farewell/assets/' dist/index.html || { echo "dist was not built for /farewell/"; exit 1; }
grep -rqE 'supabase.co|127.0.0.1:54321' dist/assets/*.js && { echo "dist points at a dev or old-cloud database - refusing to publish"; exit 1; }
grep -rq 'waltz-api.baddieai.cloud' dist/assets/*.js || { echo "dist does not use waltz-api.baddieai.cloud - refusing to publish"; exit 1; }

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
tar -czf "$TMP/site.tgz" --exclude='*.br' --exclude='*.gz' -C dist .
"${SCP[@]}" "$TMP/site.tgz" "$HOST:/tmp/lw-site-$DOMAIN.tgz"

"${SSH[@]}" "$HOST" bash -s -- "$DOMAIN" "$HANDOFF" <<'REMOTE'
set -euo pipefail
D=$1; HANDOFF=$2; ROOT=/home/$D/public_html; P=$ROOT/farewell; T=/tmp/lw-site-$D.tgz
[ -d "$ROOT" ] || { echo "no website for $D on this server"; exit 1; }
OWNER=$(stat -c %U "$ROOT")
reload=0

rm -rf "$P.new" "$P.old"; mkdir "$P.new"
tar -xzf "$T" -C "$P.new"; rm -f "$T"
# Keep the previous builds' files for a week: a guest whose tab opened before this publish still
# asks for them (each room is loaded when first visited), and deleting them left that guest on a
# black screen. Same names are never overwritten (-n); week-old leftovers are pruned.
if [ -d "$P/assets" ] && [ -d "$P.new/assets" ]; then
  cp -an "$P/assets/." "$P.new/assets/"
  find "$P.new/assets" -type f -mtime +7 -delete
fi
chown -R "$OWNER:$OWNER" "$P.new"
if [ -d "$P" ]; then
  cmp -s "$P/.htaccess" "$P.new/.htaccess" || reload=1
  mv "$P" "$P.old"; mv "$P.new" "$P"; rm -rf "$P.old"
else
  mv "$P.new" "$P"; reload=1
fi
echo "published $(find "$P" -type f | wc -l) files to $D/farewell/"

if [ "$HANDOFF" = 1 ]; then
  # the root becomes nothing but the hand-off page: every path outside /farewell/ forwards
  find "$ROOT" -mindepth 1 -maxdepth 1 ! -name farewell ! -name .well-known -exec rm -rf {} +
  cp "$P/moved.html" "$ROOT/index.html"
  cat > "$ROOT/.htaccess" <<'HT'
# Old address: everything outside /farewell/ shows the hand-off page (index.html), which forwards
# to vistanmamit.in/farewell/ and carries the guest's pass along.
RewriteEngine On
RewriteCond %{HTTPS} !on
RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [R=301,L]
RewriteCond %{REQUEST_URI} !^/farewell/
RewriteCond %{REQUEST_URI} !^/\.well-known/
RewriteCond %{REQUEST_URI} !^/index\.html$
RewriteRule ^ /index.html [L]
HT
  chown "$OWNER:$OWNER" "$ROOT/index.html" "$ROOT/.htaccess"
  reload=1
  echo "root is now the hand-off page"
fi

# LiteSpeed only re-reads .htaccess on a (graceful) reload
if [ $reload = 1 ]; then /usr/local/lsws/bin/lswsctrl restart >/dev/null 2>&1; sleep 3; echo "reloaded web server"; fi
for p in /farewell/ /farewell/entrance /farewell/pass /; do
  printf '  %-20s %s\n' "$p" "$(curl -s -o /dev/null -w '%{http_code}' --resolve "$D:443:127.0.0.1" "https://$D$p")"
done
REMOTE
