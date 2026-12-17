#!/bin/bash
# Nextcloud'u Cloudflare Tunnel ile kendi alan adinda yayinlar.
# Modemde veya guvenlik duvarinda port acmaz. Dosyalara ve veritabanina dokunmaz.
#
#   sudo ALAN=cloud.example.com bash nextcloud-yayinla.sh            hazirlar, internete ACMAZ
#   sudo ALAN=cloud.example.com bash nextcloud-yayinla.sh --ac       iki asamali dogrulamayi kontrol edip internete acar
#   sudo ALAN=cloud.example.com bash nextcloud-yayinla.sh --ac --2fasiz HESAP   yalniz bu hesapta 2FA sartini aramaz
#   sudo ALAN=cloud.example.com bash nextcloud-yayinla.sh --kapat    yayini durdurur
#   sudo ALAN=cloud.example.com bash nextcloud-yayinla.sh --durum    durumu gosterir
set -euo pipefail
export LC_ALL=C

ALAN=${ALAN:-}
YEREL=http://127.0.0.1:8080
SERVIS=nextcloud-tunnel
GIZLI_DIZIN=/etc/nextcloud-tunnel
TOKEN=$GIZLI_DIZIN/token
UNIT=/etc/systemd/system/$SERVIS.service
ANAHTAR=/usr/share/keyrings/cloudflare-public-v2.gpg
DEPO=/etc/apt/sources.list.d/cloudflared.list
PARCA=$((50 * 1024 * 1024)) # Cloudflare istek basina 100 MB kabul eder

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nHATA: %s\n' "$*" >&2; exit 1; }
trap 'printf "\nHATA: %s. satirda durdu. Betigi yeniden calistirmak guvenlidir.\n" "$LINENO" >&2' ERR

saglikli() {
  local yanit
  yanit=$(curl -fsS --max-time 10 "$1/status.php" 2>/dev/null) || return 1
  [[ $yanit == *'"installed":true'* ]]
}

kapsayici_bul() {
  local liste
  liste=$(docker ps -q --filter publish=8080)
  [ -n "$liste" ] || die '8080 portunu yayinlayan kapsayici bulunamadi.'
  [ "$(wc -l <<<"$liste")" -eq 1 ] || die '8080 icin birden fazla kapsayici var, elle bakilmali.'
  NC=$liste
}

occ() { docker exec -u www-data "$NC" php occ "$@" </dev/null; }

# Bir liste ayarina degeri, zaten yoksa sona ekler. Var olan degerlere dokunmaz.
listeye_ekle() {
  local ayar=$1 deger=$2 mevcut sira=0
  mevcut=$(occ config:system:get "$ayar" 2>/dev/null) || mevcut=
  if grep -qxF -- "$deger" <<<"$mevcut"; then echo "$ayar: $deger zaten var"; return 0; fi
  while occ config:system:get "$ayar" "$sira" >/dev/null 2>&1; do sira=$((sira + 1)); done
  occ config:system:set "$ayar" "$sira" --value="$deger"
}

# Betigin ilk surumunun yazdigi gecersiz "invalid IP" kayitlarini siler.
gecersiz_vekilleri_sil() {
  local sira deger
  for sira in {0..9}; do
    deger=$(occ config:system:get trusted_proxies "$sira" 2>/dev/null) || continue
    if [[ $deger == *'invalid IP'* ]]; then occ config:system:delete trusted_proxies "$sira"; fi
  done
}

