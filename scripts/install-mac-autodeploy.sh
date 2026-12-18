#!/usr/bin/env bash
# Installs (or uninstalls) a macOS launchd LaunchAgent that runs scripts/mac-auto-deploy.sh
# every 60 seconds and survives reboots automatically.
#
# Usage:
#   bash scripts/install-mac-autodeploy.sh            # install & start
#   bash scripts/install-mac-autodeploy.sh --uninstall # stop & remove cleanly
set -euo pipefail

LABEL="com.convini-mate.autodeploy"
PLIST_PATH="$HOME/Library/LaunchAgents/${LABEL}.plist"
LOG_PATH="$HOME/Library/Logs/convini-mate-autodeploy.log"
REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SCRIPT_PATH="${REPO_DIR}/scripts/mac-auto-deploy.sh"
UID_NUM="$(id -u)"

if [ "${1:-}" = "--uninstall" ]; then
  echo "Uninstalling ${LABEL}..."
  launchctl bootout "gui/${UID_NUM}" "$PLIST_PATH" 2>/dev/null || true
  rm -f "$PLIST_PATH"
  echo "Removed ${PLIST_PATH}. Auto-deploy is completely stopped."
  exit 0
fi

chmod +x "$SCRIPT_PATH"
mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"

cat > "$PLIST_PATH" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>${SCRIPT_PATH}</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>CONVINI_REPO_DIR</key>
    <string>${REPO_DIR}</string>
    <key>PATH</key>
    <string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>StartInterval</key>
  <integer>60</integer>
  <key>StandardOutPath</key>
  <string>${LOG_PATH}</string>
  <key>StandardErrorPath</key>
  <string>${LOG_PATH}</string>
</dict>
</plist>
EOF

launchctl bootout "gui/${UID_NUM}" "$PLIST_PATH" 2>/dev/null || true
launchctl bootstrap "gui/${UID_NUM}" "$PLIST_PATH"

echo "Installed ${LABEL} (polls origin/main every 60s, survives reboots)."
echo "Logs: ${LOG_PATH}"
echo "To remove anytime: bash ${REPO_DIR}/scripts/install-mac-autodeploy.sh --uninstall"
