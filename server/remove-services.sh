#!/bin/bash
# Removes RustDesk, the Chromium browsers, Uptime Kuma and Cockpit from the server.
# Does not touch Nextcloud, PostgreSQL, Redis, SSH or the firewall.
#
#   sudo bash remove-services.sh                  removes the services and keeps their data in an archive
#   sudo bash remove-services.sh --delete-data    PERMANENTLY deletes the archive and old volumes
set -euo pipefail
# Keeps package removal going if the SSH connection drops.
trap '' HUP
export LC_ALL=C

BASE=/opt/homeserver
ARCHIVE=$BASE/_removed
VOLUME_LIST=$ARCHIVE/volumes.txt
UNIT_DIR=/etc/systemd/system
NEXTCLOUD_URL=http://127.0.0.1:8080/status.php

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }
trap 'printf "\nERROR: stopped at line %s. It is safe to run the script again.\n" "$LINENO" >&2' ERR

confirm() {
  local answer
  read -r -p "$1 Type yes to continue: " answer
  [ "$answer" = yes ] || { echo 'Cancelled.'; exit 0; }
}

nextcloud_ok() {
  curl -fsS --max-time 10 "$NEXTCLOUD_URL" 2>/dev/null | grep -q '"installed":true'
}

# Moves a file or folder to the archive. Skips it silently if missing and never overwrites the target.
archive() {
  local source=$1 target=$ARCHIVE/$2
  [ -e "$source" ] || return 0
  [ ! -e "$target" ] || target=$target.$(date +%Y%m%d%H%M%S)
  mkdir -p "$(dirname "$target")"
  mv -- "$source" "$target"
  echo "archived: $source"
}

remember_volumes() {
  docker volume ls -q --filter "label=com.docker.compose.project=$1" >>"$VOLUME_LIST"
}

[ "$(id -u)" -eq 0 ] || die 'run this script with sudo.'
[ -d "$BASE" ] || die "$BASE was not found."
command -v docker >/dev/null || die 'docker was not found.'

if [ "${1:-}" = --delete-data ]; then
  [ -d "$ARCHIVE" ] || die 'there is no archive to delete.'
  echo 'These will be PERMANENTLY deleted:'
  du -sh "$ARCHIVE"
  sort -u "$VOLUME_LIST" 2>/dev/null | sed 's/^/  volume: /' || true
  confirm 'Browser profiles, Kuma history and RustDesk keys will be lost for good.'
  while read -r volume; do
    [ -n "$volume" ] || continue
    if docker volume inspect "$volume" >/dev/null 2>&1; then docker volume rm "$volume"; fi
  done < <(sort -u "$VOLUME_LIST" 2>/dev/null || true)
  rm -rf -- "$ARCHIVE"
  say 'The archive and old volumes were deleted.'
  exit 0
fi
[ $# -eq 0 ] || die "Unknown option: $1"

nextcloud_ok || die 'Nextcloud does not give a healthy reply right now, so nothing was changed.'

echo 'To be removed: RustDesk, Chromium 1 and 2, Uptime Kuma, Cockpit'
echo 'To be kept:    Nextcloud, PostgreSQL, Redis, SSH, firewall'
echo "Data is not deleted. It stays in $ARCHIVE and in Docker volumes."
confirm ''

install -d -m 700 "$ARCHIVE"
touch "$VOLUME_LIST"

say 'RustDesk'
if [ -f "$BASE/rustdesk/compose.yaml" ]; then
  remember_volumes homeserver-rustdesk
  (cd "$BASE/rustdesk" && docker compose -p homeserver-rustdesk down --rmi all)
  archive "$BASE/rustdesk" rustdesk
fi

say 'Chromium browsers'
if [ -f "$BASE/browser/compose.yaml" ]; then
  remember_volumes homeserver-browsers
  (cd "$BASE/browser" && docker compose -p homeserver-browsers down --rmi all)
  docker image rm homeserver/chromium:rollback-720p 2>/dev/null || true
  archive "$BASE/browser" browser
  archive "$BASE/configs/chromium-seccomp.json" configs/chromium-seccomp.json
fi

say 'Uptime Kuma'
kuma=()
while read -r id; do
  [ -n "$id" ] || continue
  if docker inspect -f '{{.Config.Image}}' "$id" | grep -q 'uptime-kuma'; then kuma+=("$id"); fi
done < <(docker ps -aq)
[ "${#kuma[@]}" -le 1 ] || die 'there is more than one Uptime Kuma container, check it by hand.'
if [ "${#kuma[@]}" -eq 1 ]; then
  id=${kuma[0]}
  service=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.service"}}' "$id")
  workdir=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' "$id")
  image=$(docker inspect -f '{{.Image}}' "$id")
  # Kuma is in the same Compose file as Nextcloud. This puts the service in an inactive
  # profile without changing the main file, so "docker compose up -d" does not bring it back.
  if [ -n "$service" ] && [ -f "$workdir/compose.yaml" ]; then
    override=$workdir/compose.override.yaml
    if [ ! -e "$override" ]; then
      printf 'services:\n  %s:\n    profiles: [removed]\n' "$service" >"$override"
      if ! (cd "$workdir" && docker compose config -q); then
        rm -f -- "$override"
        die 'the Compose file is not valid without Kuma, so Kuma was not removed.'
      fi
    elif ! grep -q 'removed' "$override"; then
      die "$override already exists, check it by hand."
    fi
    services=$(cd "$workdir" && docker compose config --services) || die "$workdir has an invalid Compose configuration."
    if grep -qx -- "$service" <<<"$services"; then
      die 'the Kuma service is still active in the Compose file, so Kuma was not removed.'
    fi
  fi
  docker inspect -f '{{range .Mounts}}{{if eq .Type "volume"}}{{println .Name}}{{end}}{{end}}' "$id" | sed '/^$/d' >>"$VOLUME_LIST"
  docker rm -f "$id" >/dev/null
  docker image rm "$image" >/dev/null 2>&1 || true
  echo 'container removed'
fi
# The health script stops reporting to Kuma. Disk, memory and temperature logging continues.
archive "$UNIT_DIR/homeserver-health.service.d/10-kuma.conf" systemd/10-kuma.conf
archive "$BASE/monitoring" monitoring
systemctl daemon-reload

say 'Cockpit'
packages=()
for package in cockpit-ws cockpit-system cockpit-bridge; do
  if dpkg -s "$package" >/dev/null 2>&1; then packages+=("$package"); fi
done
if [ "${#packages[@]}" -gt 0 ]; then
  systemctl disable --now cockpit.socket 2>/dev/null || true
  dpkg --configure -a
  DEBIAN_FRONTEND=noninteractive apt-get purge -y "${packages[@]}"
fi
archive "$UNIT_DIR/cockpit.socket.d" systemd/cockpit.socket.d
archive /etc/cockpit etc-cockpit
systemctl daemon-reload

say 'Final check'
systemctl start homeserver-health.service && echo 'health log: running' || echo 'health log: ERROR'
if nextcloud_ok; then echo 'Nextcloud: running'; else echo 'Nextcloud: NO REPLY'; fi
docker ps --format '{{.Names}} | {{.Status}}'
free -h
echo
echo 'Firewall rules left for RustDesk (if any):'
nft list ruleset 2>/dev/null | grep -E '2111[5-9]' || echo '  none'
say "Done. The data is in $ARCHIVE and in Docker volumes."