hazirla() {
  local gateway girdi
  saglikli "$YEREL" || die 'Nextcloud su an saglikli yanit vermiyor, hicbir sey degistirilmedi.'
  kapsayici_bul

  say 'cloudflared kurulumu (Cloudflare resmi deposu)'
  curl -fsSL https://pkg.cloudflare.com/cloudflare-public-v2.gpg -o "$ANAHTAR"
  chmod 644 "$ANAHTAR"
  echo "deb [signed-by=$ANAHTAR] https://pkg.cloudflare.com/cloudflared any main" >"$DEPO"
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y cloudflared

  say 'Nextcloud ayarlari'
  gecersiz_vekilleri_sil
  listeye_ekle trusted_domains "$ALAN"
  # Tunelden gelen istekler kapsayiciya Docker ag gecidi adresinden ulasir.
  while read -r gateway; do
    # Ic aglarin gecidi yoktur, Docker bunlar icin "invalid IP" yazabilir.
    [[ $gateway =~ ^[0-9]+(\.[0-9]+){3}$ ]] || continue
    listeye_ekle trusted_proxies "$gateway"
  done < <(docker inspect -f '{{range .NetworkSettings.Networks}}{{println .Gateway}}{{end}}' "$NC")
  occ config:system:set overwrite.cli.url --value="https://$ALAN"
  occ config:system:set files.chunked_upload.max_size --type=integer --value="$PARCA"
  occ app:enable twofactor_totp

  say 'Tunel anahtari'
  install -d -m 700 "$GIZLI_DIZIN"
  if [ -s "$TOKEN" ]; then
    echo "Kayitli anahtar kullanilacak. Degistirmek icin once sil: sudo rm $TOKEN"
  else
    echo 'Cloudflare panelindeki tunel komutunu veya icindeki eyJ... anahtarini yapistir.'
    read -rs -p 'Anahtar (ekranda gorunmez): ' girdi
    echo
    [[ $girdi =~ (eyJ[A-Za-z0-9+/=_-]{40,}) ]] || die 'Gecerli bir tunel anahtari bulunamadi.'
    (umask 077; printf '%s' "${BASH_REMATCH[1]}" >"$TOKEN")
  fi

  cat >"$UNIT" <<EOF
[Unit]
Description=Nextcloud icin Cloudflare Tunnel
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

  saglikli "$YEREL" || die 'Ayarlardan sonra Nextcloud yanit vermiyor.'
  say 'Hazir. Nextcloud henuz internete acik DEGIL.'
  echo 'Siradaki: yerel adresten girip iki asamali dogrulamayi kur, sonra bu betigi --ac ile calistir.'
}

ac() {
  local kullanicilar kullanici durum eksik=0 istisna=
  if [ "${1:-}" = --2fasiz ]; then
    istisna=${2:-}
    [ -n "$istisna" ] || die '--2fasiz icin hesap adi gerekli.'
  elif [ $# -gt 0 ]; then
    die "Bilinmeyen secenek: $1"
  fi
  [ -s "$TOKEN" ] && [ -f "$UNIT" ] || die 'Once betigi seceneksiz calistir.'
  saglikli "$YEREL" || die 'Nextcloud yanit vermiyor.'
  kapsayici_bul
  gecersiz_vekilleri_sil

  say 'Iki asamali dogrulama kontrolu'
  kullanicilar=$(occ user:list | sed -n 's/^ *- \([^:]*\):.*/\1/p')
  [ -n "$kullanicilar" ] || die 'Kullanici listesi okunamadi.'
  while read -r kullanici; do
    durum=$(occ twofactorauth:state "$kullanici") || die "$kullanici durumu okunamadi."
    if [[ $durum == *'is enabled for user'* ]]; then
      echo "  $kullanici: acik"
    elif [ "$kullanici" = "$istisna" ]; then
      echo "  $kullanici: KAPALI (istegin uzerine atlandi, yalnizca parolayla korunuyor)"
    else
      echo "  $kullanici: KAPALI"
      eksik=1
    fi
  done <<<"$kullanicilar"
  [ "$eksik" -eq 0 ] || die 'Iki asamali dogrulamasi kapali hesap var, internete acilmadi.'

  say 'Tunel baslatiliyor'
  if ! systemctl enable --now "$SERVIS"; then
    systemctl disable --now "$SERVIS" 2>/dev/null || true
    die "Tunel baglanamadi. Ayrinti: sudo journalctl -u $SERVIS -n 30"
  fi
  for _ in {1..12}; do
    if saglikli "https://$ALAN"; then
      say "Acildi: https://$ALAN"
      return 0
    fi
    sleep 5
  done
  echo
  echo "Tunel calisiyor ama https://$ALAN henuz yanit vermiyor."
  echo "Cloudflare'de tunelin adresi $ALAN, hedefi http://localhost:8080 olmali."
  echo "DNS yeni acildiysa birkac dakika sonra tekrar dene: sudo ALAN=$ALAN bash $0 --durum"
  exit 1
}

durum() {
  echo "Tunel:    $(systemctl is-active "$SERVIS" 2>/dev/null || true)"
  if saglikli "$YEREL"; then echo 'Yerel:    calisiyor'; else echo 'Yerel:    YANIT YOK'; fi
  if saglikli "https://$ALAN"; then echo "Internet: calisiyor, https://$ALAN"; else echo 'Internet: YANIT YOK'; fi
}

[ "$(id -u)" -eq 0 ] || die 'sudo ile calistir.'
[ -n "$ALAN" ] || [ "${1:-}" = --kapat ] || die 'Alan adini ver: sudo ALAN=cloud.example.com bash nextcloud-yayinla.sh'
case "${1:-}" in
  '') hazirla ;;
  --ac) shift; ac "$@" ;;
  --kapat) systemctl disable --now "$SERVIS"; say 'Yayin durduruldu. Dosyalar ve ayarlar yerinde.' ;;
  --durum) durum ;;
  *) die "Bilinmeyen secenek: $1" ;;
esac
