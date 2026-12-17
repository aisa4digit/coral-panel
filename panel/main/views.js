const { t } = require('./i18n');
'use strict';
// Real websites open in separate views, so sites that forbid embedding also work
// and no site can reach the panel's own UI or permissions.
const { WebContentsView, session, app } = require('electron');
const path = require('node:path');
const { webUrl } = require('./config');

const PARTITION = 'persist:web';
const MAX_TABS = 6;
const HIDE_CURSOR = '*, *::before, *::after { cursor: none !important; }';
const KEYS = new Set(['Enter', 'Backspace', t('Delete'), 'Tab', 'Escape', 'Up', 'Down', t('Left'), 'Right', t('Home'), 'End', 'PageUp', 'PageDown', 'A', 'C', 'X', 'Z']);
const ALLOWED = new Set(['fullscreen', 'clipboard-sanitized-write']);

function toAddress(input) {
  const raw = String(input || '').trim().slice(0, 2000);
  if (!raw) return '';
  const looksLikeUrl = /^https?:\/\//i.test(raw) || (!/\s/.test(raw) && (/^[^/]+\.[a-z]{2,}(?::\d+)?(?:[/?#]|$)/i.test(raw) || /^(?:localhost|(?:\d{1,3}\.){3}\d{1,3})(?::\d+)?(?:[/?#]|$)/i.test(raw)));
  return (looksLikeUrl && webUrl(raw)) || `https://duckduckgo.com/?q=${encodeURIComponent(raw)}`;
}

class Views {
  constructor(window, { onChange, onNotice }) {
    this.window = window;
    this.onChange = onChange;
    this.onNotice = onNotice;
    this.tabs = [];
    this.current = 0;
    this.pages = new Map();
    this.shown = null;
    this.cursorHidden = false;
    this.nextId = 1;

    const web = session.fromPartition(PARTITION);
    // Some sites show an old browser warning when they see the Electron name.
    web.setUserAgent(web.getUserAgent().replace(/ (?:Electron|coral-panel|Coral ?Panel)\/\S+/gi, ''));
    web.setPermissionRequestHandler((_, permission, done) => done(ALLOWED.has(permission)));
    web.setPermissionCheckHandler((_, permission) => ALLOWED.has(permission));
    web.on('will-download', (event, item) => {
      const name = path.basename(item.getFilename()).replace(/[^\p{L}\p{N} ._()-]/gu, '_') || 'download';
      item.setSavePath(path.join(app.getPath('downloads'), `${Date.now()}-${name}`));
      item.once('done', (_, state) => this.onNotice(state === 'completed' ? t('{name} downloaded', { name }) : t('{name} could not be downloaded', { name })));
    });
    this.session = web;
  }

  create(url, owner) {
    const view = new WebContentsView({
      webPreferences: { partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false, nodeIntegrationInSubFrames: true, preload: path.join(__dirname, 'view-preload.js') },
    });
    const wc = view.webContents;
    view.setBackgroundColor(owner === 'live' ? '#000000' : '#ffffff');
    // The stream's sound already comes from the main PC.
    if (owner === 'live') wc.setAudioMuted(true);
    view.setBorderRadius(16);
    view.setVisible(false);
    const item = { id: this.nextId++, view, owner, title: '', error: '', cursorKey: null };
    const home = new URL(url).origin;
    const guard = (event, target) => { if (!/^https?:/i.test(target) || (owner === 'live' && new URL(target).origin !== home)) event.preventDefault(); };
    wc.on('will-navigate', event => guard(event, event.url));
    wc.on('will-frame-navigate', event => { if (!/^(?:https?|about|data|blob):/i.test(event.url)) event.preventDefault(); });
    wc.on('will-redirect', event => guard(event, event.url));
    wc.setWindowOpenHandler(({ url: target }) => {
      if (/^https?:/i.test(target)) {
        if (owner === 'browser') this.open(target, true);
        else if (owner !== 'live') wc.loadURL(target).catch(() => {});
      }
      return { action: 'deny' };
    });
    const changed = () => this.onChange();
    wc.on('page-title-updated', (_, title) => { item.title = title; changed(); });
    for (const name of ['did-navigate', 'did-navigate-in-page', 'did-start-loading', 'did-stop-loading']) wc.on(name, changed);
    wc.on('did-start-navigation', details => { if (details.isMainFrame && !details.isSameDocument) { item.error = ''; item.cursorKey = null; } });
    wc.on('did-fail-load', (_, code, text, __, isMainFrame) => {
      // -3 is a load cancelled because the user went to a new address.
      if (isMainFrame && code !== -3) { item.error = t('Could not open the page. Check the address and the connection.'); this.place(); changed(); }
    });
    wc.on('did-finish-load', () => { if (this.cursorHidden) this.applyCursor(item); });
    wc.on('render-process-gone', () => { item.error = t('The page closed unexpectedly.'); this.place(); changed(); });
    view.setBounds({ x: 0, y: 0, width: 1280, height: 720 });
    this.window.contentView.addChildView(view);
    wc.loadURL(url).catch(() => {});
    return item;
  }

