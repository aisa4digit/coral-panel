#!/bin/bash
# One-time step: moves the window manager's settings folder to the user, so that pointer speed and
# touchpad settings can be changed from the panel without sudo. install.sh also does this by itself.
#   sudo bash pointer.sh
set -euo pipefail
PANEL_USER=${PANEL_USER:-coral}
ROOT_DIR=${ROOT_DIR:-/opt/coral-panel}
SETTINGS=/home/$PANEL_USER/.local/share/coral-panel/labwc
[ "$(id -u)" = 0 ] || { echo "Run this script with sudo."; exit 1; }
[ ! -L "$ROOT_DIR/linux/labwc" ] || { echo "Already done."; exit 0; }
# Work inside the user's folder is done with the user's own permissions.
runuser -u "$PANEL_USER" -- mkdir -p "$SETTINGS"
runuser -u "$PANEL_USER" -- test -e "$SETTINGS/rc.xml" || runuser -u "$PANEL_USER" -- cp "$ROOT_DIR/linux/labwc/rc.xml" "$SETTINGS/rc.xml"
rm -rf "$ROOT_DIR/linux/labwc"
ln -s "$SETTINGS" "$ROOT_DIR/linux/labwc"
echo "Done. You can change these on the Mouse tab in Settings."
