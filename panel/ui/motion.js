// Scrolling that follows the finger exactly and settles like a spring when released.
// Positions are in pages: 0 is the first page, 1 is the second.
const OMEGA = 12;        // spring stiffness, settles softly in about 0.45 seconds
const QUIET = 90;        // the finger counts as lifted after this many ms without events
const still = matchMedia('(prefers-reduced-motion: reduce)');

// Scenes read these values to slide with the page and to draw at full speed while there is movement.
// saving: decorative animations stop while the power mode is power saver.
export const motion = { page: 0, busyUntil: 0, pointerX: 0.5, pointerY: 0.5, follow: true, saving: false, touchedUntil: 0 };
export const stir = (ms = 6000) => { motion.busyUntil = Math.max(motion.busyUntil, performance.now() + ms); };

// Sensitivity is between 1 and 10. It sets how closely the page follows the finger and when it changes.
export const feel = level => ({ gain: 0.7 + level * 0.1, threshold: 0.42 - level * 0.025, flick: 2.2 - level * 0.15, least: 0.16 - level * 0.012 });

export class Pager {
  // size: distance of one page (px), slack: movements shorter than this many px are ignored
  // tune: gives the multiplier for finger movement and the thresholds for changing pages
  constructor({ size, slack = 12, tune, count, index = 0, apply, onTarget, onSettle }) {
    Object.assign(this, { size, slack, tune, count, apply, onTarget, onSettle });
    this.position = index;
    this.target = index;
    this.velocity = 0;
    this.mode = 'idle';
    this.ignoring = false;
    this.lastEvent = 0;
    this.lastSize = 0;
    this.pending = 0;
  }

  // Is there a page to go to in this direction?
  room(direction) {
    const next = this.target + Math.sign(direction);
    return next >= 0 && next < this.count();
  }

  drag(delta) {
    const now = performance.now();
    const gap = now - this.lastEvent;
    const size = Math.abs(delta);
    this.lastEvent = now;
    if (this.ignoring) {
      // Inertia events after a page change do not count as a new movement. A clear new push does.
      const fresh = gap > 140 || (now - this.committedAt > 450 && size > 24 && size > this.lastSize * 2.2);
      this.lastSize = size;
      if (!fresh) return;
      this.ignoring = false;
      this.pending = 0;
    }
    this.lastSize = size;
    this.feel = this.tune();
    if (this.mode !== 'drag') {
      if (gap > 140) this.pending = 0;
      this.pending += delta;
      if (Math.abs(this.pending) < this.slack) return;
      delta = this.pending - Math.sign(this.pending) * this.slack;
      this.pending = 0;
      this.mode = 'drag';
      this.base = this.target;
      this.travel = (this.position - this.base) * this.size;
      this.velocity = 0;
    }
    stir();
    const step = delta * this.feel.gain;
    this.travel = Math.max(-this.size, Math.min(this.size, this.travel + step));
    const speed = step / this.size / (Math.min(60, Math.max(8, gap)) / 1000);
    this.velocity = this.velocity * 0.7 + speed * 0.3;
    this.schedule();
    clearTimeout(this.timer);
    if (Math.abs(this.travel) > this.size * 0.75) this.release();
    else this.timer = setTimeout(() => this.release(), QUIET);
  }

  release() {
    clearTimeout(this.timer);
    if (this.mode !== 'drag') return;
    // It must be pulled far enough or pushed in the same direction with clear speed.
    const part = this.travel / this.size;
    const { threshold, flick, least } = this.feel;
    const pushed = Math.abs(part) > least && Math.abs(this.velocity) > flick && Math.sign(this.velocity) === Math.sign(part);
    const step = Math.abs(part) > threshold || pushed ? Math.sign(part) : 0;
    const next = Math.max(0, Math.min(this.count() - 1, this.base + step));
    // At the ends it continues from the slowed position without jumping.
    this.position = this.shown();
    this.mode = 'spring';
    this.ignoring = true;
    this.committedAt = performance.now();
    // The speed cannot be high enough to overshoot the target, so the page does not swing back and forth.
    const left = next - this.position;
    this.velocity = Math.sign(this.velocity) === Math.sign(left) ? Math.sign(left) * Math.min(Math.abs(this.velocity), OMEGA * Math.abs(left)) : 0;
    this.aim(next);
  }

  go(index) {
    clearTimeout(this.timer);
    this.position = this.shown();
    this.mode = 'spring';
    this.velocity = 0;
    this.aim(Math.max(0, Math.min(this.count() - 1, index)));
  }

  jump(index) {
    clearTimeout(this.timer);
    this.mode = 'idle';
    this.position = index;
    this.target = index;
    this.velocity = 0;
    this.apply(index);
  }

  aim(index) {
    const changed = index !== this.target;
    this.target = index;
    stir();
    if (changed) this.onTarget?.(index);
    if (still.matches) { this.jump(index); this.onSettle?.(index); return; }
    this.schedule();
  }

  // The position seen on screen while dragging. It resists like rubber on the first and last page.
  shown() {
    if (this.mode !== 'drag') return this.position;
    const raw = this.base + this.travel / this.size;
    const last = this.count() - 1;
    if (raw < 0) return raw * 0.22;
    return raw > last ? last + (raw - last) * 0.22 : raw;
  }

  schedule() {
    if (this.frame) return;
    this.clock = performance.now();
    this.frame = requestAnimationFrame(now => this.tick(now));
  }

  tick(now) {
    this.frame = 0;
    const dt = Math.min(0.034, Math.max(0.001, (now - this.clock) / 1000));
    this.clock = now;
    if (this.mode === 'drag') { this.apply(this.shown()); return; }
    if (this.mode !== 'spring') return;
    // Exact solution of a critically damped spring. It does not shake even when frames are skipped.
    const x = this.position - this.target;
    const c = this.velocity + OMEGA * x;
    const e = Math.exp(-OMEGA * dt);
    this.position = this.target + (x + c * dt) * e;
    this.velocity = (this.velocity - OMEGA * c * dt) * e;
    if (Math.abs(this.position - this.target) < 0.0006 && Math.abs(this.velocity) < 0.01) {
      this.jump(this.target);
      this.onSettle?.(this.target);
      return;
    }
    this.apply(this.position);
    this.frame = requestAnimationFrame(t => this.tick(t));
  }

  stop() {
    clearTimeout(this.timer);
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.mode = 'idle';
  }
}