  destroy(item) {
    this.window.contentView.removeChildView(item.view);
    item.view.webContents.close();
  }

  // ---------- browser ----------
  open(input, fresh) {
    const url = toAddress(input);
    if (!url) return;
    const tab = this.tabs[this.current];
    if (!tab || fresh) {
      if (this.tabs.length >= MAX_TABS) {
        this.onNotice(t('At most {n} tabs can be open', { n: MAX_TABS }));
        return;
      }
      this.tabs.push(this.create(url, 'browser'));
      this.current = this.tabs.length - 1;
    } else {
      tab.error = '';
      tab.view.webContents.loadURL(url).catch(() => {});
    }
    this.place();
    this.onChange();
  }

  select(id) {
    const index = this.tabs.findIndex(t => t.id === id);
    if (index < 0) return;
    this.current = index;
    this.place();
    this.onChange();
  }

  closeTab(id) {
    const index = this.tabs.findIndex(t => t.id === id);
    if (index < 0) return;
    const [tab] = this.tabs.splice(index, 1);
    if (index < this.current) this.current--;
    this.current = Math.max(0, Math.min(this.current, this.tabs.length - 1));
    this.destroy(tab);
    this.place();
    this.onChange();
  }

  quit() {
    const tabs = this.tabs;
    this.tabs = [];
    this.current = 0;
    for (const tab of tabs) this.destroy(tab);
    this.place();
    this.onChange();
  }

  go(action) {
    const wc = this.tabs[this.current]?.view.webContents;
    if (!wc) return;
    this.tabs[this.current].error = '';
    if (action === 'back') wc.navigationHistory.goBack();
    else if (action === 'forward') wc.navigationHistory.goForward();
    else if (action === 'reload') wc.reload();
    this.place();
  }

  // ---------- web pages and layout ----------
  show(target) {
    this.shown = target;
    // The stream picture closes when it leaves the screen, so it does not keep playing in the background.
    for (const [id, entry] of this.pages) if (entry.live && (target?.kind !== 'live' || target.url !== entry.url)) { this.destroy(entry.item); this.pages.delete(id); }
    if (target?.kind === 'live' && !this.pages.has(target.id)) this.pages.set(target.id, { url: target.url, live: true, item: this.create(target.url, 'live') });
    if (target?.kind === 'web') {
      const old = this.pages.get(target.id);
      if (old && old.url !== target.url) { this.destroy(old.item); this.pages.delete(target.id); }
      if (!this.pages.has(target.id)) this.pages.set(target.id, { url: target.url, item: this.create(target.url, target.id) });
    }
    this.place();
  }

  // Frees the memory of web pages that were deleted or whose address changed.
  prune(pages) {
    for (const [id, entry] of this.pages) {
      if (entry.live) continue;
      const page = pages.find(p => p.id === id && p.type === 'web');
      if (page && page.url === entry.url && !page.hidden) continue;
      this.destroy(entry.item);
      this.pages.delete(id);
    }
  }

  active() {
    if (!this.shown) return null;
    return this.shown.kind === 'browser' ? this.tabs[this.current] || null : this.pages.get(this.shown.id)?.item || null;
  }

  place() {
    const active = this.active();
    for (const item of this.all()) {
      const visible = item === active && !item.error;
      if (visible) item.view.setBounds(this.shown.bounds);
      item.view.setVisible(visible);
    }
  }

