const { t, setLanguage } = require('./i18n');
'use strict';
const { app, BrowserWindow, ipcMain, nativeImage, powerSaveBlocker, screen } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { Config, Secrets, webUrl } = require('./config');
const { createControl } = require('./control');
const { Views } = require('./views');
const basic = require('./sources/basic');
const accounts = require('./sources/accounts');
const kick = require('./sources/kick');
const { Remote } = require('./remote');
const { Pin } = require('./pin');
const { Obs } = require('./sources/obs');

const DEMO = process.argv.includes('--demo');
const SMOKE = Boolean(global.PANEL_SMOKE);
const DESIGN_WIDTH = 1920;
const DESIGN_HEIGHT = 1080;
const UI = path.join(__dirname, '..', 'ui');

app.commandLine.appendSwitch('password-store', 'basic');
// The test window is off screen. Windows must not treat it as covered and put it to sleep.
app.commandLine.appendSwitch('disable-features', `TouchpadOverscrollHistoryNavigation${SMOKE ? ',CalculateNativeWinOcclusion' : ''}`);
if (DEMO && !SMOKE) app.setPath('userData', path.join(app.getPath('temp'), 'coral-panel-demo'));
if (!DEMO && !SMOKE) app.setPath('userData', path.join(app.getPath('appData'), 'coral-panel'));
if (!SMOKE && !app.requestSingleInstanceLock()) app.exit(0);

let window;
let views;
let config;
let secrets;
let pin;
let spotify;
let chats;
let remote;
let live;
let obs;
const control = createControl(DEMO);
const state = { config: null, linked: {}, system: null, weather: null, services: null, github: null, spotify: null, art: null, obs: { setup: true }, obsShot: '', calendar: null, chat: [], live: { known: false, live: false }, control: null, browser: null, night: false, cursorHidden: false, menuOpen: false, demo: DEMO };
const ui = { page: 'home', bounds: null, sitesAt: 0 };
let lastActivity = Date.now();
let nightAuto = false;

// ---------- state updates ----------
function publish(patch) {
  Object.assign(state, patch);
  if (window && !window.webContents.isDestroyed()) window.webContents.send('panel:state', patch);
  remote?.send('state', patch);
  if (obs && ('live' in patch || 'obs' in patch)) { placeLive(); previewObs(); }
}

// Preview frames go to the window on the PC less often, so that it does not keep fetching its own picture back over the network.
let shotSent = 0;
function publishShot(image) {
  if (image === state.obsShot) return;
  state.obsShot = image;
  if (window && !window.webContents.isDestroyed()) window.webContents.send('panel:state', { obsShot: image });
  if (image && Date.now() - shotSent < 2000) return;
  shotSent = Date.now();
  remote?.send('state', { obsShot: image });
}

function emit(name, value) {
  if (window && !window.webContents.isDestroyed()) window.webContents.send('panel:event', name, value);
  if (name === 'notice' || name === 'page') remote?.send('event', name, value);
}

const notice = message => emit('notice', String(message).slice(0, 200));

function publishLinks() {
  publish({
    linked: {
      spotify: spotify.linked, spotifyClient: Boolean(secrets.get('spotifyClientId')), github: Boolean(secrets.get('githubToken')),
      twitch: Boolean(secrets.get('twitchClientId') && secrets.get('twitchClientSecret')), redirect: accounts.REDIRECT, lockPin: pin.length, obs: Boolean(secrets.get('obsPassword')),
    },
  });
}

// ---------- regular polling ----------
class Poller {
  constructor(name, interval, read, same = (a, b) => JSON.stringify(a) === JSON.stringify(b)) {
    this.same = same;
    this.name = name;
    this.interval = interval;
    this.read = read;
    this.failures = 0;
    this.run = 0;
  }

  // Each round is numbered so that a late reply to an old request cannot overwrite new data after a settings change.
  async now() {
    clearTimeout(this.timer);
    const run = ++this.run;
    let value;
    try {
      value = await this.read();
      this.failures = 0;
    } catch (error) {
      this.failures++;
      value = { ...(state[this.name] || {}), error: error.name === 'TimeoutError' || error.message === 'fetch failed' ? t('Could not connect') : error.message };
    }
    if (run !== this.run) return;
    // Unchanged data should not redraw the screen. After a user command the reply is always sent.
    if (this.force || !this.same(value, state[this.name])) publish({ [this.name]: value });
    this.force = false;
    const base = this.interval();
    this.timer = setTimeout(() => this.now(), Math.min(base * 2 ** Math.min(this.failures, 4), Math.max(base, 30 * 60000)));
  }

