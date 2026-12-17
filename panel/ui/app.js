import { watchFrames } from './beat.js';
import { html, render, useState, useEffect, useRef, useLayoutEffect, useStore, store, set, call, boot, toast, watchActivity, applyAccent, applyPointer, watchesKick, Icon, t } from './lib.js';
import { Pager, motion, stir, feel } from './motion.js';
import { Backdrop, wakeScenes } from './scenes.js';
import { LockLayer } from './lock.js';
import { Corner } from './menu.js';
import { currentPage } from './site.js';
import { Page } from './pages.js';

const visiblePages = config => config.pages.filter(p => !p.hidden);
const indexOf = (config, id) => Math.max(0, visiblePages(config).findIndex(p => p.id === id));
const isSite = page => page?.type === 'web' || page?.type === 'browser';
const hasSite = page => isSite(page) || (page?.type === 'stream' && watchesKick(store.state));

let pager;
let root;

// ---------- page position ----------
// The position is written straight to the styles on every frame and the UI is not redrawn. This is what keeps it smooth.
function place(position) {
  motion.page = position;
  root.querySelectorAll('.page').forEach((section, i) => {
    const d = i - position;
    const far = Math.abs(d);
    section.style.visibility = far > 1.02 ? 'hidden' : '';
    if (far > 1.02) { section.style.transform = `translate3d(${Math.sign(d) * 2100}px,0,0)`; return; }
    const near = Math.min(1, far);
    const kind = motion.saving ? 'slide' : store.state.config.pageMotion;
    section.style.transform = far < 0.0005 ? '' : kind === 'fade' ? `translate3d(${d * 160}px,0,0)` : `translate3d(${d * 1920}px,0,0)${kind === 'depth' ? ` scale(${1 - near * 0.04})` : ''}`;
    section.style.opacity = kind === 'fade' ? Math.max(0, 1 - near * 1.6) : kind === 'depth' ? 1 - near * 0.4 : 1;
  });
  // While the page slides, the cursor hides and buttons passing under it do not flicker.
  root.toggleAttribute('data-moving', Boolean(pager) && pager.mode !== 'idle');
  // The selected page marker also slides between two tabs with the finger.
  const tabs = root.querySelectorAll('.nav .tab');
  const pick = i => tabs[Math.max(0, Math.min(tabs.length - 1, i))];
  const [low, high] = [pick(Math.floor(position)), pick(Math.ceil(position))];
  const part = position - Math.floor(position);
  const mark = root.querySelector('.mark');
  mark.style.transform = `translate3d(${low.offsetLeft + (high.offsetLeft - low.offsetLeft) * part}px,0,0)`;
  mark.style.width = `${low.offsetWidth + (high.offsetWidth - low.offsetWidth) * part}px`;
}

// ---------- siteler ----------
// A second request during the wait shares the same preparation. A release also waits until preparation is done.
let freezing = null;
let waiting = 0;

function hold() {
  if (store.state.remote) return Promise.resolve();
  freezing ||= (async () => {
    const { page } = store.state;
    const result = await window.panel.call('freeze');
    if (!result.ok || !result.value) return;
    set({ frozen: { page, image: result.value } });
    await new Promise(requestAnimationFrame);
  })();
  return freezing;
}

async function unhold() {
  if (store.state.remote) return;
  const pending = freezing;
  freezing = null;
  await pending;
  if (freezing) return;
  const { page, frozen } = store.state;
  const box = root.querySelector(`section[data-page="${page}"] [data-slot]`)?.getBoundingClientRect();
  window.panel.call('page', page, box ? { x: box.x, y: box.y, width: box.width, height: box.height } : null);
  // The snapshot stays underneath until the real site appears, so there is no flicker.
  if (frozen) setTimeout(() => { if (!freezing) set({ frozen: null }); }, 150);
}

async function goTo(index) {
  if (hasSite(currentPage())) await hold();
  pager.go(index);
}

async function dragPages(delta) {
  if (store.state.night && !store.state.remote) return;
  if (waiting) { waiting += delta; return; }
  if (!freezing && hasSite(currentPage())) {
    // Movement that arrives while the site's snapshot is being prepared is collected and applied at once when ready.
    waiting = delta;
    await hold();
    const sum = waiting;
    waiting = 0;
    pager.drag(sum);
    return;
  }
  pager.drag(delta);
}

const step = direction => goTo(pager.target + direction);

