import { html, render, useState, useEffect, useRef, useLayoutEffect } from '../node_modules/htm/preact/standalone.module.js';

import { translate } from './i18n.mjs';

export { html, render, useState, useEffect, useRef, useLayoutEffect };

// ---------- language ----------
// The language is kept in the browser as well, so tables built when a file loads are already in the right language.
// Changing it in Settings reloads the screen.
const LANGUAGE_KEY = 'coral-panel-language';
const language = localStorage.getItem(LANGUAGE_KEY) === 'tr' ? 'tr' : 'en';
const LOCALE = language === 'tr' ? 'tr-TR' : 'en-GB';
document.documentElement.lang = language;
export const t = (text, vars) => translate(language, text, vars);
function follow(config) {
  const wanted = config?.language === 'tr' ? 'tr' : 'en';
  if (!config || wanted === language) return false;
  localStorage.setItem(LANGUAGE_KEY, wanted);
  location.reload();
  return true;
}

// ---------- ortak durum ----------
export const store = { state: { ready: false, stack: {}, toast: '' }, listeners: new Set() };

export function set(patch) {
  const keys = Object.keys(patch).filter(key => store.state[key] !== patch[key]);
  if (!keys.length) return;
  store.state = { ...store.state, ...patch };
  for (const listener of store.listeners) listener(keys);
}

// Redraws only when the named fields change, so that a measurement does not tire the whole screen.
export function useStore(...wanted) {
  const [, force] = useState(0);
  useEffect(() => {
    const listener = keys => { if (keys.some(key => wanted.includes(key))) force(n => n + 1); };
    store.listeners.add(listener);
    return () => store.listeners.delete(listener);
  }, []);
  return store.state;
}

let toastTimer;
export function toast(message) {
  clearTimeout(toastTimer);
  set({ toast: message });
  toastTimer = setTimeout(() => set({ toast: '' }), 4500);
}

// Sends a request to the panel's main process. Shows errors on screen and returns undefined.
export async function call(name, ...args) {
  const result = await window.panel.call(name, ...args);
  if (result.ok) return result.value === undefined ? true : result.value;
  toast(result.error);
  return undefined;
}

// While live, the Stream page shows Kick's own player.
export const watchesKick = ({ config: c, live }) => Boolean(c.kickView && c.streamPlatform === 'kick' && c.kickChannel && live.live);

export const save = patch => call('saveConfig', patch);

export async function boot() {
  // When opened in a browser, it connects to the panel over the network.
  if (!window.panel) await (await import('./remote.js')).connect();
  window.panel.onState(patch => { if (!follow(patch.config)) set(patch); });
  const initial = await window.panel.call('init');
  if (follow(initial.value.config)) return;
  set({ ...initial.value, remote: Boolean(window.panel.remote), ready: true });
}

// ---------- cursor movement ----------
let lastMove = 0;
export function watchActivity() {
  let path = 0;
  let previous = 0;
  const report = event => {
    const now = Date.now();
    let moved = event.type === 'mousedown';
    if (event.type === 'mousemove') {
      // A tremble of a few pixels while two fingers touch the touchpad does not bring the cursor back.
      if (now - previous > 300) path = 0;
      previous = now;
      path += Math.abs(event.movementX) + Math.abs(event.movementY);
      if (path < 8) return;
      moved = true;
    }
    const reveal = moved && store.state.cursorHidden;
    if (now - lastMove < 250 && !reveal) return;
    lastMove = now;
    if (!store.state.remote) window.panel.call('activity', moved);
  };
  for (const name of ['mousemove', 'mousedown', 'keydown', 'wheel']) window.addEventListener(name, report, { passive: true, capture: true });
}