  stop() {
    this.run++;
    clearTimeout(this.timer);
  }
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const awake = (day, night) => () => (state.night ? night : day);
const pollers = {
  system: new Poller('system', awake(4 * SECOND, MINUTE), async () => ({ ...(await basic.system()), panel: panelMemory(), browser: views.memory() })),
  weather: new Poller('weather', awake(15 * MINUTE, 30 * MINUTE), () => basic.weather(config.data.location)),
  services: new Poller('services', awake(MINUTE, 5 * MINUTE), () => basic.services(config.data, control)),
  control: new Poller('control', () => (state.menuOpen ? 4 * SECOND : 30 * SECOND), () => control.read()),
  calendar: new Poller('calendar', awake(15 * MINUTE, 60 * MINUTE), async () => (config.data.calendars.length ? { events: await basic.calendar(config.data.calendars) } : { empty: true })),
  github: new Poller('github', awake(5 * MINUTE, 30 * MINUTE), async () => {
    if (!secrets.get('githubToken')) return { setup: 'token' };
    if (!config.data.repos.length) return { setup: 'repos' };
    return accounts.github(secrets.get('githubToken'), config.data.repos);
  }),
  spotify: new Poller('spotify', () => (state.night ? (state.spotify?.playing ? 10 * SECOND : MINUTE) : ui.page === 'home' ? 4 * SECOND : 20 * SECOND), readSpotify, samePlayback),
  live: new Poller('live', awake(MINUTE, 5 * MINUTE), () => (config.data.streamPlatform === 'kick' ? kick.readLive(config.data.kickChannel) : live.read(config.data.twitchChannel))),
};

// Only the chat of the selected platform is followed at a time.
function joinChat() {
  const { streamPlatform, twitchChannel, kickChannel } = config.data;
  chats[streamPlatform === 'kick' ? 'twitch' : 'kick'].join('');
  chats[streamPlatform].join(streamPlatform === 'kick' ? kickChannel : twitchChannel);
  publish({ chat: chats[streamPlatform].messages });
}

// Cover images are hundreds of kilobytes. They are sent only when they change, not with the playback state.
async function readSpotify() {
  if (!spotify.linked) return { setup: true };
  const value = await spotify.read();
  if (value.cover && state.art?.url !== value.cover) publish({ art: { url: value.cover, image: spotify.art.image } });
  return value;
}

// If the song advances as expected the state is the same. The UI counts the time itself.
function samePlayback(a, b) {
  if (!a || !b) return a === b;
  const { position: p1, at: t1, ...one } = a;
  const { position: p2, at: t2, ...two } = b;
  return JSON.stringify(one) === JSON.stringify(two) && Math.abs(a.playing ? (p1 - t1) - (p2 - t2) : p1 - p2) < 1500;
}

function linkObs() {
  const { obsHost: host, obsPort: port } = config.data;
  obs.connect({ host, port, password: secrets.get('obsPassword') });
}

// While live, the picture comes from Kick instead of OBS, so the main PC carries no extra load.
const player = { base: 'https://player.kick.com/' };
function kickUrl() {
  const { kickView, streamPlatform, kickChannel } = config.data;
  return kickView && streamPlatform === 'kick' && kickChannel && state.live.live ? `${player.base}${kickChannel}?autoplay=true&muted=true` : '';
}

// The layout is refreshed only when the stream picture changes. Otherwise a site hidden during a swipe would come back to the front.
let placedKick = '';
function placeLive() {
  const url = kickUrl();
  if (url === placedKick) return;
  placedKick = url;
  placeViews();
}

// The preview is requested only while the stream page is open, so the main PC never renders frames for nothing.
function previewObs() {
  const page = config.data.pages.find(p => p.id === ui.page);
  let seconds = !state.night && page?.type === 'stream' && !kickUrl() ? config.data.obsPreview : 0;
  // During a stream or recording, the smooth preview must not disturb the game's frame times.
  if (seconds && (state.obs.stream?.on || state.obs.record?.on)) seconds = Math.max(2, seconds);
  if (seconds !== (obs.every || 0)) obs.preview(seconds);
}

function panelMemory() {
  return Math.max(0, app.getAppMetrics().reduce((sum, m) => sum + m.memory.workingSetSize * 1024, 0) - views.memory());
}

// Embeds the album cover in the panel and extracts its dominant color, as Spotify does.
async function artwork(url) {
  const host = new URL(url).hostname;
  if (!/(?:^|\.)(?:scdn\.co|spotifycdn\.com)$/.test(host)) throw new Error(t('Unknown cover address'));
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const image = nativeImage.createFromBuffer(bytes);
  if (image.isEmpty()) throw new Error(t('Could not read the cover'));
  // The image is embedded as received, without recompression.
  const type = bytes[0] === 0x89 ? 'image/png' : 'image/jpeg';
  return { image: `data:${type};base64,${bytes.toString('base64')}`, color: dominant(image.resize({ width: 16, height: 16 }).toBitmap()) };
}

function dominant(bgra) {
  let r = 0;
  let g = 0;
  let b = 0;
  let sum = 0;
  for (let i = 0; i < bgra.length; i += 4) {
    const [pb, pg, pr] = [bgra[i], bgra[i + 1], bgra[i + 2]];
    const weight = 4 + Math.max(pr, pg, pb) - Math.min(pr, pg, pb);
    r += pr * weight; g += pg * weight; b += pb * weight; sum += weight;
  }
  if (!sum) return '#3a3a40';
  // The color is darkened so that white text stays readable.
  const rgb = [r / sum, g / sum, b / sum];
  const scale = Math.min(1, 105 / Math.max(...rgb, 1));
  return `#${rgb.map(v => Math.round(v * scale).toString(16).padStart(2, '0')).join('')}`;
}

// ---------- night, cursor and idle ----------
const inNight = (hour, from, to) => (from === to ? false : from < to ? hour >= from && hour < to : hour >= from || hour < to);

function setNight(on, auto = false) {
  if (state.night === on) return;
  nightAuto = on && auto;
  // The site layer must not rise above the lock screen before the unlock animation ends.
  const delay = on || config.data.lock.open === 'none' ? 0 : config.data.lock.pace * 100 + 120;
  ui.sitesAt = Date.now() + delay;
  if (delay) setTimeout(placeViews, delay + 10);
  publish({ night: on });
  placeViews();
  previewObs();
  control.setBrightness(on ? config.data.nightBrightness : config.data.brightness).catch(error => console.error('[brightness]', error.message));
  applyProfile();
  if (!on) {
    lastActivity = Date.now();
    if (!DEMO) for (const p of Object.values(pollers)) p.now();
  }
}

// In power saver mode the GPU slows down and animations stutter, so it is used only at night.
function applyProfile() {
  const profile = state.night && config.data.nightSaver ? 'power-saver' : config.data.profile;
  control.setProfile(profile).catch(error => console.error('[power mode]', error.message));
  if (state.control?.profile) publish({ control: { ...state.control, profile } });
}

// Only real mouse movement brings the cursor back. Scrolling and keys keep the panel awake but do not show the cursor.
function activity(moved = true) {
  lastActivity = Date.now();
  if (state.cursorHidden && moved) {
    views.setCursorHidden(false);
    publish({ cursorHidden: false });
  }
}

// The screen is revived when the UI reports that it gets no frames. If that does not help, attempts become less frequent.
const revive = { next: 0, pause: 15 * SECOND };
async function stuck(on) {
  if (!on) { revive.pause = 15 * SECOND; revive.next = 0; return; }
  if (!process.env.CORAL_PANEL_SESSION || Date.now() < revive.next) return;
  revive.next = Date.now() + revive.pause;
  revive.pause = Math.min(revive.pause * 2, 5 * MINUTE);
  console.error('[display] no frames arriving, turning the screen off and on');
  try { console.error(`[display] ${await control.reviveDisplay()} turned on again`); } catch (error) { console.error('[display]', error.message); }
}

function tick() {
  const idle = Date.now() - lastActivity;
  const { cursorSeconds, homeMinutes, nightEnabled, nightFrom, nightTo } = config.data;
  if (!state.cursorHidden && idle >= cursorSeconds * SECOND) {
    views.setCursorHidden(true);
    publish({ cursorHidden: true });
  }
  const night = nightEnabled && inNight(new Date().getHours(), nightFrom, nightTo);
  const busy = views.all().some(i => i.view.webContents.isCurrentlyAudible()) || state.live.live || state.obs.stream?.on || state.obs.record?.on;
  if (night && !state.night && !busy && idle > 3 * MINUTE) setNight(true, true);
  if (!night && state.night && nightAuto) {
    // With a PIN, the screen only brightens in the morning. Opening it still needs the PIN.
    if (!pin.length) setNight(false);
    else { nightAuto = false; control.setBrightness(config.data.brightness).catch(error => console.error('[brightness]', error.message)); }
  }
  if (homeMinutes && !busy && !state.night && idle > homeMinutes * MINUTE && ui.page !== 'home') emit('home');
}

// ---------- views ----------
const zoom = () => {
  const { width, height } = window.getContentBounds();
  return Math.min(width / DESIGN_WIDTH, height / DESIGN_HEIGHT);
};

function placeViews() {
  const page = config.data.pages.find(p => p.id === ui.page);
  const live = page?.type === 'stream' && kickUrl();
  if (state.night || Date.now() < ui.sitesAt || !ui.bounds || !page || (page.type !== 'browser' && page.type !== 'web' && !live)) {
    views.show(null);
    return;
  }
  const z = zoom();
  const b = ui.bounds;
  const bounds = { x: Math.round(b.x * z), y: Math.round(b.y * z), width: Math.round(b.width * z), height: Math.round(b.height * z) };
  views.show(live ? { kind: 'live', id: 'kick', url: live, bounds } : { kind: page.type, id: page.id, url: page.url, bounds });
}

function layout() {
  const z = zoom();
  window.webContents.setZoomFactor(z);
  placeViews();
}

// ---------- requests from the UI ----------
async function changeControl(action) {
  await action();
  publish({ control: await control.read() });
}

function applyConfig(before) {
  const c = config.data;
  setLanguage(c.language);
  publish({ config: c });
  views.prune(c.pages);
  const changed = key => JSON.stringify(before[key]) !== JSON.stringify(c[key]);
  if (changed('obsHost') || changed('obsPort')) linkObs();
  placeLive();
  previewObs();
  if (DEMO) return;
  if (changed('pointer')) control.applyPointer(c.pointer).then(done => { if (!done) notice(t('Pointer settings need a one-time setup')); }, error => notice(error.message));
  if (changed('location')) pollers.weather.now();
  if (changed('repos')) pollers.github.now();
  if (changed('calendars')) pollers.calendar.now();
  if (changed('site') || changed('services')) pollers.services.now();
  if (changed('twitchChannel') || changed('kickChannel') || changed('streamPlatform')) { joinChat(); pollers.live.now(); }
  if (changed('profile') || changed('nightSaver')) applyProfile();
  if (changed('brightness') && !state.night) control.setBrightness(c.brightness).catch(error => notice(error.message));
}

const SECRET_INPUTS = { github: ['githubToken'], twitch: ['twitchClientId', 'twitchClientSecret'], obs: ['obsPassword'] };

const calls = new Map(Object.entries({
  init: () => state,
  saveConfig: patch => {
    const before = config.data;
    config.update(patch);
    applyConfig(before);
    return config.data;
  },
  activity: moved => activity(moved !== false),
  stuck: on => stuck(Boolean(on)),
  wake: () => {
    activity();
    if (state.night && pin.length) return 'locked';
    setNight(false);
    return 'open';
  },
  unlock: value => {
    activity();
    const result = pin.check(value);
    if (result.open) setNight(false);
    return result;
  },
  lockPin: value => { pin.set(value); publishLinks(); },
  sleep: () => setNight(true),
  page: (id, bounds) => {
    ui.page = String(id).slice(0, 40);
    const valid = bounds && ['x', 'y', 'width', 'height'].every(k => Number.isFinite(bounds[k])) && bounds.width > 0 && bounds.height > 0;
    ui.bounds = valid ? bounds : null;
    placeViews();
    previewObs();
  },
  freeze: () => views.freeze(),
  menu: open => { publish({ menuOpen: Boolean(open) }); if (open && !DEMO) pollers.control.now(); },
  goto: id => { if (state.night) setNight(false); activity(); emit('goto', String(id).slice(0, 40)); },
  viewShot: () => views.shot(),
  viewInput: event => { activity(); views.input(event); },

  browse: (input, fresh) => views.open(input, Boolean(fresh)),
  browserTab: id => views.select(id),
  browserCloseTab: id => views.closeTab(id),
  browserGo: action => views.go(action),
  browserQuit: () => views.quit(),
  browserClear: async () => { await views.clearData(); notice(t('Browser data deleted')); },
  retryPage: id => views.retryPage(id),

  findPlace: name => basic.findPlace(name),
  refresh: name => { if (!DEMO && Object.hasOwn(pollers, name)) return pollers[name].now(); },
  restartService: async id => {
    const service = config.data.services.find(s => s.id === id && s.kind === 'unit');
    if (!service) throw new Error(t('This service cannot be restarted from the panel'));
    await control.restartUnit(service.target);
    if (!DEMO) setTimeout(() => pollers.services.now(), 2000);
  },

  link: async (account, values) => {
    const keys = Object.hasOwn(SECRET_INPUTS, account) ? SECRET_INPUTS[account] : null;
    if (!keys || !Array.isArray(values) || values.length !== keys.length) throw new Error(t('Invalid connection'));
    keys.forEach((key, i) => secrets.set(key, values[i]));
    publishLinks();
    if (account === 'obs') { linkObs(); return; }
    live.reset();
    if (!DEMO) await (account === 'github' ? pollers.github : pollers.live).now();
  },
  unlink: async account => {
    if (account === 'spotify') spotify.unlink();
    else if (Object.hasOwn(SECRET_INPUTS, account)) for (const key of SECRET_INPUTS[account]) secrets.set(key, '');
    publishLinks();
    if (account === 'obs') { linkObs(); return; }
    live.reset();
    if (!DEMO) for (const name of ['github', 'spotify', 'live']) pollers[name].now();
  },
  spotifyLogin: async clientId => {
    if (clientId) {
      if (!/^[0-9a-f]{32}$/i.test(String(clientId).trim())) throw new Error(t('The client ID must be 32 characters'));
      secrets.set('spotifyClientId', clientId);
    }
    if (!secrets.get('spotifyClientId')) throw new Error(t('Enter the client ID first'));
    publishLinks();
    const url = await spotify.login(error => {
      notice(error ? error.message : t('Spotify connected'));
      publishLinks();
      pollers.spotify.now();
    });
    emit('page', 'browser');
    views.open(url, true);
  },
  spotify: async (action, value) => {
    if (DEMO) return;
    await spotify.act(action, value);
    // Spotify reports the new state after a short delay.
    setTimeout(() => { pollers.spotify.force = true; pollers.spotify.now(); }, 450);
  },

  obs: (action, target, value) => obs.act(String(action), target, value),
  info: async () => ({ ...(await control.info()), panel: app.getVersion() }),
  sink: id => changeControl(() => control.setSink(id)),
  volume: value => changeControl(() => control.setVolume(value)),
  mute: on => changeControl(() => control.setMuted(Boolean(on))),
  wifi: on => changeControl(() => control.setWifi(Boolean(on))),
  networks: () => control.networks(),
  joinNetwork: (ssid, password) => changeControl(() => control.joinNetwork(String(ssid), String(password || ''))),
  bluetooth: on => changeControl(() => control.setBluetooth(Boolean(on))),
  devices: scan => control.devices(Boolean(scan)),
  connectDevice: (mac, on) => changeControl(() => control.connectDevice(String(mac), Boolean(on))),
  profile: value => changeControl(async () => {
    await control.setProfile(value);
    config.update({ profile: value });
    publish({ config: config.data });
  }),
  warm: on => changeControl(() => control.setWarm(Boolean(on))),
  power: action => {
    if (action === 'panel') {
      if (SMOKE) return;
      // On an installed system the session script reopens the panel.
      if (!process.env.CORAL_PANEL_SESSION) app.relaunch();
      app.quit();
      return;
    }
    return control.power(action);
  },
}));

// A remote screen cannot change the layout or cursor of the screen here.
const LOCAL_ONLY = new Set(['page', 'freeze', 'activity', 'menu', 'stuck']);

async function runCall(name, args, fromRemote = false) {
  // The window on the PC is already opened with an SSH key, so it is not asked for the lock PIN as well.
  if (fromRemote && name === 'wake') { setNight(false); return { ok: true, value: 'open' }; }
  const call = calls.get(name);
  if (!call || (fromRemote && LOCAL_ONLY.has(name))) return { ok: false, error: t('Unknown request') };
  try {
    return { ok: true, value: await call(...args) };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

// Only the panel's own page can send requests. Websites cannot.
const isPanel = event => event.sender === window.webContents && event.senderFrame === event.sender.mainFrame;

function registerIpc() {
  ipcMain.handle('panel:call', async (event, name, ...args) => {
    if (!isPanel(event)) throw new Error(t('Unauthorized request'));
    return runCall(name, args);
  });
  ipcMain.on('view:drag', (event, delta) => {
    if (views.isActive(event.sender) && Number.isFinite(delta)) emit('drag', delta);
  });
  ipcMain.on('view:activity', (event, moved) => { if (views.owns(event.sender)) activity(moved !== false); });
}

function lockDown(wc) {
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  // The panel never leaves its own page. Reloading it is allowed: a language change in Settings does that.
  wc.on('will-navigate', event => { if (event.url !== wc.getURL()) event.preventDefault(); });
  wc.session.setPermissionRequestHandler((_, __, done) => done(false));
}

async function start() {
  const dir = app.getPath('userData');
  config = new Config(dir);
  setLanguage(config.data.language);
  secrets = new Secrets(dir);
  pin = new Pin(secrets);
  spotify = new accounts.Spotify(secrets, artwork);
  live = new accounts.TwitchLive(secrets);
  const show = platform => messages => { if (config.data.streamPlatform === platform) publish({ chat: messages }); };
  chats = { twitch: new accounts.TwitchChat(show('twitch')), kick: new kick.KickChat(show('kick')) };
  state.config = config.data;
  obs = new Obs({ publish: value => publish({ obs: value }), notice, shot: publishShot });

  const webPreferences = { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false };
  const windowed = DEMO || process.argv.includes('--window');
  window = new BrowserWindow({ width: 1920, height: 1080, useContentSize: true, show: false, fullscreen: !windowed, frame: windowed && !SMOKE, backgroundColor: '#0b0b0c', title: 'Coral Panel', autoHideMenuBar: true, webPreferences });
  window.removeMenu();
  views = new Views(window, { onChange: () => publish({ browser: views.state() }), onNotice: notice });
  state.browser = views.state();

  lockDown(window.webContents);
  registerIpc();
  publishLinks();
  if (DEMO) Object.assign(state, require('./demo').sample(), { control: await control.read() });

  window.on('resize', layout);
  window.webContents.on('render-process-gone', (_, details) => {
    console.error('[ui] closed:', details.reason);
    if (details.reason !== 'clean-exit') window.webContents.reload();
  });
  await window.loadURL(pathToFileURL(path.join(UI, 'index.html')).href);
  layout();
  if (SMOKE) {
    // A fully invisible window receives no mouse input, so a narrow edge stays on screen.
    window.setPosition(screen.getPrimaryDisplay().bounds.width - 12, 0);
    window.showInactive();
  } else window.show();

  if (!DEMO) {
    powerSaveBlocker.start('prevent-display-sleep');
    control.setBrightness(config.data.brightness).catch(error => console.error('[brightness]', error.message));
    for (const p of Object.values(pollers)) p.now();
    joinChat();
    applyProfile();
    control.applyPointer(config.data.pointer).catch(error => console.error('[pointer]', error.message));
  }
  linkObs();
  // Demo mode picks a random port so that it does not take the real panel's port.
  remote = new Remote({ dir, port: DEMO ? 0 : undefined, state, call: (name, ...args) => runCall(name, args, true) });
  await remote.start();
  setInterval(tick, 500);
}

app.on('window-all-closed', () => app.quit());
app.on('second-instance', () => window?.focus());
app.on('before-quit', () => {
  for (const p of Object.values(pollers)) p.stop();
  chats?.twitch.close();
  chats?.kick.close();
  obs?.close();
  remote?.stop();
  spotify?.stopLogin();
  control.stop();
});

const ready = app.whenReady().then(start);
ready.catch(error => {
  console.error('[panel] could not start:', error);
  if (!SMOKE) app.exit(1);
});

module.exports = { player, ready, inNight, dominant, get window() { return window; }, get remote() { return remote; }, get views() { return views; }, state, calls, setNight, publish, emit, webUrl };
