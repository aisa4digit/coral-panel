import { html, useState, useEffect, useRef, useStore, useNow, store, set, call, clock, longDate, dayLabel, Icon, t } from './lib.js';
import { Haze } from './haze.js';
import { Status } from './menu.js';
import { Backdrop, Valley } from './scenes.js';

// ---------- saat ----------
// Every digit sits in a box of the same width, so the difference between 1 and 8 does not shift the clock.
const Cells = ({ value }) => html`<span class="cells num">${[...value].map((c, i) => html`<i key=${i} class=${c === ':' ? 'colon' : ''}>${c}</i>`)}</span>`;

function Hands({ now, seconds }) {
  const d = new Date(now);
  const s = d.getSeconds();
  const m = d.getMinutes() + s / 60;
  const h = (d.getHours() % 12) + m / 60;
  const hand = (angle, length, width, tail = 0) => html`<line x1="100" y1=${100 + tail} x2="100" y2=${100 - length} stroke-width=${width} transform=${`rotate(${angle} 100 100)`} />`;
  return html`<svg class="hands" viewBox="0 0 200 200" fill="none" stroke="currentColor" stroke-linecap="round" role="img" aria-label=${clock(now)}>
    ${Array.from({ length: 12 }, (_, i) => html`<line key=${i} x1="100" y1="6" x2="100" y2=${i % 3 ? 12 : 18} stroke-width=${i % 3 ? 1.6 : 3} opacity=${i % 3 ? 0.5 : 1} transform=${`rotate(${i * 30} 100 100)`} />`)}
    ${hand(h * 30, 50, 6)}${hand(m * 6, 76, 4)}${seconds && html`<g stroke="var(--ac)">${hand(s * 6, 82, 1.6, 14)}</g>`}<circle cx="100" cy="100" r="4" fill="currentColor" stroke="none" /></svg>`;
}

function Time({ now, lock }) {
  if (lock.clock === 'analog') return html`<${Hands} now=${now} seconds=${lock.seconds} />`;
  const seconds = lock.seconds ? `:${String(new Date(now).getSeconds()).padStart(2, '0')}` : '';
  if (lock.clock === 'stacked') {
    const [hour, minute] = clock(now).split(':');
    return html`<span class="time stacked" aria-label=${clock(now)}><${Cells} value=${hour} /><${Cells} value=${minute} />${seconds && html`<small><${Cells} value=${seconds.slice(1)} /></small>`}</span>`;
  }
  return html`<span class=${`time ${seconds ? 'long' : ''}`} aria-label=${clock(now)}><${Cells} value=${clock(now) + seconds} /></span>`;
}

// ---------- music ----------
// After a command the button reacts at once, before the new state arrives.
let guess = null;
export function toggleMusic() {
  const s = store.state.spotify;
  if (!s?.title) return;
  const playing = guess?.of === s ? guess.playing : s.playing;
  guess = { of: s, playing: !playing };
  set({ musicGuess: guess });
  call('spotify', playing ? 'pause' : 'play');
}

function Song({ now, lock }) {
  const { spotify: s, musicGuess, art } = useStore('spotify', 'musicGuess', 'art');
  if (!lock.song || !s?.title) return null;
  const playing = musicGuess?.of === s ? musicGuess.playing : s.playing;
  const position = Math.min(s.duration || 0, (s.position || 0) + (s.playing ? now - s.at : 0));
  // Clicking the song does not unlock the screen. It pauses or resumes playback.
  const press = action => event => { event.stopPropagation(); action(); };
  return html`<div class=${`playing ${playing ? '' : 'paused'}`}>
    <div class="line"><button tabindex="-1" class="track" aria-label=${playing ? t('Pause music') : t('Play music')} onClick=${press(toggleMusic)}>${lock.cover && s.cover && s.cover === art?.url && html`<img src=${art.image} alt="" />`}<span class="cut"><b>${s.title}</b> ${s.artist}</span></button>
      ${lock.controls && html`<span class="keys"><button tabindex="-1" aria-label=${t('Previous song')} onClick=${press(() => call('spotify', 'previous'))}><${Icon} name="previous" /></button><button tabindex="-1" aria-label=${playing ? t('Pause') : t('Play')} onClick=${press(toggleMusic)}><${Icon} name=${playing ? 'pause' : 'play'} size=${28} /></button><button tabindex="-1" aria-label=${t('Next song')} onClick=${press(() => call('spotify', 'next'))}><${Icon} name="next" /></button></span>`}</div>
    <span class="thread"><i style=${{ transform: `scaleX(${s.duration ? position / s.duration : 0})` }}></i></span></div>`;
}