// ---------- renkler ----------
const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const toHex = rgb => `#${rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const luminance = hex => {
  const [r, g, b] = channels(hex).map(v => v / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export function applyAccent(hex) {
  let soft = hex;
  for (let i = 0; i < 14 && luminance(soft) < 0.29; i++) soft = toHex(channels(soft).map(v => v + (255 - v) * 0.12));
  const root = document.documentElement.style;
  root.setProperty('--ac', hex);
  root.setProperty('--ac-text', luminance(hex) > 0.24 ? '#0b0b0c' : '#ffffff');
  root.setProperty('--ac-soft', soft);
}

// The panel's own pointer. With System selected, the desktop pointer stays.
export function applyPointer({ pointerStyle: style, pointerSize: size, accent }) {
  const root = document.documentElement.style;
  if (style === 'system') { root.setProperty('--cursor', 'auto'); return; }
  const [fill, line] = { light: ['#ffffff', '#0b0b0c'], dark: ['#0b0b0c', '#ffffff'], accent: [accent, luminance(accent) > 0.5 ? '#0b0b0c' : '#ffffff'] }[style];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24"><path d="M4 2.5v17.2l4.5-4.2 2.9 6.3 3-1.4-2.9-6.2h6.3z" fill="${fill}" stroke="${line}" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
  const point = scale => Math.round((size / 24) * scale);
  root.setProperty('--cursor', `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${point(4)} ${point(2.5)}, auto`);
}

// ---------- formats ----------
const number = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const gb = bytes => `${bytes >= 100 * 1024 ** 3 ? Math.round(bytes / 1024 ** 3) : number.format(bytes / 1024 ** 3)} GB`;
export const clock = at => new Date(at).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
export const longDate = at => new Date(at).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });
export const weekday = at => new Date(at).toLocaleDateString(LOCALE, { weekday: 'short' });

export const count = (n, unit) => t(`{n} ${unit}${n === 1 ? '' : 's'}`, { n });

export function length(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const [h, m, s] = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), String(total % 60).padStart(2, '0')];
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export function ago(at, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - at) / 60000));
  if (minutes < 1) return t('now');
  if (minutes < 60) return t('{n} min', { n: minutes });
  if (minutes < 1440) return t('{n} hr', { n: Math.floor(minutes / 60) });
  return minutes < 2880 ? t('yesterday') : t('{n} days', { n: Math.floor(minutes / 1440) });
}

// Like ago(), but reads as a sentence: "14 min ago", "yesterday", "now".
export function agoText(at, now = Date.now()) {
  const minutes = Math.floor((now - at) / 60000);
  return minutes < 1 || (minutes >= 1440 && minutes < 2880) ? ago(at, now) : t('{time} ago', { time: ago(at, now) });
}

export function dayLabel(at, now = Date.now()) {
  const start = t => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((start(at) - start(now)) / 86400000);
  if (days <= 0) return t('today');
  return days === 1 ? t('tomorrow') : new Date(at).toLocaleDateString(LOCALE, days < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'short' });
}

export function useNow(ms) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms]);
  return now;
}

// While dragging, sends at most one request every 120 ms instead of one per pixel. The last value is always sent.
export function useThrottled(send) {
  const ref = useRef({ timer: 0, value: undefined, send });
  ref.current.send = send;
  return value => {
    const r = ref.current;
    r.value = value;
    if (r.timer) return;
    r.timer = setTimeout(() => { r.timer = 0; r.send(r.value); }, 120);
  };
}

// While the user holds the slider, an old value from outside must not pull it back.
export function Slider({ value, label, min = 0, max = 100, onInput, disabled }) {
  const [local, setLocal] = useState(null);
  const release = useRef(0);
  const send = useThrottled(onInput);
  useEffect(() => () => clearTimeout(release.current), []);
  const change = event => {
    const next = Number(event.target.value);
    setLocal(next);
    send(next);
    clearTimeout(release.current);
    release.current = setTimeout(() => setLocal(null), 1500);
  };
  return html`<input type="range" aria-label=${label} min=${min} max=${max} value=${local ?? value ?? 0} disabled=${disabled} onInput=${change} style=${{ '--fill': `${(((local ?? value ?? min) - min) / (max - min)) * 100}%` }} />`;
}

const PATHS = {
  close: 'M5 5l14 14M19 5L5 19', plus: 'M12 4v16M4 12h16', minus: 'M4 12h16', back: 'M15 5l-7 7 7 7', forward: 'M9 5l7 7-7 7', reload: 'M20 12a8 8 0 1 1-2.4-5.7M20 3.5v4.2h-4.2',
  up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6', power: 'M12 3v9M6.5 6.5a8 8 0 1 0 11 0', sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11', silent: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  speaker: 'M7 3.5h10a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5zM12 11.2a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4zM12 7h.01',
  bluetooth: 'M7 7.5l10 9-5 4.5V3l5 4.5-10 9', screen: 'M4 5h16v11H4zM9 20h6M12 16v4', check: 'M5 12.5l4.5 4.5L19 7.5',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
};
const SOLID = { play: 'M7 4v16l13-8z', pause: 'M6 4h4v16H6zM14 4h4v16h-4z', previous: 'M5 5h3v14H5zM20 5v14L9 12z', next: 'M16 5h3v14h-3zM4 5v14l11-7z' };

export const Icon = ({ name, size = 24 }) => (SOLID[name]
  ? html`<svg width=${size} height=${size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d=${SOLID[name]} /></svg>`
  : html`<svg width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${PATHS[name]} /></svg>`);
