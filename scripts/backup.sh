#!/usr/bin/env bash
# Daily backup of the Postgres database and the uploads volume.
# Runs on the server (via .github/workflows/backup.yml). DB credentials come
# from the server's .env, which is not in git.
set -euo pipefail

APP_DIR="/opt/apps/projects/tawasul"
BACKUP_DIR="$APP_DIR/backups"
KEEP_DAYS=14

cd "$APP_DIR"
mkdir -p "$BACKUP_DIR"

set -a
# shellcheck disable=SC1091
. ./.env
set +a
: "${POSTGRES_USER:=tawasul}"
: "${POSTGRES_DB:=tawasul_db}"
: "${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}"

STAMP="$(date -u +%Y%m%d-%H%M%S)"
DB_FILE="$BACKUP_DIR/db-$STAMP.sql.gz"
UPLOADS_FILE="$BACKUP_DIR/uploads-$STAMP.tar.gz"

# Database dump.
docker exec -e PGPASSWORD="$POSTGRES_PASSWORD" tawasul_postgres \
  pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges \
  | gzip > "$DB_FILE"

# Uploads volume (profile photos).
docker run --rm \
  -v tawasul_uploads_data:/data:ro \
  -v "$BACKUP_DIR":/backup \
  alpine tar czf "/backup/uploads-$STAMP.tar.gz" -C /data .

# Integrity check: both archives must decompress cleanly.
gzip -t "$DB_FILE"
tar tzf "$UPLOADS_FILE" > /dev/null

# Retention: drop local backups older than KEEP_DAYS days.
find "$BACKUP_DIR" -name 'db-*.sql.gz' -mtime +"$KEEP_DAYS" -delete
find "$BACKUP_DIR" -name 'uploads-*.tar.gz' -mtime +"$KEEP_DAYS" -delete

echo "BACKUP_DB_FILE=$DB_FILE"
echo "BACKUP_UPLOADS_FILE=$UPLOADS_FILE"
echo "Backup complete."
