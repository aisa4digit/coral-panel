'use strict';
// Kilit ekranının isteğe bağlı kısa şifresi. Meraklı eller içindir, gerçek bir güvenlik duvarı değildir.
// Yine de düz metin saklanmaz: uzunluk, rastgele tuz ve özet tek satırda durur.
const crypto = require('node:crypto');

const digest = (pin, salt) => crypto.scryptSync(pin, salt, 24).toString('hex');

class Pin {
  constructor(secrets) {
    this.secrets = secrets;
    this.wrong = 0;
    this.until = 0;
  }

  get parts() { return this.secrets.get('lockPin').split(':'); }

  // Arayüz kaç hane bekleyeceğini bilsin diye uzunluk paylaşılır. Şifre yoksa 0 olur.
  get length() { return Number(this.parts[0]) || 0; }

  set(value) {
    const pin = String(value ?? '');
    if (pin && !/^\d{4,6}$/.test(pin)) throw new Error('Şifre 4 ile 6 rakam arasında olmalı');
    const salt = crypto.randomBytes(8).toString('hex');
    this.secrets.set('lockPin', pin ? `${pin.length}:${salt}:${digest(pin, salt)}` : '');
    this.wrong = 0;
    this.until = 0;
  }

  // Beş yanlıştan sonra kısa bir bekleme girer.
  check(value, now = Date.now()) {
    if (!this.length) return { open: true };
    if (now < this.until) return { open: false, wait: Math.ceil((this.until - now) / 1000) };
    const [, salt, stored] = this.parts;
    const open = crypto.timingSafeEqual(Buffer.from(digest(String(value), salt)), Buffer.from(stored));
    this.wrong = open ? 0 : this.wrong + 1;
    if (this.wrong >= 5) { this.wrong = 0; this.until = now + 15000; return { open: false, wait: 15 }; }
    return { open };
  }
}

module.exports = { Pin };
