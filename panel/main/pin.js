const { t } = require('./i18n');
'use strict';
// The optional short PIN of the lock screen. It is for curious hands, not a real security barrier.
// Even so it is not stored as plain text: length, random salt and digest sit on one line.
const crypto = require('node:crypto');

const digest = (pin, salt) => crypto.scryptSync(pin, salt, 24).toString('hex');

class Pin {
  constructor(secrets) {
    this.secrets = secrets;
    this.wrong = 0;
    this.until = 0;
  }

  get parts() { return this.secrets.get('lockPin').split(':'); }

  // The length is shared so that the UI knows how many digits to expect. It is 0 without a PIN.
  get length() { return Number(this.parts[0]) || 0; }

  set(value) {
    const pin = String(value ?? '');
    if (pin && !/^\d{4,6}$/.test(pin)) throw new Error(t('The PIN must be 4 to 6 digits'));
    const salt = crypto.randomBytes(8).toString('hex');
    this.secrets.set('lockPin', pin ? `${pin.length}:${salt}:${digest(pin, salt)}` : '');
    this.wrong = 0;
    this.until = 0;
  }

  // Five wrong attempts start a short wait.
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
