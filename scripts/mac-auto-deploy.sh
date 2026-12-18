#!/usr/bin/env bash
# Auto-deploy script for convini-mate on macOS (Colima + Docker Compose).
# Polls origin/main; when a new commit is detected, pulls and rebuilds Docker cleanly.
set -euo pipefail

export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:${PATH:-}"

REPO_DIR="${CONVINI_REPO_DIR:-$HOME/projects/convini-mate}"
LOG_PREFIX="[convini-mate autodeploy $(date '+%Y-%m-%d %H:%M:%S')]"

if [ ! -d "$REPO_DIR/.git" ]; then
  echo "$LOG_PREFIX Repo not found at $REPO_DIR"
  exit 0
fi

# Skip gracefully if Colima / Docker daemon is still booting after reboot
if ! docker info >/dev/null 2>&1; then
  echo "$LOG_PREFIX Docker not ready yet; will retry next cycle."
  exit 0
fi

cd "$REPO_DIR"

# Fetch latest origin/main quietly
git fetch origin main --quiet || exit 0

LOCAL_SHA="$(git rev-parse HEAD)"
REMOTE_SHA="$(git rev-parse origin/main)"

if [ "$LOCAL_SHA" = "$REMOTE_SHA" ]; then
  exit 0
fi

echo "$LOG_PREFIX New commit detected ($LOCAL_SHA -> $REMOTE_SHA). Updating..."
git pull --ff-only origin main
docker compose up -d --build --force-recreate
echo "$LOG_PREFIX Deployed $REMOTE_SHA successfully."
