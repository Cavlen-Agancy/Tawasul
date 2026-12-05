#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/apps/projects/tawasul"
cd "$APP_DIR"

LOCK_FILE="/var/lock/deploy-build.lock"
exec 9>"$LOCK_FILE"
flock 9

git pull --ff-only origin main

# Keep the currently running image as the rollback target before the build
# replaces tawasul-app:latest.
docker image tag tawasul-app:latest tawasul-app:previous 2>/dev/null || true

nice -n 10 ionice -c2 -n7 docker compose -f docker-compose.prod.yml build app

docker compose -f docker-compose.prod.yml run --rm migrate

docker compose -f docker-compose.prod.yml up -d --force-recreate app
docker compose -f docker-compose.prod.yml up -d livekit

# Ensure the uploads volume is writable by the container's node user
# (a pre-existing volume can be root-owned, which makes photo uploads fail)
docker exec --user root tawasul_app sh -c 'chown -R node:node /app/uploads && chmod 755 /app/uploads'

wait_healthy() {
  local _i
  for _i in $(seq 1 150); do
    status="$(docker inspect -f '{{.State.Health.Status}}' tawasul_app 2>/dev/null || true)"
    if [ "$status" = "healthy" ]; then
      return 0
    fi
    sleep 1
  done
  return 1
}

if ! wait_healthy; then
  echo "DEPLOY FAILED: the new version did not become healthy."
  docker logs --tail 40 tawasul_app || true

  # Roll back to the previous image automatically.
  if docker image inspect tawasul-app:previous >/dev/null 2>&1; then
    echo "Rolling back to the previous image..."
    docker image tag tawasul-app:previous tawasul-app:latest
    docker compose -f docker-compose.prod.yml up -d --force-recreate app
    if wait_healthy; then
      echo "Rollback succeeded: the previous version is healthy again."
    else
      echo "WARNING: the rollback did not become healthy. Manual intervention needed."
      docker logs --tail 40 tawasul_app || true
    fi
  else
    echo "WARNING: no previous image found, nothing to roll back to."
  fi

  docker image prune -f
  exit 1
fi

docker image prune -f
