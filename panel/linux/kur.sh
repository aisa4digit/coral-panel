#!/bin/bash
# Coral Panel kurulumu.
#   sudo bash kur.sh            kurar veya günceller
#   sudo bash kur.sh --kaldir   paneli kaldırır, GNOME oturumuna döner (panel ayarları kalır)
set -euo pipefail

KULLANICI=coral
HEDEF=/opt/coral-panel
UYGULAMA=/home/$KULLANICI/.local/share/coral-panel/app
OTURUM=/usr/share/wayland-sessions/coral-panel.desktop
GDM=/etc/gdm3/daemon.conf
ESKI_ACILIS=/var/lib/coral-panel-eski-acilis
KAYNAK=$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)

[ "$(id -u)" = 0 ] || { echo "Bu betiği sudo ile çalıştır."; exit 1; }
KIMLIK=$(id -u "$KULLANICI")

oturum_sec() {
  local yol
  yol=$(busctl --system call org.freedesktop.Accounts /org/freedesktop/Accounts org.freedesktop.Accounts FindUserById x "$KIMLIK" | cut -d'"' -f2)
  busctl --system call org.freedesktop.Accounts "$yol" org.freedesktop.Accounts.User SetSession s "$1" >/dev/null
}

otomatik_giris() { # ac | kapat
  # Kapatırken dosya, panel kurulmadan önceki hâline döner.
  if [ "$1" = kapat ]; then
    if [ -e "$GDM.coral-yedek" ]; then mv "$GDM.coral-yedek" "$GDM"; fi
    return 0
  fi
  [ -e "$GDM.coral-yedek" ] || cp -a "$GDM" "$GDM.coral-yedek"
  sed -i '/^[[:space:]]*AutomaticLogin\(Enable\)\?[[:space:]]*=/d' "$GDM"
  grep -q '^\[daemon\]' "$GDM" || printf '\n[daemon]\n' >> "$GDM"
  sed -i "0,/^\[daemon\]/s//[daemon]\nAutomaticLoginEnable=true\nAutomaticLogin=$KULLANICI/" "$GDM"
}

if [ "${1:-}" = --kaldir ]; then
  oturum_sec gnome
  otomatik_giris kapat
  if [ -s "$ESKI_ACILIS" ]; then systemctl set-default "$(cat "$ESKI_ACILIS")"; rm -f "$ESKI_ACILIS"; fi
  rm -f "$OTURUM"
  rm -rf "$HEDEF"
  echo "Panel kaldırıldı, otomatik giriş kapatıldı. Yeniden başlatınca bilgisayar kurulumdan önceki gibi açılır."
  exit 0
fi

[ -f "$KAYNAK/coral-panel" ] && [ -f "$KAYNAK/resources/app/main/main.js" ] || { echo "Paket dosyaları eksik: $KAYNAK"; exit 1; }
[ "$KAYNAK" != "$HEDEF" ] || { echo "Kurulumu açtığın paket klasöründen çalıştır."; exit 1; }

echo "1/4 Gerekli paketler kuruluyor"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y --no-install-recommends labwc wlr-randr gammastep fonts-noto-color-emoji

echo "2/4 Panel dosyaları kopyalanıyor"
rm -rf "$HEDEF.yeni"
cp -r "$KAYNAK" "$HEDEF.yeni"
chown -R root:root "$HEDEF.yeni"
find "$HEDEF.yeni" -type d -exec chmod 755 {} +
find "$HEDEF.yeni" -type f -exec chmod 644 {} +
chmod 755 "$HEDEF.yeni/coral-panel" "$HEDEF.yeni/chrome_crashpad_handler" "$HEDEF.yeni"/linux/*.sh
chmod 4755 "$HEDEF.yeni/chrome-sandbox"
# Panelin kendi dosyaları kullanıcının klasöründe durur. Böylece sonraki güncellemeler sudo istemez.
# Electron, oturum ve açılış dosyaları root'ta kalır.
# Kullanıcı klasöründeki işlemler root olarak değil, kullanıcının kendi yetkisiyle yapılır.
runuser -u "$KULLANICI" -- mkdir -p "$(dirname "$UYGULAMA")"
runuser -u "$KULLANICI" -- rm -rf "$UYGULAMA"
runuser -u "$KULLANICI" -- cp -r "$HEDEF.yeni/resources/app" "$UYGULAMA"
rm -rf "$HEDEF.yeni/resources/app"
ln -s "$UYGULAMA" "$HEDEF.yeni/resources/app"
KULLANICI=$KULLANICI KOK="$HEDEF.yeni" bash "$HEDEF.yeni/linux/fare.sh" >/dev/null
rm -rf "$HEDEF"
mv "$HEDEF.yeni" "$HEDEF"

echo "3/4 Oturum ekleniyor"
install -m 644 "$HEDEF/linux/coral-panel.desktop" "$OTURUM"
oturum_sec coral-panel
# Bilgisayar metin modunda açılıyorsa grafik ekran hiç gelmez.
if [ "$(systemctl get-default)" != graphical.target ]; then
  [ -e "$ESKI_ACILIS" ] || systemctl get-default > "$ESKI_ACILIS"
  systemctl set-default graphical.target
fi

echo "4/4 Otomatik giriş"
if grep -q "^AutomaticLogin=$KULLANICI" "$GDM"; then
  echo "Otomatik giriş zaten açık."
else
echo "Açarsan bilgisayar açılınca panel parola sormadan gelir. Bilgisayarın başına geçen herkes panele erişebilir."
cevap=
read -r -p "Otomatik giriş açılsın mı? [e/H] " cevap || true
case "$cevap" in
  [eE]*) otomatik_giris ac; echo "Otomatik giriş açıldı." ;;
  *) echo "Otomatik giriş değiştirilmedi. Giriş ekranında parolanla girince panel açılır." ;;
esac
fi
# Panel şu an açıksa kapatılır, oturum betiği onu birkaç saniyede yeni sürümle açar.
if pkill -u "$KULLANICI" -f "^$HEDEF/coral-panel --ozone-platform=wayland"; then
  echo "Kurulum tamam. Panel birkaç saniye içinde yeni sürümle açılır."
else
  echo "Kurulum tamam. Panelin gelmesi için bilgisayarı yeniden başlat: sudo reboot"
fi
