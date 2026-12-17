'use strict';
// Settings live in a single JSON file. Secrets are in a separate file and are never sent to the UI.
const fs = require('node:fs');
const path = require('node:path');
const { CARD_OPTIONS, LOCK_OPTIONS, readOptions, slimOptions } = require('../ui/options.mjs');

const CARD_TYPES = ['clock', 'spotify', 'github', 'system', 'site', 'chat', 'calendar', 'notes'];
const PAGE_TYPES = ['grid', 'github', 'stream', 'browser', 'server', 'web', 'settings'];
const BACKGROUNDS = ['aurora', 'silk', 'contour', 'stars', 'music', 'none'];
const PAGE_MOTIONS = ['depth', 'slide', 'fade'];
const STACK_SCROLLS = ['both', 'horizontal', 'vertical'];
const POINTER_STYLES = ['system', 'light', 'dark', 'accent'];
const CARD_LOOKS = ['glass', 'solid', 'outline', 'clear'];
const PROFILES = ['power-saver', 'balanced', 'performance'];
const COLS = 12;
const ROWS = 12;

const card = (id, types, x, y, w, h) => ({ id, types, x, y, w, h });

const DEFAULTS = {
  version: 1,
  language: 'en',
  accent: '#ec2913',
  background: 'aurora',
  backgroundStrength: 60,
  pointerLight: true,
  profile: 'balanced',
  nightSaver: true,
  saverCalm: true,
  swipe: 4,
  pageMotion: 'depth',
  stackScroll: 'both',
  lock: readOptions(LOCK_OPTIONS, {}),
  cursorSeconds: 3,
  pointerStyle: 'system',
  pointerSize: 32,
  pointer: { speed: 0, accel: true, natural: true, mouseNatural: false, tap: true, left: false, scroll: 10 },
  homeMinutes: 5,
  brightness: 70,
  nightBrightness: 8,
  nightFrom: 1,
  nightTo: 8,
  nightEnabled: true,
  chatOnLive: true,
  location: { name: 'Ankara', lat: 39.9334, lon: 32.8597 },
  repos: [],
  site: { name: 'example.com', url: 'https://example.com/' },
  calendars: [],
  streamPlatform: 'twitch',
  twitchChannel: '',
  kickChannel: '',
  obsHost: '',
  obsPort: 4455,
  obsPreview: 0,
  kickView: true,
  notes: '',
  favorites: ['example.com', 'github.com', 'youtube.com', 'twitch.tv', 'mail.google.com', 'discord.com', 'reddit.com', 'wikipedia.org'],
  services: [
    { id: 'nextcloud', name: 'Nextcloud', note: 'Files and photos', kind: 'http', target: 'http://127.0.0.1:8080/status.php' },
  ],
  pages: [
    {
      id: 'home', type: 'grid', name: 'Home', hidden: false, url: '',
      cards: [
        card('clock', ['clock'], 0, 0, 7, 8),
        card('system', ['system'], 0, 8, 4, 4),
        card('center', ['site', 'chat', 'calendar'], 4, 8, 3, 4),
        card('spotify', ['spotify'], 7, 0, 5, 5),
        card('side', ['github', 'chat'], 7, 5, 5, 7),
      ],
    },
    { id: 'github', type: 'github', name: 'GitHub', hidden: false, url: '', cards: [] },
    { id: 'stream', type: 'stream', name: 'Stream', hidden: false, url: '', cards: [] },
    { id: 'browser', type: 'browser', name: 'Browser', hidden: false, url: '', cards: [] },
    { id: 'server', type: 'server', name: 'Server', hidden: false, url: '', cards: [] },
    { id: 'settings', type: 'settings', name: 'Settings', hidden: false, url: '', cards: [] },
  ],
};

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = (v, max, fallback = '') => (typeof v === 'string' ? v.trim().slice(0, max) : fallback);
const int = (v, min, max, fallback) => (Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback);
const real = (v, min, max, fallback) => (Number.isFinite(v) && v >= min && v <= max ? v : fallback);
const bool = (v, fallback) => (typeof v === 'boolean' ? v : fallback);
const ident = v => (typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v) ? v : null);