// ---------- touchpad ----------
// The direction is decided in the first few pixels and does not change until the finger lifts.
let axis = '';
let axisTimer;
let stack = null;
let sum = { x: 0, y: 0 };
let notched = 0;
function wheel(event) {
  if (event.ctrlKey || (store.state.night && !store.state.remote)) return;
  motion.touchedUntil = performance.now() + 8000;
  let { deltaX: x, deltaY: y } = event;
  const card = event.target.closest?.('.card')?.pager;
  const mode = store.state.config.stackScroll;
  // A single notch of a mouse wheel is not a drag. It moves exactly one step.
  if (!axis && !sum.x && !sum.y && y === 0 && Math.abs(x) >= 100 && x % 20 === 0) {
    const now = performance.now();
    if (now - notched < 350) return;
    notched = now;
    if (card && mode !== 'vertical' && card.room(x)) card.go(card.target + Math.sign(x));
    else step(Math.sign(x));
    return;
  }
  clearTimeout(axisTimer);
  axisTimer = setTimeout(() => { axis = ''; stack = null; sum = { x: 0, y: 0 }; }, 150);
  if (!axis) {
    sum.x += x;
    sum.y += y;
    if (Math.hypot(sum.x, sum.y) < 10) return;
    ({ x, y } = sum);
    axis = Math.abs(x) > Math.abs(y) * 1.3 ? 'x' : 'y';
    // Over a card with more contents, horizontal movement goes through the card first and changes the page after the last one.
    stack = !card ? null : axis === 'x' ? (mode !== 'vertical' && card.room(x) ? card : null) : mode !== 'horizontal' ? card : null;
  }
  if (stack) stack.drag(axis === 'x' ? x : y);
  else if (axis === 'x') dragPages(x);
}

// ---------- stream ----------
// When the stream starts, the first card that contains chat switches to it. When it ends, the card returns to its first content.
function followLive(live) {
  const { config, stack: shown } = store.state;
  if (!config.chatOnLive) return;
  const card = config.pages.flatMap(p => p.cards).find(c => c.types.includes('chat'));
  if (card) set({ stack: { ...shown, [card.id]: live ? card.types.indexOf('chat') : 0 } });
}

// ---------- parts ----------
// In power saver mode decorative animations stop. Only short movements that explain an action remain.
function Saving() {
  const { control, config } = useStore('control', 'config');
  const on = config.saverCalm && control?.profile === 'power-saver';
  useLayoutEffect(() => {
    motion.saving = on;
    document.body.classList.toggle('calm', on);
    wakeScenes();
  }, [on]);
  return null;
}

function Scene() {
  const { config, spotify, night, page, remote } = useStore('config', 'spotify', 'night', 'page');
  const covered = config.pages.find(p => p.id === page)?.type === 'web';
  return html`<${Backdrop} kind=${config.background} accent=${config.accent} art=${spotify?.playing ? spotify.color : ''} strength=${config.backgroundStrength} paused=${(night && !remote) || covered} />`;
}

// A soft light that follows the cursor behind the cards
function Glow() {
  const { cursorHidden, config, control, remote } = useStore('cursorHidden', 'config', 'control');
  motion.follow = config.pointerLight && !(config.saverCalm && control?.profile === 'power-saver');
  if (!motion.follow) return null;
  return html`<div class=${`glow ${cursorHidden && !remote ? 'off' : ''}`} aria-hidden="true"></div>`;
}

function Toast() {
  const { toast: message } = useStore('toast');
  return message ? html`<div class="toast" role="status">${message}</div>` : null;
}

function Nav({ pages, page }) {
  const { browser, remote } = useStore('browser');
  return html`<nav class="nav" aria-label=${t('Pages')}><i class="mark" aria-hidden="true"></i>${pages.map((p, i) => {
    const running = p.type === 'browser' && browser.open;
    return html`<div key=${p.id} class=${`tab ${p.id === page ? 'now' : ''}`}><button class="cut" aria-current=${p.id === page ? 'page' : undefined} onClick=${() => goTo(i)}>${t(p.name)}</button>${running && html`<button class="icon quit" aria-label=${t('Close the browser')} onClick=${() => call('browserQuit')}><${Icon} name="close" size=${20} /></button>`}</div>`;
  })}${remote && html`<button class="there" onClick=${() => call('goto', page)}><${Icon} name="screen" size=${22} />${t('Show on Coral')}</button>`}<${Corner} /></nav>`;
}

