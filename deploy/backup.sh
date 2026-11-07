#!/usr/bin/env bash
# Nightly backup: a compressed Postgres dump plus the uploaded files. Keeps the last 14 days.
set -euo pipefail
OUT="$HOME/lastwaltz/backups"
STAMP=$(date +%Y%m%d-%H%M)
mkdir -p "$OUT"
sudo docker exec supabase-db pg_dump -U postgres -d postgres --no-owner | gzip > "$OUT/db-$STAMP.sql.gz"
# uploaded photos, portraits and voice whispers live in the storage volume
sudo tar -czf "$OUT/storage-$STAMP.tar.gz" -C "$HOME/lastwaltz/stack/volumes" storage 2>/dev/null || true
find "$OUT" -type f -mtime +14 -delete
echo "backup done: $OUT ($STAMP)"
