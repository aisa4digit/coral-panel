#!/bin/bash
# Coral sunucusundan RustDesk, Chromium tarayicilari, Uptime Kuma ve Cockpit'i kaldirir.
# Nextcloud, PostgreSQL, Redis, SSH ve guvenlik duvarina dokunmaz.
#
#   sudo bash kaldir-servisler.sh                  servisleri kaldirir, verileri arsivde tutar
#   sudo bash kaldir-servisler.sh --verileri-sil   arsivi ve eski birimleri KALICI siler
set -euo pipefail
# SSH baglantisi koparsa paket kaldirma yarida kalmasin.
trap '' HUP
export LC_ALL=C

BASE=/opt/homeserver
ARCHIVE=$BASE/_kaldirilan
VOLUME_LIST=$ARCHIVE/volumes.txt
UNIT_DIR=/etc/systemd/system
NEXTCLOUD_URL=http://127.0.0.1:8080/status.php

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nHATA: %s\n' "$*" >&2; exit 1; }
trap 'printf "\nHATA: %s. satirda durdu. Betigi yeniden calistirmak guvenlidir.\n" "$LINENO" >&2' ERR

confirm() {
  local answer
  read -r -p "$1 Devam icin evet yaz: " answer
  [ "$answer" = evet ] || { echo 'Iptal edildi.'; exit 0; }
}

nextcloud_ok() {
  curl -fsS --max-time 10 "$NEXTCLOUD_URL" 2>/dev/null | grep -q '"installed":true'
}

# Dosya veya klasoru arsive tasir. Yoksa sessizce gecer, hedef varsa uzerine yazmaz.
archive() {
  local source=$1 target=$ARCHIVE/$2
  [ -e "$source" ] || return 0
  [ ! -e "$target" ] || target=$target.$(date +%Y%m%d%H%M%S)
  mkdir -p "$(dirname "$target")"
  mv -- "$source" "$target"
  echo "arsivlendi: $source"
}

remember_volumes() {
  docker volume ls -q --filter "label=com.docker.compose.project=$1" >>"$VOLUME_LIST"
}

[ "$(id -u)" -eq 0 ] || die 'sudo ile calistir.'
[ -d "$BASE" ] || die "$BASE bulunamadi."
command -v docker >/dev/null || die 'docker bulunamadi.'

if [ "${1:-}" = --verileri-sil ]; then
  [ -d "$ARCHIVE" ] || die 'Silinecek arsiv yok.'
  echo 'KALICI olarak silinecekler:'
  du -sh "$ARCHIVE"
  sort -u "$VOLUME_LIST" 2>/dev/null | sed 's/^/  birim: /' || true
  confirm 'Tarayici profilleri, Kuma gecmisi ve RustDesk anahtarlari geri getirilemez.'
  while read -r volume; do
    [ -n "$volume" ] || continue
    if docker volume inspect "$volume" >/dev/null 2>&1; then docker volume rm "$volume"; fi
  done < <(sort -u "$VOLUME_LIST" 2>/dev/null || true)
  rm -rf -- "$ARCHIVE"
  say 'Arsiv ve eski birimler silindi.'
  exit 0
fi
[ $# -eq 0 ] || die "Bilinmeyen secenek: $1"

nextcloud_ok || die 'Nextcloud su an saglikli yanit vermiyor, hicbir sey degistirilmedi.'

echo 'Kaldirilacaklar: RustDesk, Chromium 1 ve 2, Uptime Kuma, Cockpit'
echo 'Kalacaklar:      Nextcloud, PostgreSQL, Redis, SSH, guvenlik duvari'
echo "Veriler silinmez, $ARCHIVE altinda ve Docker birimlerinde kalir."
confirm ''

install -d -m 700 "$ARCHIVE"
touch "$VOLUME_LIST"

say 'RustDesk'
if [ -f "$BASE/rustdesk/compose.yaml" ]; then
  remember_volumes homeserver-rustdesk
  (cd "$BASE/rustdesk" && docker compose -p homeserver-rustdesk down --rmi all)
  archive "$BASE/rustdesk" rustdesk
fi

say 'Chromium tarayicilari'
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
[ "${#kuma[@]}" -le 1 ] || die 'Birden fazla Uptime Kuma kapsayicisi var, elle bakilmali.'
if [ "${#kuma[@]}" -eq 1 ]; then
  id=${kuma[0]}
  service=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.service"}}' "$id")
  workdir=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' "$id")
  image=$(docker inspect -f '{{.Image}}' "$id")
  # Kuma, Nextcloud ile ayni Compose dosyasinda. Ana dosyayi degistirmeden servisi
  # pasif bir profile alir, boylece "docker compose up -d" onu geri getirmez.
  if [ -n "$service" ] && [ -f "$workdir/compose.yaml" ]; then
    override=$workdir/compose.override.yaml
    if [ ! -e "$override" ]; then
      printf 'services:\n  %s:\n    profiles: [kaldirildi]\n' "$service" >"$override"
      if ! (cd "$workdir" && docker compose config -q); then
        rm -f -- "$override"
        die 'Compose dosyasi Kuma olmadan gecerli degil, Kuma kaldirilmadi.'
      fi
    elif ! grep -q 'kaldirildi' "$override"; then
      die "$override zaten var, elle bakilmali."
    fi
    services=$(cd "$workdir" && docker compose config --services) || die "$workdir Compose yapilandirmasi gecersiz."
    if grep -qx -- "$service" <<<"$services"; then
      die 'Kuma servisi Compose dosyasinda hala etkin, Kuma kaldirilmadi.'
    fi
  fi
  docker inspect -f '{{range .Mounts}}{{if eq .Type "volume"}}{{println .Name}}{{end}}{{end}}' "$id" | sed '/^$/d' >>"$VOLUME_LIST"
  docker rm -f "$id" >/dev/null
  docker image rm "$image" >/dev/null 2>&1 || true
  echo 'kapsayici kaldirildi'
fi
# Saglik betigi Kuma'ya gondermeyi birakir, disk, bellek ve sicaklik gunlugu surer.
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

say 'Son kontrol'
systemctl start homeserver-health.service && echo 'saglik kaydi: calisiyor' || echo 'saglik kaydi: HATA'
if nextcloud_ok; then echo 'Nextcloud: calisiyor'; else echo 'Nextcloud: YANIT VERMIYOR'; fi
docker ps --format '{{.Names}} | {{.Status}}'
free -h
echo
echo 'Guvenlik duvarinda RustDesk icin kalan kurallar (varsa):'
nft list ruleset 2>/dev/null | grep -E '2111[5-9]' || echo '  yok'
say "Bitti. Veriler $ARCHIVE ve Docker birimlerinde duruyor."
