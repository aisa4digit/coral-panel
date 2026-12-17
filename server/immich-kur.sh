#!/bin/bash
# Immich'i kurar, calistigini dogruladiktan sonra Nextcloud kapsayicilarini kaldirir.
# Nextcloud dosyalari ve veritabani Docker birimlerinde kalir.
#
#   sudo bash immich-kur.sh                           kurar, sonra Nextcloud'u kaldirir
#   sudo bash immich-kur.sh --nextcloud-verisini-sil  eski Nextcloud birimlerini KALICI siler
#   sudo bash immich-kur.sh --durum                   durumu gosterir
set -euo pipefail
# SSH baglantisi koparsa kurulum yarida kalmasin.
trap '' HUP
export LC_ALL=C

SURUM=v3.4.2
COMPOSE_SHA256=1455e3f474687cb96ecb2eab23a0a7268ac5515b094022c66f3902ceb7f0a564
DIZIN=/opt/homeserver/immich
NC_DIZIN=/opt/homeserver/compose
NC_BIRIMLER=$DIZIN/eski-nextcloud-birimleri.txt
YEREL=http://127.0.0.1:2283
EV_AGI=${EV_AGI:-192.168.1.0/24} # kendi ev agin farkliysa: sudo EV_AGI=10.0.0.0/24 bash immich-kur.sh
NFT_DOSYA=/etc/homeserver/immich.nft
NFT_EK_DIZIN=/etc/systemd/system/homeserver-firewall.service.d

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nHATA: %s\n' "$*" >&2; exit 1; }
trap 'printf "\nHATA: %s. satirda durdu. Betigi yeniden calistirmak guvenlidir.\n" "$LINENO" >&2' ERR

saglikli() {
  local yanit
  yanit=$(curl -fsS --max-time 10 "$YEREL/api/server/ping" 2>/dev/null) || return 1
  [[ $yanit == *pong* ]]
}

# 2283 portuna yalnizca ev agindan ulasilir. Tunel ayni makineden baglandigi icin etkilenmez.
guvenlik_duvari() {
  cat >"$NFT_DOSYA" <<EOF
table inet immich {}
delete table inet immich
table inet immich {
  chain forward {
    type filter hook forward priority -5; policy accept;
    ct direction original ct status dnat ct original proto-dst 2283 ip saddr != $EV_AGI drop
  }
}
EOF
  nft -c -f "$NFT_DOSYA"
  nft -f "$NFT_DOSYA"
  mkdir -p "$NFT_EK_DIZIN"
  printf '[Service]\nExecStart=/usr/sbin/nft -f %s\n' "$NFT_DOSYA" >"$NFT_EK_DIZIN/immich.conf"
  systemctl daemon-reload
}

yapilandir() {
  local gecici=$DIZIN/compose.yaml.yeni
  install -d -m 700 "$DIZIN"
  curl -fsSL "https://github.com/immich-app/immich/releases/download/$SURUM/docker-compose.yml" -o "$gecici"
  echo "$COMPOSE_SHA256  $gecici" | sha256sum -c --quiet - || die 'Immich Compose dosyasi beklenen dosya degil.'
  mv -f -- "$gecici" "$DIZIN/compose.yaml"

  if [ ! -s "$DIZIN/.env" ]; then
    [ ! -e "$DIZIN/postgres" ] || die 'Veritabani var ama .env yok, elle bakilmali.'
    (
      umask 077
      cat >"$DIZIN/.env" <<EOF
UPLOAD_LOCATION=$DIZIN/library
DB_DATA_LOCATION=$DIZIN/postgres
TZ=$(timedatectl show -p Timezone --value)
IMMICH_VERSION=$SURUM
DB_PASSWORD=$(openssl rand -hex 24)
DB_USERNAME=postgres
DB_DATABASE_NAME=immich
EOF
    )
  fi

  # Bellek sinirlari 8 GB RAM'li makinede panele yer birakir.
  cat >"$DIZIN/compose.override.yaml" <<'EOF'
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
  (cd "$DIZIN" && docker compose config -q) || die 'Immich yapilandirmasi gecersiz.'
}

nextcloud_kaldir() {
  local proje
  if [ ! -f "$NC_DIZIN/compose.yaml" ]; then echo 'Nextcloud kurulumu yok.'; return 0; fi
  proje=$(cd "$NC_DIZIN" && docker compose config --format json | sed -n 's/^  "name": "\([^"]*\)".*/\1/p')
  [ -n "$proje" ] || die 'Nextcloud proje adi okunamadi, Nextcloud kaldirilmadi.'
  docker volume ls -q --filter "label=com.docker.compose.project=$proje" >"$NC_BIRIMLER"
  (cd "$NC_DIZIN" && docker compose down --rmi all)
  echo 'Kalan veri birimleri:'
  sed 's/^/  /' "$NC_BIRIMLER"
}

kur() {
  local adres
  [ "$(df -Pk /opt | awk 'NR == 2 {print $4}')" -gt 20971520 ] || die 'En az 20 GB bos alan gerekli.'

  say "Immich $SURUM hazirlaniyor"
  yapilandir
  guvenlik_duvari

  say 'Immich indiriliyor, birkac dakika surebilir'
  (cd "$DIZIN" && docker compose pull --quiet)

  say 'Immich baslatiliyor'
  (cd "$DIZIN" && docker compose up -d --wait --wait-timeout 600) ||
    die "Immich baslamadi, Nextcloud'a dokunulmadi. Ayrinti: cd $DIZIN && sudo docker compose logs --tail 50"
  saglikli || die "Immich yanit vermiyor, Nextcloud'a dokunulmadi."

  say 'Nextcloud kaldiriliyor, dosyalari saklaniyor'
  nextcloud_kaldir

  adres=$(ip -4 route get 1.1.1.1 | sed -n 's/.* src \([0-9.]*\).*/\1/p')
  say "Bitti. Immich: http://$adres:2283"
  free -h
}

nextcloud_verisini_sil() {
  local birim cevap
  saglikli || die 'Immich calismiyor, hicbir sey silinmedi.'
  [ -s "$NC_BIRIMLER" ] || die 'Silinecek Nextcloud birimi kayitli degil.'
  echo 'KALICI olarak silinecek birimler:'
  sed 's/^/  /' "$NC_BIRIMLER"
  read -r -p "Nextcloud'daki tum dosyalar ve hesaplar geri getirilemez. Devam icin evet yaz: " cevap
  [ "$cevap" = evet ] || { echo 'Iptal edildi.'; exit 0; }
  while read -r birim; do
    if docker volume inspect "$birim" >/dev/null 2>&1; then docker volume rm "$birim"; fi
  done <"$NC_BIRIMLER"
  say 'Nextcloud verileri silindi.'
}

[ "$(id -u)" -eq 0 ] || die 'sudo ile calistir.'
command -v docker >/dev/null || die 'docker bulunamadi.'
case "${1:-}" in
  '') kur ;;
  --nextcloud-verisini-sil) nextcloud_verisini_sil ;;
  --durum)
    if saglikli; then echo 'Immich: calisiyor'; else echo 'Immich: YANIT YOK'; fi
    docker ps --format '{{.Names}} | {{.Status}}'
    free -h
    ;;
  *) die "Bilinmeyen secenek: $1" ;;
esac
