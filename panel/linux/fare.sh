#!/bin/bash
# Bir kerelik: pencere yöneticisinin ayar klasörünü kullanıcıya taşır. Böylece fare hızı ve
# touchpad ayarları panelden, sudo istemeden değişir. kur.sh bunu kendisi de yapar.
#   sudo bash fare.sh
set -euo pipefail
KULLANICI=${KULLANICI:-coral}
KOK=${KOK:-/opt/coral-panel}
AYAR=/home/$KULLANICI/.local/share/coral-panel/labwc
[ "$(id -u)" = 0 ] || { echo "Bu betiği sudo ile çalıştır."; exit 1; }
[ ! -L "$KOK/linux/labwc" ] || { echo "Zaten hazır."; exit 0; }
# Kullanıcı klasöründeki işlemler kullanıcının kendi yetkisiyle yapılır.
runuser -u "$KULLANICI" -- mkdir -p "$AYAR"
runuser -u "$KULLANICI" -- test -e "$AYAR/rc.xml" || runuser -u "$KULLANICI" -- cp "$KOK/linux/labwc/rc.xml" "$AYAR/rc.xml"
rm -rf "$KOK/linux/labwc"
ln -s "$AYAR" "$KOK/linux/labwc"
echo "Hazır. Ayarlar, Fare sekmesinden değiştirebilirsin."