// ---------- face ----------
function Back({ now, lock, paused }) {
  const { config, weather, spotify, art } = useStore('config', 'weather', 'spotify', 'art');
  const image = lock.back === 'cover' && spotify?.title && spotify.cover === art?.url && art?.image;
  return html`<div class="behind">${lock.back === 'scene' ? html`<div class="sky"><${Valley} now=${now} weather=${weather} accent=${config.accent} paused=${paused} /></div>`
    : lock.back === 'panel' ? html`<${Backdrop} kind=${config.background} accent=${config.accent} art=${spotify?.playing ? spotify.color : ''} strength=${config.backgroundStrength} paused=${paused} />`
      : lock.back === 'cover' && html`<div class="art" style=${{ backgroundColor: spotify?.title ? spotify.color : '#000' }}>${image && html`<${Haze} image=${image} />`}</div>`}${lock.back !== 'black' && html`<i style=${{ opacity: lock.dim / 100 }}></i>`}</div>`;
}

export function LockFace({ lock, paused = false }) {
  const { weather, calendar, config } = useStore('weather', 'calendar', 'config');
  const now = useNow(1000);
  // Optional: the content moves a little every minute, so the same pixels are not lit for hours.
  const minute = Math.floor(now / 60000);
  const shift = lock.drift ? { transform: `translate(${((minute * 37) % 120) - 60}px, ${((minute * 23) % 60) - 30}px)` } : undefined;
  const next = lock.event && calendar?.events?.find(e => e.at > now || e.allDay);
  return html`<div class=${`face at-${lock.place} tone-${lock.color} on-${lock.back}`} style=${{ '--size': lock.size / 100, '--weight': lock.weight }}>
    <${Back} now=${now} lock=${lock} paused=${paused} />
    <div class="middle" style=${shift}>
      <${Time} now=${now} lock=${lock} />
      ${lock.date && html`<span class="date">${longDate(now)}</span>`}
      ${lock.weather && weather?.hours && html`<span class="fact">${weather.temp}°, ${t(weather.sky)}, ${config.location.name}</span>`}
      ${next && html`<span class="fact cut">${next.allDay ? '' : `${clock(next.at)} `}${next.title}, ${dayLabel(next.at, now)}</span>`}
      ${lock.note && html`<span class="fact note">${lock.note}</span>`}
      ${lock.status && html`<${Status} size=${24} />`}
    </div>
    <${Song} now=${now} lock=${lock} />
  </div>`;
}

// ---------- PIN ----------
function Pad({ length, digits, wrong, wait, press, close }) {
  return html`<div class="pad" role="dialog" aria-label=${t('PIN')} onClick=${e => e.stopPropagation()}>
    <span class="hint">${wait ? `${wait} seconds to wait` : wrong ? t('Wrong PIN') : t('PIN')}</span>
    <div key=${wrong} class=${`marks ${wrong ? 'shake' : ''}`}>${Array.from({ length }, (_, i) => html`<i class=${i < digits.length ? 'full' : ''}></i>`)}</div>
    <div class="digits-pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => html`<button tabindex="-1" onClick=${() => press(String(n))}>${n}</button>`)}<button tabindex="-1" class="plain-key" onClick=${close}>${t('Cancel')}</button><button tabindex="-1" onClick=${() => press('0')}>0</button><button tabindex="-1" class="plain-key" aria-label=${t('Delete the last digit')} onClick=${() => press('')}><${Icon} name="back" /></button></div></div>`;
}

