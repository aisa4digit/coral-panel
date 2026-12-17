#!/bin/sh
# Coral Panel session: a light window manager and the full-screen panel.
export XDG_CURRENT_DESKTOP=labwc XDG_SESSION_TYPE=wayland XKB_DEFAULT_LAYOUT=tr CORAL_PANEL_SESSION=1
exec labwc -C /opt/coral-panel/linux/labwc -s /opt/coral-panel/linux/panel.sh