function App() {
  const state = useStore('config', 'page', 'night', 'cursorHidden', 'live', 'browser', 'menu', 'goto');
  const { config, browser, night, cursorHidden, remote, menu } = state;
  const holder = useRef(null);
  const [seen, setSeen] = useState({});
  const pages = visiblePages(config);
  const index = indexOf(config, state.page);
  const page = pages[index];
  const order = pages.map(p => p.id).join();

  useLayoutEffect(() => applyAccent(config.accent), [config.accent]);
  useLayoutEffect(() => applyPointer(config), [config.pointerStyle, config.pointerSize, config.accent]);

  pager ||= new Pager({
    size: 1920, slack: 30, tune: () => feel(store.state.config.swipe), count: () => visiblePages(store.state.config).length, index, apply: place,
    onTarget: next => set({ page: visiblePages(store.state.config)[next].id }),
    onSettle: () => { if (!store.state.menu) unhold(); },
  });
  // When a page is added, deleted or moved, the open page stays in place.
  useLayoutEffect(() => {
    root = holder.current;
    if (state.page !== page.id) set({ page: page.id });
    pager.jump(index);
  }, [order]);
  useLayoutEffect(() => place(pager.shown()));

  useEffect(() => {
    if (!state.goto) return;
    const next = pages.findIndex(p => p.id === state.goto);
    set({ goto: '' });
    if (next >= 0) goTo(next);
  }, [state.goto]);

  const live = state.live.live;
  const first = useRef(true);
  useEffect(() => {
    if (first.current && !live) { first.current = false; return; }
    first.current = false;
    followLive(live);
  }, [live]);

  // Neighboring pages are prepared in advance so that the first frame of a swipe does not stutter.
  useEffect(() => {
    const timer = setTimeout(() => setSeen(old => ({ ...old, ...Object.fromEntries(pages.slice(Math.max(0, index - 1), index + 2).map(p => [p.id, true])) })), 450);
    return () => clearTimeout(timer);
  }, [index, order]);

  const open = browser.open && !browser.error;
  useEffect(() => { if (pager.mode === 'idle' && !menu) unhold(); }, [page.id, page.url, open, night, browser.tabs.length > 0, Boolean(browser.pageErrors[page.id]), order]);
  useEffect(() => {
    if (!remote) window.panel.call('menu', Boolean(menu));
    if (menu) { if (hasSite(page)) hold(); } else if (pager.mode === 'idle') unhold();
  }, [menu]);
  // A site page opened remotely is also opened on Coral's screen, because the picture comes from there.
  useEffect(() => { if (remote && isSite(page)) call('goto', page.id); }, [page.id]);

  return html`<div ref=${holder} class=${`screen ${cursorHidden && !remote ? 'no-cursor' : ''} ${config.background === 'none' ? 'plain' : `bg-${config.background}`}`} onWheel=${wheel}>
    <${Scene} /><${Glow} />
    <main>${pages.map(p => html`<section key=${p.id} data-page=${p.id} class="page" aria-label=${t(p.name)} inert=${p.id !== page.id}>${(seen[p.id] || p.id === page.id) && html`<${Page} page=${p} shown=${p.id === page.id} />`}</section>`)}</main>
    <${Nav} pages=${pages} page=${page.id} />
    <${LockLayer} /><${Toast} /><${Saving} />
  </div>`;
}

// ---------- olaylar ----------
watchFrames(stuck => { if (!store.state.remote) window.panel.call('stuck', stuck); });
window.addEventListener('keydown', event => {
  if ((store.state.night && !store.state.remote) || store.state.lockPreview) return;
  if (/^(INPUT|TEXTAREA)$/.test(event.target.tagName) || event.target.closest?.('[data-keys]')) return;
  if (event.key === 'ArrowRight') step(1);
  if (event.key === 'ArrowLeft') step(-1);
});

// The light follows the cursor with a slight delay. It only moves, nothing is repainted.
const glow = { x: 960, y: 540, toX: 960, toY: 540, frame: 0 };
function followPointer() {
  glow.x += (glow.toX - glow.x) * 0.14;
  glow.y += (glow.toY - glow.y) * 0.14;
  motion.pointerX = glow.x / 1920;
  motion.pointerY = glow.y / 1080;
  const light = root?.querySelector('.glow');
  if (light) light.style.transform = `translate3d(${glow.x - 420}px,${glow.y - 420}px,0)`;
  const left = Math.abs(glow.toX - glow.x) + Math.abs(glow.toY - glow.y);
  glow.frame = left > 0.6 ? requestAnimationFrame(followPointer) : 0;
}

// The site layer is placed again when the stream picture opens, closes or moves.
window.addEventListener('slot', () => { if (pager?.mode === 'idle' && !store.state.menu) unhold(); });

let scale = 1;
window.addEventListener('pointermove', event => {
  const box = root?.getBoundingClientRect();
  if (!box) return;
  glow.toX = (event.clientX - box.left) / scale;
  glow.toY = (event.clientY - box.top) / scale;
  stir(4000);
  if (motion.follow && !glow.frame) glow.frame = requestAnimationFrame(followPointer);
}, { passive: true });

// In a window on another computer, the panel shrinks to fit the window.
function fit() {
  scale = Math.min(innerWidth / 1920, innerHeight / 1080);
  document.documentElement.style.setProperty('--fit', scale);
}

await boot();
window.panel.onEvent((name, value) => {
  if (name === 'notice') toast(value);
  if (name === 'drag') dragPages(value);
  if (name === 'home') goTo(0);
  if (name === 'goto') set({ goto: value });
  if (name === 'page') {
    const target = store.state.config.pages.find(p => p.type === value);
    if (target && !target.hidden) set({ goto: target.id });
    else if (target) toast(`${target.name} is hidden. You can show it in Settings.`);
  }
});
if (store.state.remote) {
  document.body.classList.add('remote');
  fit();
  window.addEventListener('resize', fit);
}
set({ page: visiblePages(store.state.config)[0].id });
watchActivity();
render(html`<${App} />`, document.getElementById('app'));
