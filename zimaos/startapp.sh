#!/bin/sh
set -eu

# The GUI base image runs this as the configured, unprivileged application user.
# Both Electron settings and Documents are underneath the persistent /config.
export HOME=/config
export XDG_CONFIG_HOME="${XDG_CONFIG_HOME:-/config/xdg/config}"
mkdir -p "$HOME/Documents" "$XDG_CONFIG_HOME"
if [ ! -f "$XDG_CONFIG_HOME/user-dirs.dirs" ]; then
    printf '%s\n' 'XDG_DOCUMENTS_DIR="$HOME/Documents"' > "$XDG_CONFIG_HOME/user-dirs.dirs"
fi
export LANG="${LANG:-el_GR.UTF-8}"
export APPDIR=/opt/neo
cd /opt/neo

# The stock Chromium sandbox is unavailable in many restricted Docker environments.
# Keep the entire container isolated and unprivileged; do not mount host sockets.
# The container image, not Electron's in-app updater, controls updates.
unset APPIMAGE
exec /opt/neo/AppRun --no-sandbox --disable-gpu