// Accepts only http and https addresses. Adds https when the scheme is missing.
function webUrl(value) {
  const raw = text(value, 2000).replace(/^webcal:/i, 'https:');
  if (!raw) return '';
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

function cleanCards(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const out = [];
  for (const item of value.slice(0, 24)) {
    if (!isObject(item)) continue;
    const id = ident(item.id);
    const types = [...new Set(Array.isArray(item.types) ? item.types : [])].filter(t => CARD_TYPES.includes(t)).slice(0, CARD_TYPES.length);
    if (!id || seen.has(id) || !types.length) continue;
    seen.add(id);
    const w = int(item.w, 2, COLS, 4);
    const h = int(item.h, 2, ROWS, 4);
    const entry = { id, types, w, h, x: int(item.x, 0, COLS - w, 0), y: int(item.y, 0, ROWS - h, 0) };
    // Appearance options of a card and its contents are written only when they were changed.
    if (CARD_LOOKS.includes(item.look) && item.look !== 'glass') entry.look = item.look;
    const scale = int(item.scale, 70, 140, 100);
    if (scale !== 100) entry.scale = scale;
    const rotate = int(item.rotate, 0, 120, 0);
    if (rotate) entry.rotate = rotate;
    const options = {};
    for (const type of types) {
      const slim = slimOptions(CARD_OPTIONS[type], isObject(item.options) ? item.options[type] : null);
      if (Object.keys(slim).length) options[type] = slim;
    }
    if (Object.keys(options).length) entry.options = options;
    out.push(entry);
  }
  return out;
}

function cleanPages(value) {
  const out = [];
  const ids = new Set();
  const singles = new Set();
  for (const item of Array.isArray(value) ? value.slice(0, 16) : []) {
    if (!isObject(item) || !PAGE_TYPES.includes(item.type)) continue;
    const id = ident(item.id);
    if (!id || ids.has(id)) continue;
    const repeatable = item.type === 'grid' || item.type === 'web';
    if (!repeatable && singles.has(item.type)) continue;
    const url = item.type === 'web' ? webUrl(item.url) : '';
    if (item.type === 'web' && !url) continue;
    ids.add(id);
    singles.add(item.type);
    out.push({
      id, type: item.type, name: text(item.name, 24) || 'Page', url,
      hidden: item.type === 'settings' ? false : bool(item.hidden, false),
      cards: item.type === 'grid' ? cleanCards(item.cards) : [],
    });
  }
  // Without a settings page there would be no way back from the panel.
  if (!out.some(p => p.type === 'settings')) out.push(structuredClone(DEFAULTS.pages.at(-1)));
  // At least one content page must stay visible.
  if (!out.some(p => p.type !== 'settings' && !p.hidden)) {
    const first = out.find(p => p.type !== 'settings');
    if (first) first.hidden = false;
    else out.unshift(structuredClone(DEFAULTS.pages[0]));
  }
  return out;
}

function cleanServices(value) {
  if (!Array.isArray(value)) return structuredClone(DEFAULTS.services);
  return value.slice(0, 16).filter(isObject).map(s => {
    const kind = s.kind === 'unit' ? 'unit' : 'http';
    const target = kind === 'http' ? webUrl(s.target) : (/^[a-zA-Z0-9@._-]{1,80}$/.test(s.target) && !s.target.startsWith('-') ? s.target : '');
    return { id: ident(s.id), name: text(s.name, 40), note: text(s.note, 80), kind, target };
  }).filter(s => s.id && s.name && s.target);
}

function cleanPointer(value) {
  const p = isObject(value) ? value : {};
  const d = DEFAULTS.pointer;
  return {
    speed: int(p.speed, -10, 10, d.speed), accel: bool(p.accel, d.accel), natural: bool(p.natural, d.natural), mouseNatural: bool(p.mouseNatural, d.mouseNatural),
    tap: bool(p.tap, d.tap), left: bool(p.left, d.left), scroll: int(p.scroll, 2, 30, d.scroll),
  };
}

function clean(input) {
  const c = isObject(input) ? input : {};
  const d = DEFAULTS;
  const loc = isObject(c.location) ? c.location : d.location;
  const site = isObject(c.site) ? c.site : d.site;
  return {
    version: 1,
    language: c.language === 'tr' ? 'tr' : 'en',
    accent: typeof c.accent === 'string' && /^#[0-9a-f]{6}$/i.test(c.accent) ? c.accent.toLowerCase() : d.accent,
    background: BACKGROUNDS.includes(c.background) ? c.background : d.background,
    backgroundStrength: int(c.backgroundStrength, 10, 100, d.backgroundStrength),
    pointerLight: bool(c.pointerLight, d.pointerLight),
    profile: PROFILES.includes(c.profile) ? c.profile : d.profile,
    nightSaver: bool(c.nightSaver, d.nightSaver),
    saverCalm: bool(c.saverCalm, d.saverCalm),
    swipe: int(c.swipe, 1, 10, d.swipe),
    pageMotion: PAGE_MOTIONS.includes(c.pageMotion) ? c.pageMotion : d.pageMotion,
    stackScroll: STACK_SCROLLS.includes(c.stackScroll) ? c.stackScroll : d.stackScroll,
    lock: readOptions(LOCK_OPTIONS, isObject(c.lock) ? c.lock : null),
    pointerStyle: POINTER_STYLES.includes(c.pointerStyle) ? c.pointerStyle : d.pointerStyle,
    pointerSize: int(c.pointerSize, 20, 64, d.pointerSize),
    pointer: cleanPointer(c.pointer),
    cursorSeconds: int(c.cursorSeconds, 1, 10, d.cursorSeconds),
    homeMinutes: int(c.homeMinutes, 0, 60, d.homeMinutes),
    brightness: int(c.brightness, 5, 100, d.brightness),
    nightBrightness: int(c.nightBrightness, 1, 60, d.nightBrightness),
    nightFrom: int(c.nightFrom, 0, 23, d.nightFrom),
    nightTo: int(c.nightTo, 0, 23, d.nightTo),
    nightEnabled: bool(c.nightEnabled, d.nightEnabled),
    chatOnLive: bool(c.chatOnLive, d.chatOnLive),
    location: { name: text(loc.name, 60) || d.location.name, lat: real(loc.lat, -90, 90, d.location.lat), lon: real(loc.lon, -180, 180, d.location.lon) },
    repos: [...new Set((Array.isArray(c.repos) ? c.repos : []).filter(r => typeof r === 'string' && /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/.test(r)))].slice(0, 12),
    site: { name: text(site.name, 40) || d.site.name, url: webUrl(site.url) || d.site.url },
    calendars: (Array.isArray(c.calendars) ? c.calendars : []).map(webUrl).filter(Boolean).slice(0, 6),
    twitchChannel: typeof c.twitchChannel === 'string' && /^[a-z0-9_]{0,25}$/i.test(c.twitchChannel) ? c.twitchChannel.toLowerCase() : '',
    streamPlatform: c.streamPlatform === 'kick' ? 'kick' : 'twitch',
    kickChannel: typeof c.kickChannel === 'string' && /^[a-z0-9_-]{0,30}$/i.test(c.kickChannel) ? c.kickChannel.toLowerCase() : '',
    obsHost: typeof c.obsHost === 'string' && /^[a-z0-9][a-z0-9.-]{0,79}$/i.test(c.obsHost.trim()) ? c.obsHost.trim() : '',
    obsPort: int(c.obsPort, 1, 65535, d.obsPort),
    obsPreview: [0, 0.1, 1, 2, 5].includes(c.obsPreview) ? c.obsPreview : 0,
    kickView: bool(c.kickView, d.kickView),
    notes: typeof c.notes === 'string' ? c.notes.slice(0, 4000) : '',
    favorites: (Array.isArray(c.favorites) ? c.favorites : d.favorites).map(f => text(f, 200)).filter(f => webUrl(f)).slice(0, 8),
    services: cleanServices(c.services),
    pages: cleanPages(Array.isArray(c.pages) ? c.pages : d.pages),
  };
}

// Writes to a temporary file first and then moves it, so that no half-written file is left behind.
function writeAtomic(file, data, mode) {
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, data, { mode });
  if (mode && process.platform !== 'win32') fs.chmodSync(temp, mode);
  fs.renameSync(temp, file);
}

