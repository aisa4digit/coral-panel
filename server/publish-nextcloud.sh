#!/bin/bash
# Publishes Nextcloud on your own domain through a Cloudflare Tunnel.
# Opens no port on the router or firewall. Does not touch files or the database.
#
#   sudo DOMAIN=cloud.example.com bash publish-nextcloud.sh            prepares, does NOT go online
#   sudo DOMAIN=cloud.example.com bash publish-nextcloud.sh --open     checks two-factor authentication and goes online
#   sudo DOMAIN=cloud.example.com bash publish-nextcloud.sh --open --without-2fa ACCOUNT   skips the 2FA requirement for this account only
#   sudo DOMAIN=cloud.example.com bash publish-nextcloud.sh --close    takes it offline
#   sudo DOMAIN=cloud.example.com bash publish-nextcloud.sh --status   shows the status
set -euo pipefail
export LC_ALL=C

DOMAIN=${DOMAIN:-}
LOCAL_URL=http://127.0.0.1:8080
SERVICE=nextcloud-tunnel
SECRET_DIR=/etc/nextcloud-tunnel
TOKEN=$SECRET_DIR/token
UNIT=/etc/systemd/system/$SERVICE.service
KEYRING=/usr/share/keyrings/cloudflare-public-v2.gpg
REPO_LIST=/etc/apt/sources.list.d/cloudflared.list
CHUNK=$((50 * 1024 * 1024)) # Cloudflare accepts 100 MB per request

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }
trap 'printf "\nERROR: stopped at line %s. It is safe to run the script again.\n" "$LINENO" >&2' ERR

healthy() {
  local reply
  reply=$(curl -fsS --max-time 10 "$1/status.php" 2>/dev/null) || return 1
  [[ $reply == *'"installed":true'* ]]
}

find_container() {
  local list
  list=$(docker ps -q --filter publish=8080)
  [ -n "$list" ] || die 'no container publishing port 8080 was found.'
  [ "$(wc -l <<<"$list")" -eq 1 ] || die 'more than one container uses port 8080, check it by hand.'
  NC=$list
}

occ() { docker exec -u www-data "$NC" php occ "$@" </dev/null; }

# Adds a value to the end of a list setting if it is missing. Leaves existing values alone.
add_to_list() {
  local setting=$1 value=$2 current index=0
  current=$(occ config:system:get "$setting" 2>/dev/null) || current=
  if grep -qxF -- "$value" <<<"$current"; then echo "$setting: $value is already set"; return 0; fi
  while occ config:system:get "$setting" "$index" >/dev/null 2>&1; do index=$((index + 1)); done
  occ config:system:set "$setting" "$index" --value="$value"
}

# Deletes invalid "invalid IP" entries written by the first version of this script.
delete_invalid_proxies() {
  local index value
  for index in {0..9}; do
    value=$(occ config:system:get trusted_proxies "$index" 2>/dev/null) || continue
    if [[ $value == *'invalid IP'* ]]; then occ config:system:delete trusted_proxies "$index"; fi
  done
}