// Shows the lock screen. After unlocking it stays until the chosen animation ends, with the panel visible underneath.
export function LockLayer() {
  const { night, lockPreview, config, linked, remote } = useStore('night', 'lockPreview', 'config', 'linked');
  const { lock } = config;
  const active = Boolean((night && !remote) || lockPreview);
  const was = useRef(false);
  const until = useRef(0);
  const origin = useRef({ x: 960, y: 540 });
  const layer = useRef(null);
  const [, force] = useState(0);
  const [pad, setPad] = useState(null);
  const locked = !lockPreview && linked.lockPin;
  const length = lock.open === 'none' ? 0 : lock.pace * 100;

  if (active) { was.current = true; until.current = 0; } else if (was.current) { was.current = false; until.current = performance.now() + length; }
  const leaving = !active && performance.now() < until.current;
  useEffect(() => {
    if (active) { setPad(null); return undefined; }
    const timer = setTimeout(() => { setPad(null); force(n => n + 1); }, length + 30);
    return () => clearTimeout(timer);
  }, [active]);

  const open = () => {
    if (store.state.lockPreview) set({ lockPreview: false });
    else if (locked) setPad(old => old || { digits: '', wrong: 0, wait: 0 });
    else call('wake');
  };
  const press = async digit => {
    const now = pad || { digits: '', wrong: 0, wait: 0 };
    if (now.wait || now.busy) return;
    const digits = digit ? now.digits + digit : now.digits.slice(0, -1);
    if (digits.length < locked) { setPad({ ...now, digits, wrong: digits.length ? 0 : now.wrong }); return; }
    setPad({ ...now, digits, busy: true });
    const result = await call('unlock', digits);
    if (!result || result.open) return;
    setPad({ digits: '', wrong: now.wrong + 1, wait: result.wait || 0 });
  };
  useEffect(() => {
    if (!pad?.wait) return undefined;
    const timer = setTimeout(() => setPad(old => (old ? { ...old, wait: old.wait - 1 } : old)), 1000);
    return () => clearTimeout(timer);
  }, [pad?.wait]);

  const key = useRef(null);
  key.current = event => {
    if (event.ctrlKey || event.altKey || event.metaKey || /^(Shift|Control|Alt|Meta|AltGraph|CapsLock|Fn|Audio|Media|Brightness)/.test(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === ' ') { if (!event.repeat) toggleMusic(); return; }
    if (event.repeat) return;
    if (locked && /^\d$/.test(event.key)) { press(event.key); return; }
    if (pad) { if (event.key === 'Backspace') press(''); else if (event.key === 'Escape') setPad(null); return; }
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { if (store.state.spotify?.title) call('spotify', event.key === 'ArrowLeft' ? 'previous' : 'next'); return; }
    origin.current = { x: 960, y: 540 };
    open();
  };
  useEffect(() => {
    if (!active) return undefined;
    document.activeElement?.blur?.();
    const down = event => key.current(event);
    // Releasing the space key must not also press the focused button.
    const up = event => { if (event.key === ' ') event.preventDefault(); };
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    return () => { window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up, true); };
  }, [active]);

  if (!active && !leaving) return null;
  const click = event => {
    if (!active) return;
    const box = layer.current.getBoundingClientRect();
    origin.current = { x: ((event.clientX - box.left) / box.width) * 1920, y: ((event.clientY - box.top) / box.height) * 1080 };
    if (pad) setPad(null); else open();
  };
  return html`<div ref=${layer} class=${`night ${leaving ? `out out-${lock.open}` : ''}`} role="button" aria-label=${t('Open the panel')} onClick=${click}
    style=${{ '--x': `${origin.current.x}px`, '--y': `${origin.current.y}px`, '--pace': `${length}ms` }}>
    <${LockFace} lock=${lock} />
    ${pad && active && html`<${Pad} length=${locked} ...${pad} press=${press} close=${() => setPad(null)} />`}
  </div>`;
}