  // A site is a separate layer and cannot move with the panel. During transitions and while a menu is open, a snapshot takes its place.
  async freeze() {
    const item = this.active();
    if (!item || item.error || !item.view.getVisible()) return '';
    const image = await Promise.race([item.view.webContents.capturePage().catch(() => null), new Promise(done => setTimeout(done, 250, null))]);
    if (this.active() === item) item.view.setVisible(false);
    return image && !image.isEmpty() ? `data:image/jpeg;base64,${image.toJPEG(82).toString('base64')}` : '';
  }

  // Picture and input of the open site when controlled from another computer.
  async shot() {
    const item = this.active();
    if (!item || item.error) return null;
    const image = await item.view.webContents.capturePage();
    return image.isEmpty() ? null : `data:image/jpeg;base64,${image.toJPEG(70).toString('base64')}`;
  }

  input(event) {
    const item = this.active();
    if (!item || !event) return;
    const wc = item.view.webContents;
    const { width, height } = item.view.getBounds();
    const at = v => Math.min(1, Math.max(0, Number(v) || 0));
    const x = Math.round(at(event.x) * width);
    const y = Math.round(at(event.y) * height);
    const delta = v => Math.min(2000, Math.max(-2000, Math.round(Number(v) || 0)));
    if (event.type === 'click') {
      const button = event.button === 'right' ? 'right' : 'left';
      wc.focus();
      wc.sendInputEvent({ type: 'mouseMove', x, y });
      for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x, y, button, clickCount: event.count === 2 ? 2 : 1 });
    } else if (event.type === 'move') wc.sendInputEvent({ type: 'mouseMove', x, y });
    else if (event.type === 'wheel') wc.sendInputEvent({ type: 'mouseWheel', x, y, deltaX: -delta(event.dx), deltaY: -delta(event.dy), canScroll: true });
    else if (event.type === 'text') wc.insertText(String(event.text).slice(0, 4000)).catch(() => {});
    else if (event.type === 'key' && KEYS.has(event.key)) {
      const modifiers = ['shift', 'control', 'alt'].filter(m => event[m]);
      wc.sendInputEvent({ type: 'keyDown', keyCode: event.key, modifiers });
      if (event.key === 'Enter') wc.sendInputEvent({ type: 'char', keyCode: '\r', modifiers });
      wc.sendInputEvent({ type: 'keyUp', keyCode: event.key, modifiers });
    }
  }

  all() {
    return [...this.tabs, ...[...this.pages.values()].map(p => p.item)];
  }

  owns(sender) {
    return this.all().some(i => i.view.webContents === sender);
  }

  isActive(sender) {
    return this.active()?.view.webContents === sender;
  }

  async applyCursor(item) {
    const wc = item.view.webContents;
    const key = item.cursorKey;
    item.cursorKey = null;
    try {
      if (key) await wc.removeInsertedCSS(key);
      if (this.cursorHidden) item.cursorKey = await wc.insertCSS(HIDE_CURSOR, { cssOrigin: 'user' });
    } catch { /* the view may have closed in the meantime */ }
  }

  setCursorHidden(hidden) {
    if (hidden === this.cursorHidden) return;
    this.cursorHidden = hidden;
    for (const item of this.all()) this.applyCursor(item);
  }

  memory() {
    const pids = new Set(this.all().map(i => i.view.webContents.getOSProcessId()));
    return app.getAppMetrics().filter(m => pids.has(m.pid)).reduce((sum, m) => sum + m.memory.workingSetSize * 1024, 0);
  }

  state() {
    const tab = this.tabs[this.current];
    const wc = tab?.view.webContents;
    return {
      open: this.tabs.length > 0,
      tabs: this.tabs.map((tab, i) => ({ id: tab.id, title: tab.title || tab.view.webContents.getURL() || t('Loading'), active: i === this.current })),
      url: wc?.getURL() || '', loading: Boolean(wc?.isLoading()), error: tab?.error || '',
      back: Boolean(wc?.navigationHistory.canGoBack()), forward: Boolean(wc?.navigationHistory.canGoForward()),
      pageErrors: Object.fromEntries([...this.pages].filter(([, p]) => p.item.error).map(([id, p]) => [id, p.item.error])),
    };
  }

  retryPage(id) {
    const entry = this.pages.get(id);
    if (!entry) return;
    entry.item.error = '';
    entry.item.view.webContents.loadURL(entry.url).catch(() => {});
    this.place();
    this.onChange();
  }

  async clearData() {
    this.quit();
    await this.session.clearStorageData();
    await this.session.clearCache();
  }
}

module.exports = { Views, toAddress };