prepare() {
  local gateway input
  healthy "$LOCAL_URL" || die 'Nextcloud does not give a healthy reply right now, so nothing was changed.'
  find_container

  say 'Installing cloudflared (official Cloudflare repository)'
  curl -fsSL https://pkg.cloudflare.com/cloudflare-public-v2.gpg -o "$KEYRING"
  chmod 644 "$KEYRING"
  echo "deb [signed-by=$KEYRING] https://pkg.cloudflare.com/cloudflared any main" >"$REPO_LIST"
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y cloudflared

  say 'Nextcloud settings'
  delete_invalid_proxies
  add_to_list trusted_domains "$DOMAIN"
  # Requests from the tunnel reach the container from the Docker gateway address.
  while read -r gateway; do
    # Internal networks have no gateway, and Docker may print "invalid IP" for them.
    [[ $gateway =~ ^[0-9]+(\.[0-9]+){3}$ ]] || continue
    add_to_list trusted_proxies "$gateway"
  done < <(docker inspect -f '{{range .NetworkSettings.Networks}}{{println .Gateway}}{{end}}' "$NC")
  occ config:system:set overwrite.cli.url --value="https://$DOMAIN"
  occ config:system:set files.chunked_upload.max_size --type=integer --value="$CHUNK"
  occ app:enable twofactor_totp

  say 'Tunnel token'
  install -d -m 700 "$SECRET_DIR"
  if [ -s "$TOKEN" ]; then
    echo "The saved token will be used. To change it, delete it first: sudo rm $TOKEN"
  else
    echo 'Paste the tunnel command from the Cloudflare dashboard, or the eyJ... token inside it.'
    read -rs -p 'Token (not shown on screen): ' input
    echo
    [[ $input =~ (eyJ[A-Za-z0-9+/=_-]{40,}) ]] || die 'no valid tunnel token was found.'
    (umask 077; printf '%s' "${BASH_REMATCH[1]}" >"$TOKEN")
  fi

  cat >"$UNIT" <<EOF
[Unit]
Description=Cloudflare Tunnel for Nextcloud
Wants=network-online.target
After=network-online.target docker.service

[Service]
Type=notify
TimeoutStartSec=60
DynamicUser=yes
LoadCredential=token:$TOKEN
ExecStart=/usr/bin/cloudflared tunnel --no-autoupdate run --token-file %d/token
Restart=on-failure
RestartSec=5
NoNewPrivileges=yes
ProtectHome=yes

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload

  healthy "$LOCAL_URL" || die 'Nextcloud does not reply after the settings were changed.'
  say 'Ready. Nextcloud is NOT online yet.'
  echo 'Next: log in at the local address and set up two-factor authentication, then run this script with --open.'
}

open_tunnel() {
  local users user state missing=0 exception=
  if [ "${1:-}" = --without-2fa ]; then
    exception=${2:-}
    [ -n "$exception" ] || die '--without-2fa needs an account name.'
  elif [ $# -gt 0 ]; then
    die "Unknown option: $1"
  fi
  [ -s "$TOKEN" ] && [ -f "$UNIT" ] || die 'run the script without options first.'
  healthy "$LOCAL_URL" || die 'Nextcloud does not reply.'
  find_container
  delete_invalid_proxies

  say 'Checking two-factor authentication'
  users=$(occ user:list | sed -n 's/^ *- \([^:]*\):.*/\1/p')
  [ -n "$users" ] || die 'could not read the user list.'
  while read -r user; do
    state=$(occ twofactorauth:state "$user") || die "could not read the state of $user."
    if [[ $state == *'is enabled for user'* ]]; then
      echo "  $user: on"
    elif [ "$user" = "$exception" ]; then
      echo "  $user: OFF (skipped as requested, protected only by a password)"
    else
      echo "  $user: OFF"
      missing=1
    fi
  done <<<"$users"
  [ "$missing" -eq 0 ] || die 'an account has two-factor authentication turned off, so it was not put online.'

  say 'Starting the tunnel'
  if ! systemctl enable --now "$SERVICE"; then
    systemctl disable --now "$SERVICE" 2>/dev/null || true
    die "the tunnel could not connect. Details: sudo journalctl -u $SERVICE -n 30"
  fi
  for _ in {1..12}; do
    if healthy "https://$DOMAIN"; then
      say "Online: https://$DOMAIN"
      return 0
    fi
    sleep 5
  done
  echo
  echo "The tunnel is running, but https://$DOMAIN does not reply yet."
  echo "In Cloudflare, the tunnel hostname must be $DOMAIN and its service http://localhost:8080."
  echo "If the DNS record is new, try again in a few minutes: sudo DOMAIN=$DOMAIN bash $0 --status"
  exit 1
}

show_status() {
  echo "Tunnel:   $(systemctl is-active "$SERVICE" 2>/dev/null || true)"
  if healthy "$LOCAL_URL"; then echo 'Local:    running'; else echo 'Local:    NO REPLY'; fi
  if healthy "https://$DOMAIN"; then echo "Internet: running, https://$DOMAIN"; else echo 'Internet: NO REPLY'; fi
}

[ "$(id -u)" -eq 0 ] || die 'run this script with sudo.'
[ -n "$DOMAIN" ] || [ "${1:-}" = --close ] || die 'set the domain: sudo DOMAIN=cloud.example.com bash publish-nextcloud.sh'
case "${1:-}" in
  '') prepare ;;
  --open) shift; open_tunnel "$@" ;;
  --close) systemctl disable --now "$SERVICE"; say 'Offline now. Files and settings are unchanged.' ;;
  --status) show_status ;;
  *) die "Unknown option: $1" ;;
esac
