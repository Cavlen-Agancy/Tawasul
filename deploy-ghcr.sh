#!/usr/bin/env bash
# Production deploy for Tawasul. The image is built by GitHub Actions and pushed
# to GHCR. This script NEVER builds: it pulls the given image, backs up the DB,
# migrates, recreates the app and waits for health. If the new app is not
# healthy it rolls back to the image that was running before (tag
# tawasul-app:previous).
#
# Required env:  TAWASUL_IMAGE  ghcr.io/cavlen-agancy/tawasul:<sha>
# Optional env:  GHCR_USER      with the GHCR token on stdin, logs in before pull
set -euo pipefail
cd "$(dirname "$0")"

: "${TAWASUL_IMAGE:?TAWASUL_IMAGE is required (ghcr.io/cavlen-agancy/tawasul:<tag>)}"
export TAWASUL_IMAGE

COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.ghcr.yml}"
APP_CONTAINER="tawasul_app"
MIGRATE_CONTAINER="tawasul_migrate"
DB_CONTAINER="tawasul_postgres"
LOCK="/var/lock/tawasul-deploy.lock"
WAIT_SECONDS=150
LOGS_LINES=40

exec 9>"$LOCK"
flock 9

step() { echo -e "\n==> $1"; }
compose() { docker compose -f "$COMPOSE_FILE" "$@"; }

[ -f .env ] || { echo "Missing .env next to deploy script. Aborting."; exit 1; }

# The image running right now is the rollback target.
PREV_ID="$(docker inspect -f '{{.Image}}' "$APP_CONTAINER" 2>/dev/null || true)"
if [ -n "$PREV_ID" ]; then
  docker image tag "$PREV_ID" tawasul-app:previous
  echo "Rollback target saved: tawasul-app:previous -> $PREV_ID"
fi
PREV_REF="$(docker inspect -f '{{.Config.Image}}' "$APP_CONTAINER" 2>/dev/null || true)"

if [ -n "${GHCR_USER:-}" ] && [ ! -t 0 ]; then
  step "log in to ghcr.io"
  docker login ghcr.io -u "$GHCR_USER" --password-stdin
  trap 'docker logout ghcr.io >/dev/null 2>&1 || true' EXIT
fi

step "pull $TAWASUL_IMAGE (no build on the server)"
docker pull "$TAWASUL_IMAGE"

step "ensure external network 'proxy' exists"
docker network inspect proxy >/dev/null 2>&1 || docker network create proxy

step "database backup before migrations (pg_dump)"
if ! docker inspect -f '{{.State.Running}}' "$DB_CONTAINER" 2>/dev/null | grep -q true; then
  echo "$DB_CONTAINER is not running, cannot back up. Aborting before any migration."
  exit 1
fi
BACKUP_DIR="${BACKUP_DIR:-/opt/apps/backups/tawasul}"
mkdir -p "$BACKUP_DIR"
BACKUP_FILE="$BACKUP_DIR/tawasul-predeploy-$(date +%Y%m%d-%H%M%S).dump"
DBUSER="$(docker exec "$DB_CONTAINER" printenv POSTGRES_USER)"
if ! docker exec "$DB_CONTAINER" pg_dump -U "$DBUSER" -d tawasul_db -Fc > "$BACKUP_FILE" || [ ! -s "$BACKUP_FILE" ]; then
  rm -f "$BACKUP_FILE"
  echo "Backup FAILED. Aborting before any migration; the app is untouched."
  exit 1
fi
echo "Backup saved: $BACKUP_FILE ($(du -h "$BACKUP_FILE" | cut -f1))"
ls -1t "$BACKUP_DIR"/tawasul-predeploy-*.dump 2>/dev/null | tail -n +15 | xargs -r rm -f

step "apply migrations (one-shot migrate service)"
docker rm -f "$MIGRATE_CONTAINER" >/dev/null 2>&1 || true
compose up -d --no-deps migrate
MIGRATE_RC="$(docker wait "$MIGRATE_CONTAINER" 2>/dev/null || echo 1)"
if [ "$MIGRATE_RC" != "0" ]; then
  echo "Migration FAILED (exit code $MIGRATE_RC). Last logs:"
  docker logs --tail="$LOGS_LINES" "$MIGRATE_CONTAINER" 2>/dev/null || true
  echo "App was NOT recreated; the previous version is still running."
  exit 1
fi

wait_healthy() {
  local i status
  for i in $(seq 1 "$WAIT_SECONDS"); do
    status="$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}no-health{{end}}' "$APP_CONTAINER" 2>/dev/null || echo missing)"
    [ "$status" = "healthy" ] && return 0
    sleep 1
  done
  STATUS="$status"
  return 1
}

step "recreate app container ($APP_CONTAINER) on $TAWASUL_IMAGE"
compose up -d --no-deps --force-recreate app
# A pre-existing uploads volume can be root-owned, which breaks photo uploads.
docker exec --user root "$APP_CONTAINER" sh -c 'chown -R node:node /app/uploads && chmod 755 /app/uploads' || true

step "wait up to ${WAIT_SECONDS}s for $APP_CONTAINER to become healthy"
STATUS=""
if wait_healthy; then
  step "prune dangling images and old Tawasul GHCR images (keep current + previous)"
  docker image prune -f
  KEEP="$TAWASUL_IMAGE $PREV_REF"
  docker images --no-trunc --format '{{.Repository}}:{{.Tag}}' | grep -i '^ghcr.io/cavlen-agancy/tawasul:' | while read -r img; do
    case " $KEEP " in *" $img "*) continue;; esac
    docker rmi "$img" >/dev/null 2>&1 && echo "removed $img" || true
  done
  df -h / | tail -1
  compose logs --tail="$LOGS_LINES" app
  echo "Deploy OK: migration completed, $APP_CONTAINER is healthy on $TAWASUL_IMAGE."
  exit 0
fi

echo "FAILED: $APP_CONTAINER not healthy within ${WAIT_SECONDS}s (last status: ${STATUS:-unknown})."
compose logs --tail="$LOGS_LINES" app || true

if docker image inspect tawasul-app:previous >/dev/null 2>&1 && [ -n "$PREV_ID" ]; then
  step "ROLLBACK to tawasul-app:previous"
  TAWASUL_IMAGE="tawasul-app:previous" compose up -d --no-deps --force-recreate app
  docker exec --user root "$APP_CONTAINER" sh -c 'chown -R node:node /app/uploads && chmod 755 /app/uploads' || true
  if wait_healthy; then
    echo "Rolled back: $APP_CONTAINER is healthy on the previous image. Deploy of $TAWASUL_IMAGE FAILED."
  else
    echo "WARNING: rollback image also not healthy. Manual action needed."
  fi
else
  echo "No previous image available to roll back to."
fi
exit 1
