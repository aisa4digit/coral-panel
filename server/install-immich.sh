#!/bin/bash
# Installs Immich and, once it is confirmed to work, removes the Nextcloud containers.
# Nextcloud files and the database stay in their Docker volumes.
#
#   sudo bash install-immich.sh                           installs, then removes Nextcloud
#   sudo bash install-immich.sh --delete-nextcloud-data  PERMANENTLY deletes the old Nextcloud volumes
#   sudo bash install-immich.sh --status                  shows the status
set -euo pipefail
# Keeps the installation going if the SSH connection drops.
trap '' HUP
export LC_ALL=C

VERSION=v3.4.2
COMPOSE_SHA256=1455e3f474687cb96ecb2eab23a0a7268ac5515b094022c66f3902ceb7f0a564
DIR=/opt/homeserver/immich
NC_DIR=/opt/homeserver/compose
NC_VOLUMES=$DIR/old-nextcloud-volumes.txt
LOCAL_URL=http://127.0.0.1:2283
HOME_NETWORK=${HOME_NETWORK:-192.168.1.0/24} # for another home network: sudo HOME_NETWORK=10.0.0.0/24 bash install-immich.sh
NFT_FILE=/etc/homeserver/immich.nft
NFT_DROPIN_DIR=/etc/systemd/system/homeserver-firewall.service.d

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }
trap 'printf "\nERROR: stopped at line %s. It is safe to run the script again.\n" "$LINENO" >&2' ERR

healthy() {
  local reply
  reply=$(curl -fsS --max-time 10 "$LOCAL_URL/api/server/ping" 2>/dev/null) || return 1
  [[ $reply == *pong* ]]
}

# Port 2283 is reachable only from the home network. A tunnel connects from the same machine and is not affected.
firewall() {
  cat >"$NFT_FILE" <<EOF
table inet immich {}
delete table inet immich
table inet immich {
  chain forward {
    type filter hook forward priority -5; policy accept;
    ct direction original ct status dnat ct original proto-dst 2283 ip saddr != $HOME_NETWORK drop
  }
}
EOF
  nft -c -f "$NFT_FILE"
  nft -f "$NFT_FILE"
  mkdir -p "$NFT_DROPIN_DIR"
  printf '[Service]\nExecStart=/usr/sbin/nft -f %s\n' "$NFT_FILE" >"$NFT_DROPIN_DIR/immich.conf"
  systemctl daemon-reload
}

configure() {
  local temp=$DIR/compose.yaml.new
  install -d -m 700 "$DIR"
  curl -fsSL "https://github.com/immich-app/immich/releases/download/$VERSION/docker-compose.yml" -o "$temp"
  echo "$COMPOSE_SHA256  $temp" | sha256sum -c --quiet - || die 'the Immich Compose file is not the expected file.'
  mv -f -- "$temp" "$DIR/compose.yaml"

  if [ ! -s "$DIR/.env" ]; then
    [ ! -e "$DIR/postgres" ] || die 'the database exists but .env is missing, check it by hand.'
    (
      umask 077
      cat >"$DIR/.env" <<EOF
UPLOAD_LOCATION=$DIR/library
DB_DATA_LOCATION=$DIR/postgres
TZ=$(timedatectl show -p Timezone --value)
IMMICH_VERSION=$VERSION
DB_PASSWORD=$(openssl rand -hex 24)
DB_USERNAME=postgres
DB_DATABASE_NAME=immich
EOF
    )
  fi

  # Memory limits leave room for the panel on a machine with 8 GB of RAM.
  cat >"$DIR/compose.override.yaml" <<'EOF'
services:
  immich-server:
    ports: !override
      - '0.0.0.0:2283:2283'
    devices:
      - /dev/dri:/dev/dri
    mem_limit: 2560m
  immich-machine-learning:
    mem_limit: 2g
EOF
  (cd "$DIR" && docker compose config -q) || die 'the Immich configuration is not valid.'
}

remove_nextcloud() {
  local project
  if [ ! -f "$NC_DIR/compose.yaml" ]; then echo 'Nextcloud is not installed.'; return 0; fi
  project=$(cd "$NC_DIR" && docker compose config --format json | sed -n 's/^  "name": "\([^"]*\)".*/\1/p')
  [ -n "$project" ] || die 'could not read the Nextcloud project name, so Nextcloud was not removed.'
  docker volume ls -q --filter "label=com.docker.compose.project=$project" >"$NC_VOLUMES"
  (cd "$NC_DIR" && docker compose down --rmi all)
  echo 'Remaining data volumes:'
  sed 's/^/  /' "$NC_VOLUMES"
}

install_all() {
  local address
  [ "$(df -Pk /opt | awk 'NR == 2 {print $4}')" -gt 20971520 ] || die 'at least 20 GB of free space is required.'

  say "Preparing Immich $VERSION"
  configure
  firewall

  say 'Downloading Immich, this can take a few minutes'
  (cd "$DIR" && docker compose pull --quiet)

  say 'Starting Immich'
  (cd "$DIR" && docker compose up -d --wait --wait-timeout 600) ||
    die "Immich did not start, so Nextcloud was not touched. Details: cd $DIR && sudo docker compose logs --tail 50"
  healthy || die "Immich does not reply, so Nextcloud was not touched."

  say 'Removing Nextcloud and keeping its files'
  remove_nextcloud

  address=$(ip -4 route get 1.1.1.1 | sed -n 's/.* src \([0-9.]*\).*/\1/p')
  say "Done. Immich: http://$address:2283"
  free -h
}

delete_nextcloud_data() {
  local volume answer
  healthy || die 'Immich is not running, so nothing was deleted.'
  [ -s "$NC_VOLUMES" ] || die 'there are no recorded Nextcloud volumes to delete.'
  echo 'These volumes will be PERMANENTLY deleted:'
  sed 's/^/  /' "$NC_VOLUMES"
  read -r -p "All files and accounts in Nextcloud will be lost for good. Type yes to continue: " answer
  [ "$answer" = yes ] || { echo 'Cancelled.'; exit 0; }
  while read -r volume; do
    if docker volume inspect "$volume" >/dev/null 2>&1; then docker volume rm "$volume"; fi
  done <"$NC_VOLUMES"
  say 'Nextcloud data was deleted.'
}

[ "$(id -u)" -eq 0 ] || die 'run this script with sudo.'
command -v docker >/dev/null || die 'docker was not found.'
case "${1:-}" in
  '') install_all ;;
  --delete-nextcloud-data) delete_nextcloud_data ;;
  --status)
    if healthy; then echo 'Immich: running'; else echo 'Immich: NO REPLY'; fi
    docker ps --format '{{.Names}} | {{.Status}}'
    free -h
    ;;
  *) die "Unknown option: $1" ;;
esac