function readJson(file) {
  for (const candidate of [file, `${file}.bak`]) {
    try {
      return JSON.parse(fs.readFileSync(candidate, 'utf8'));
    } catch (error) {
      if (error.code !== 'ENOENT') console.error(`[config] ${path.basename(candidate)} could not be read: ${error.message}`);
    }
  }
  return null;
}

class Config {
  constructor(dir) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    this.file = path.join(dir, 'config.json');
    this.data = clean(readJson(this.file));
  }

  update(patch) {
    if (!isObject(patch)) return this.data;
    this.data = clean({ ...this.data, ...patch });
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, `${this.file}.bak`);
    writeAtomic(this.file, `${JSON.stringify(this.data, null, 2)}\n`, 0o600);
    return this.data;
  }
}

const SECRET_KEYS = ['githubToken', 'spotifyClientId', 'spotifyRefresh', 'twitchClientId', 'twitchClientSecret', 'lockPin', 'obsPassword'];

class Secrets {
  constructor(dir) {
    this.file = path.join(dir, 'secrets.json');
    const stored = readJson(this.file);
    this.data = {};
    for (const key of SECRET_KEYS) if (typeof stored?.[key] === 'string') this.data[key] = stored[key];
  }

  get(key) {
    return this.data[key] || '';
  }

  set(key, value) {
    if (!SECRET_KEYS.includes(key)) throw new Error('Unknown key');
    const next = text(value, 600);
    if (next) this.data[key] = next;
    else delete this.data[key];
    writeAtomic(this.file, JSON.stringify(this.data), 0o600);
  }
}

module.exports = { Config, Secrets, clean, webUrl, DEFAULTS, CARD_TYPES, COLS, ROWS };
