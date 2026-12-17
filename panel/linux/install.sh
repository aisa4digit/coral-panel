#!/bin/bash
# Coral Panel installer.
#   sudo bash install.sh            installs or updates
#   sudo bash install.sh --remove   removes the panel and returns to the GNOME session (panel settings are kept)
set -euo pipefail

PANEL_USER=coral
TARGET=/opt/coral-panel
APP=/home/$PANEL_USER/.local/share/coral-panel/app
SESSION_FILE=/usr/share/wayland-sessions/coral-panel.desktop
GDM=/etc/gdm3/daemon.conf
OLD_TARGET=/var/lib/coral-panel-old-target
SOURCE=$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)

[ "$(id -u)" = 0 ] || { echo "Run this script with sudo."; exit 1; }
ACCOUNT_ID=$(id -u "$PANEL_USER")

choose_session() {
  local account
  account=$(busctl --system call org.freedesktop.Accounts /org/freedesktop/Accounts org.freedesktop.Accounts FindUserById x "$ACCOUNT_ID" | cut -d'"' -f2)
  busctl --system call org.freedesktop.Accounts "$account" org.freedesktop.Accounts.User SetSession s "$1" >/dev/null
}

auto_login() { # on | off
  # When turning it off, the file returns to its state before the panel was installed.
  if [ "$1" = off ]; then
    if [ -e "$GDM.coral-backup" ]; then mv "$GDM.coral-backup" "$GDM"; fi
    return 0
  fi
  [ -e "$GDM.coral-backup" ] || cp -a "$GDM" "$GDM.coral-backup"
  sed -i '/^[[:space:]]*AutomaticLogin\(Enable\)\?[[:space:]]*=/d' "$GDM"
  grep -q '^\[daemon\]' "$GDM" || printf '\n[daemon]\n' >> "$GDM"
  sed -i "0,/^\[daemon\]/s//[daemon]\nAutomaticLoginEnable=true\nAutomaticLogin=$PANEL_USER/" "$GDM"
}

if [ "${1:-}" = --remove ]; then
  choose_session gnome
  auto_login off
  if [ -s "$OLD_TARGET" ]; then systemctl set-default "$(cat "$OLD_TARGET")"; rm -f "$OLD_TARGET"; fi
  rm -f "$SESSION_FILE"
  rm -rf "$TARGET"
  echo "Panel removed and automatic login turned off. After a restart the computer starts as it did before the installation."
  exit 0
fi

[ -f "$SOURCE/coral-panel" ] && [ -f "$SOURCE/resources/app/main/main.js" ] || { echo "Package files are missing: $SOURCE"; exit 1; }
[ "$SOURCE" != "$TARGET" ] || { echo "Run the installer from the folder where you unpacked the package."; exit 1; }

echo "1/4 Installing required packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y --no-install-recommends labwc wlr-randr gammastep fonts-noto-color-emoji

echo "2/4 Copying the panel files"
rm -rf "$TARGET.new"
cp -r "$SOURCE" "$TARGET.new"
chown -R root:root "$TARGET.new"
find "$TARGET.new" -type d -exec chmod 755 {} +
find "$TARGET.new" -type f -exec chmod 644 {} +
chmod 755 "$TARGET.new/coral-panel" "$TARGET.new/chrome_crashpad_handler" "$TARGET.new"/linux/*.sh
chmod 4755 "$TARGET.new/chrome-sandbox"
# The panel's own files live in the user's folder, so later updates do not need sudo.
# Electron, session and startup files stay with root.
# Work inside the user's folder is done with the user's own permissions, not as root.
runuser -u "$PANEL_USER" -- mkdir -p "$(dirname "$APP")"
runuser -u "$PANEL_USER" -- rm -rf "$APP"
runuser -u "$PANEL_USER" -- cp -r "$TARGET.new/resources/app" "$APP"
rm -rf "$TARGET.new/resources/app"
ln -s "$APP" "$TARGET.new/resources/app"
PANEL_USER=$PANEL_USER ROOT_DIR="$TARGET.new" bash "$TARGET.new/linux/pointer.sh" >/dev/null
rm -rf "$TARGET"
mv "$TARGET.new" "$TARGET"

echo "3/4 Adding the session"
install -m 644 "$TARGET/linux/coral-panel.desktop" "$SESSION_FILE"
choose_session coral-panel
# If the computer starts in text mode, the graphical screen never appears.
if [ "$(systemctl get-default)" != graphical.target ]; then
  [ -e "$OLD_TARGET" ] || systemctl get-default > "$OLD_TARGET"
  systemctl set-default graphical.target
fi

echo "4/4 Automatic login"
if grep -q "^AutomaticLogin=$PANEL_USER" "$GDM"; then
  echo "Automatic login is already on."
else
echo "If you turn this on, the panel opens at startup without a password. Anyone at the computer can use the panel."
answer=
read -r -p "Turn on automatic login? [y/N] " answer || true
case "$answer" in
  [yY]*) auto_login on; echo "Automatic login is on." ;;
  *) echo "Automatic login was not changed. The panel opens when you log in with your password." ;;
esac
fi
# If the panel is running it is closed, and the session script reopens the new version within seconds.
if pkill -u "$PANEL_USER" -f "^$TARGET/coral-panel --ozone-platform=wayland"; then
  echo "Installation complete. The new version opens in a few seconds."
else
  echo "Installation complete. Restart the computer to open the panel: sudo reboot"
fi
