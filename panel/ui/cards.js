import { html, useState, useEffect, useRef, useStore, useNow, useThrottled, call, save, set, store, gb, clock, longDate, length, ago, dayLabel, Slider, Icon, t } from './lib.js';
import { Pager, motion } from './motion.js';
import { CARD_OPTIONS, readOptions } from './options.mjs';
import { Valley, skyState } from './scenes.js';
import { Haze } from './haze.js';

export const CARD_NAMES = { clock: t('Clock and weather'), spotify: 'Spotify', github: 'GitHub', system: t('Server'), site: t('Site and services'), chat: t('Stream chat'), calendar: t('Calendar'), notes: t('Notes') };

const openSettings = () => set({ settingsTab: 'links', goto: 'settings' });

const Empty = ({ title, text, action }) => html`<div class="empty"><b>${title}</b><span class="mute">${text}</span>${action && html`<button style="margin-top:10px" onClick=${openSettings}>${action}</button>`}</div>`;

// Shows a suitable message when data has not arrived yet or could not be read.
function Pending({ data }) {
  return data?.error ? html`<${Empty} title=${t('Could not load the data')} text=${data.error} />` : html`<div class="empty"><span class="mute">${t('Loading')}</span></div>`;
}

// ---------- clock and weather ----------
// A changed digit slides up and the others stay in place.
const Digits = ({ value }) => html`<span class="digits num" aria-label=${value}>${[...value].map((c, i) => html`<span key=${i} class=${c === ':' ? 'colon' : ''} aria-hidden="true"><i key=${c}>${c}</i></span>`)}</span>`;

function ClockCard({ shown, o }) {
  const { weather, config, night, remote } = useStore('weather', 'config', 'night');
  const now = useNow(1000);
  const bright = o.scene && skyState(now, weather).day > 0.55;
  const seconds = o.seconds ? `:${String(new Date(now).getSeconds()).padStart(2, '0')}` : '';
  return html`<div class="sky">
    ${o.scene && html`<${Valley} now=${now} weather=${weather} accent=${config.accent} paused=${!shown || (night && !remote)} />`}
    <div class="top" style=${{ color: bright ? '#0b0b0c' : '#f6f6f8' }}><div class=${`time ${seconds ? 'long' : ''}`}><${Digits} value=${clock(now) + seconds} /></div>${o.date && html`<div class="date">${longDate(now)}</div>`}</div>
    ${(o.now || o.hours) && html`<div class="weather">
      ${weather?.hours ? html`
        ${o.now && html`<div class="row" style="align-items:baseline;gap:20px"><span class="now num">${weather.temp}°</span><span class="cut" style="font-size:22px">${config.location.name}, ${t(weather.sky)}. ${t('Feels like')} ${weather.feels}°</span></div>`}
        ${o.hours && html`<div class="hours">${weather.hours.map(h => html`<div><span class="num">${clock(h.at).slice(0, 2)}</span><b class="num">${h.temp}°</b><div class="cut">${t(h.sky)}</div></div>`)}</div>`}`
    : html`<span>${weather?.error ? t('Could not load the weather') : t('Loading the weather')}</span>`}
    </div>`}
  </div>`;
}

// ---------- Spotify ----------
function Devices({ devices, close }) {
  const [busy, setBusy] = useState('');
  useEffect(() => { call('refresh', 'spotify'); }, []);
  const pick = async d => {
    if (!d.active) { setBusy(d.id); await call('spotify', 'device', d.id); }
    close();
  };
  return html`<div class="devices" role="menu" aria-label=${t('Spotify devices')}><div class="row"><b class="grow" style="font-size:24px">${t('Where should it play?')}</b><button class="icon" aria-label=${t('Close')} onClick=${close}><${Icon} name="close" size=${22} /></button></div>
    <div class="col scroll" style="gap:8px">${devices.length ? devices.map(d => html`<button role="menuitemradio" aria-checked=${d.active} class=${`device ${d.active ? 'now' : ''}`} onClick=${() => pick(d)}><${Icon} name=${d.active ? 'sound' : 'speaker'} /><span class="grow cut">${d.name}</span>${busy === d.id ? html`<span class="small">${t('Switching')}</span>` : d.active && html`<${Icon} name="check" />`}</button>`)
    : html`<span class="dim">${t('No active device. Open Spotify on your phone or computer.')}</span>`}</div></div>`;
}

function SpotifyCard({ o, shown }) {
  const { spotify: s, linked, art, night } = useStore('spotify', 'linked', 'art', 'night');
  const now = useNow(1000);
  const [menu, setMenu] = useState(false);
  // After a command the button reacts at once, before the new state arrives.
  const [guess, setGuess] = useState(null);
  useEffect(() => setGuess(null), [s]);
  if (!s || s.setup || (!s.devices && s.error)) {
    return html`<div class="spotify setup" style="--art:#1f3d2a">${s?.error ? html`<${Empty} title=${t('Could not reach Spotify')} text=${s.error} />`
      : s?.setup ? html`<${Empty} title=${t('Spotify is not connected')} text=${t('Control music playing on another device from here.')} />` : html`<${Pending} data=${s} />`}
      ${s?.setup && !linked.spotify && html`<button class="pill" style="align-self:flex-start" onClick=${openSettings}>${t('Connect Spotify')}</button>`}</div>`;
  }
  const act = (name, value) => call('spotify', name, value);
  const playing = guess ?? s.playing;
  const position = Math.min(s.duration || 0, (s.position || 0) + (s.playing ? now - s.at : 0));
  const current = s.devices.find(d => d.active)?.name || s.device;
  const sheet = menu && html`<${Devices} devices=${s.devices} close=${() => setMenu(false)} />`;
  const opener = html`<button class="pill" aria-haspopup="menu" aria-expanded=${menu} onClick=${() => setMenu(true)}><${Icon} name="speaker" size=${22} /><span class="cut">${current || t('Choose a device')}</span></button>`;
  if (!s.title) {
    return html`<div class="spotify setup" style="--art:#3a3a40"><div class="empty"><b>${t('Nothing is playing')}</b><span class="dim">${s.devices.length ? t('Choose a device to continue.') : t('Open Spotify on your phone or computer.')}</span></div><div class="row">${opener}</div>${sheet}</div>`;
  }
  const seek = e => { const r = e.currentTarget.getBoundingClientRect(); act('seek', ((e.clientX - r.left) / r.width) * s.duration); };
  const volume = o.volume && s.volume !== null;
  const image = s.cover && s.cover === art?.url ? art.image : '';
  const ambient = o.theme === 'ambient';
  return html`<div class=${`spotify ${o.cover ? '' : 'bare'} ${ambient ? 'ambient' : ''}`} style=${{ '--art': s.color }}>
    ${ambient && html`<div class="air" aria-hidden="true">${image && html`<${Haze} image=${image} moving=${o.drift && shown && playing && !night} />`}${o.cover && image && html`<img key=${image} src=${image} alt="" decoding="async" />`}</div>`}
    ${o.cover && !ambient && html`<div class="cover">${image ? html`<img key=${image} src=${image} alt=${t('Album cover')} decoding="async" />` : html`<${Icon} name="sound" size=${72} />`}</div>`}
    <div class="col">
      <span class="song cut" key=${s.title}>${s.title}</span>
      <span class="dim cut artist">${s.artist}</span>
      <div class=${`row ${o.buttons ? 'keys' : ''}`} style="margin-top:auto;gap:8px">
        ${o.buttons && html`<button aria-label=${t('Previous song')} onClick=${() => act('previous')}><${Icon} name="previous" size=${30} /></button>`}
        <button class="play" aria-label=${playing ? t('Pause') : t('Play')} onClick=${() => { setGuess(!playing); act(playing ? 'pause' : 'play'); }}><${Icon} name=${playing ? 'pause' : 'play'} size=${32} /></button>
        ${o.buttons && html`<button aria-label=${t('Next song')} onClick=${() => act('next')}><${Icon} name="next" size=${30} /></button>`}
      </div>
    </div>
    ${o.seek && html`<div class="row wide"><span class="num">${length(position)}</span>
      <button class="seek" aria-label=${t('Seek in the song')} onClick=${seek}><span class="bar"><i style=${{ transform: `scaleX(${s.duration ? position / s.duration : 0})` }}></i></span></button>
      <span class="num">${length(s.duration)}</span></div>`}
    ${(o.devices || volume) && html`<div class="row wide" style="gap:22px">${o.devices && opener}${volume && html`<div class="row grow" style="gap:12px"><${Icon} name="sound" /><${Slider} label=${t('Spotify volume')} value=${s.volume} onInput=${v => act('volume', v)} /></div>`}</div>`}
    ${sheet}
  </div>`;
}

// ---------- GitHub ----------
const KIND = { failed: t('Failed'), pr: t('Open PR'), issue: 'Issue', commit: 'Commit' };

export function GithubSetup({ data }) {
  if (!data?.setup) return html`<${Pending} data=${data} />`;
  return html`<${Empty} title=${t('GitHub is not connected')} text=${data.setup === 'token' ? t('Add a read-only token.') : t('Add the repositories to watch.')} action=${t('Set up GitHub')} />`;
}

function GithubCard({ o }) {
  const { github } = useStore('github');
  const now = useNow(60000);
  const feed = github?.feed?.filter(f => o[f.kind] && !o.repos.includes(f.repo));
  return html`<div class="body" style="gap:6px"><h2 class="cut" style="margin-bottom:8px">${o.title || 'GitHub'}</h2>
    ${!feed ? html`<${GithubSetup} data=${github} />` : !feed.length ? html`<${Empty} title=${t('All quiet')} text=${t('No activity in the last seven days.')} />`
    : html`<div class="fit">${feed.map(f => html`<div class="feed"><span class="cut">${f.title}</span><span class=${f.kind === 'failed' || f.kind === 'issue' ? 'soft' : f.kind === 'commit' ? 'mute' : ''}>${KIND[f.kind]}</span><span class="mute small cut">${f.repo}</span><span class="mute small">${ago(f.at, now)}</span></div>`)}</div>`}
  </div>`;
}

// ---------- server ----------
const Meter = ({ name, value, text, hot }) => html`<div class="meter"><span class="mute">${name}</span><div class="bar"><i style=${{ transform: `scaleX(${Math.max(0, Math.min(100, value || 0)) / 100})`, background: hot ? 'var(--ac)' : undefined }}></i></div><span class="num">${text}</span></div>`;

// The last few minutes of CPU use appear as a faint line behind the card.
// One history for every Server card: a sample is added once, however many cards show it.
const history = [];
let lastSample = null;
function Pulse({ system }) {
  if (system.cpu !== null && lastSample !== system) { lastSample = system; history.push(system.cpu); if (history.length > 48) history.shift(); }
  if (history.length < 3) return null;
  const points = history.map((v, i) => `${((i / (history.length - 1)) * 600).toFixed(1)},${(116 - v * 1.1).toFixed(1)}`).join(' ');
  return html`<svg class="pulse" viewBox="0 0 600 120" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="pulse" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--ac)" stop-opacity=".3" /><stop offset="1" stop-color="var(--ac)" stop-opacity="0" /></linearGradient></defs><polygon points=${`0,120 ${points} 600,120`} fill="url(#pulse)" /><polyline points=${points} fill="none" stroke="var(--ac)" stroke-opacity=".6" stroke-width="2" vector-effect="non-scaling-stroke" /></svg>`;
}

function SystemCard({ o }) {
  const { system: s } = useStore('system');
  const name = html`<h2 class="cut">${o.title || t('Server')}</h2>`;
  if (!s?.memTotal) return html`<div class="body">${name}<${Pending} data=${s} /></div>`;
  const memory = (s.memUsed / s.memTotal) * 100;
  const disk = (1 - s.diskFree / s.diskTotal) * 100;
  return html`<div class="body">${o.graph && html`<${Pulse} system=${s} />`}${name}<div class="lines">
    ${o.cpu && html`<${Meter} name=${t('CPU')} value=${s.cpu} text=${s.cpu === null ? '…' : `${s.cpu}%`} hot=${s.cpu > 90} />`}
    ${o.memory && html`<${Meter} name=${t('Memory')} value=${memory} text=${gb(s.memUsed)} hot=${memory > 90} />`}
    ${o.temp && html`<${Meter} name=${t('Temp')} value=${s.temp} text=${s.temp === null ? t('none') : `${s.temp} °C`} hot=${s.temp > 85} />`}
    ${o.disk && html`<${Meter} name=${t('Disk')} value=${disk} text=${t('{n} free', { n: gb(s.diskFree) })} hot=${disk > 90} />`}
  </div></div>`;
}

// ---------- site and services ----------
export const SERVICE = { running: t('Running'), failed: t('No reply'), stopped: t('Stopped'), missing: t('Not installed') };

function SiteCard({ o }) {
  const { services: s, config } = useStore('services', 'config');
  if (!s?.site) return html`<div class="body"><h2>${o.title || config.site.name}</h2><${Pending} data=${s} /></div>`;
  return html`<div class="body"><h2 class="cut" style="padding-right:80px">${o.title || s.site.name}</h2><div class="lines" style="justify-content:flex-start;gap:15px;padding-top:8px">
    ${o.site && html`<div class="row"><span class="grow">${t('Site')}</span><span class=${s.site.up ? 'num' : 'soft'}>${s.site.up ? `${s.site.ms} ms` : s.site.status ? t('Error {status}', { status: s.site.status }) : t('No reply')}</span></div>`}
    ${s.list.filter(v => !o.services.includes(v.id)).map(v => html`<div class="row"><span class="grow cut">${v.name}</span><span class=${v.state === 'running' ? '' : v.state === 'failed' ? 'soft' : 'mute'}>${SERVICE[v.state]}</span></div>`)}
  </div></div>`;
}

// ---------- sohbet ----------
export function Chat({ big, count = 24 }) {
  const { chat, config, live } = useStore('chat', 'config', 'live');
  const kick = config.streamPlatform === 'kick';
  if (!(kick ? config.kickChannel : config.twitchChannel)) return html`<${Empty} title=${t('No channel added')} text=${t('Add a {platform} channel to see its chat here.', { platform: kick ? 'Kick' : 'Twitch' })} action=${t('Add the channel')} />`;
  if (live.error && !chat.length) return html`<${Empty} title=${t('Could not reach the stream')} text=${live.error} action=${t('Check the channel')} />`;
  if (!chat.length) return html`<${Empty} title=${live.known && !live.live ? t('Stream is offline') : t('No messages yet')} text=${t('New messages appear here.')} />`;
  return html`<div class=${`talk ${big ? 'big' : ''}`}>${chat.slice(-count).map(m => html`<p key=${m.id}><strong>${m.user}</strong> ${m.text}</p>`)}</div>`;
}

function ChatCard({ o }) {
  const { live } = useStore('live');
  const now = useNow(1000);
  return html`<div class="body"><div class="row"><h2 class="cut">${o.title || t('Stream chat')}</h2>${o.time && live.live && html`<span class="num mute">${length(now - live.since)}</span>`}</div><${Chat} big=${o.big} count=${o.count} /></div>`;
}

// ---------- calendar and notes ----------
function CalendarCard({ o }) {
  const { calendar: c } = useStore('calendar');
  const now = useNow(60000);
  return html`<div class="body"><h2 class="cut">${o.title || t('Calendar')}</h2>${c?.empty ? html`<${Empty} title=${t('No calendar added')} text=${t('Add the link of a calendar.')} action=${t('Add a calendar')} />`
    : !c?.events ? html`<${Pending} data=${c} />` : !c.events.length ? html`<${Empty} title=${t('Nothing ahead')} text=${t('No events in the next two weeks.')} />`
      : html`<div class="lines" style="justify-content:flex-start;gap:18px;padding-top:10px">${c.events.slice(0, o.count).map(e => html`<div class="row">${o.hour && html`<span class="num soft" style="width:92px;flex:none;font-weight:600">${e.allDay ? t('All day') : clock(e.at)}</span>`}<span class="grow cut">${e.title}</span>${o.day && html`<span class="mute">${dayLabel(e.at, now)}</span>`}</div>`)}</div>`}</div>`;
}

// Saves an option of one content without overwriting a change made elsewhere at the same time.
function saveOption(cardId, type, patch) {
  const pages = store.state.config.pages.map(p => ({ ...p, cards: p.cards.map(c => (c.id === cardId ? { ...c, options: { ...c.options, [type]: { ...c.options?.[type], ...patch } } } : c)) }));
  return save({ pages });
}

function NotesCard({ o, id }) {
  const { config } = useStore('config');
  const saved = o.own ? o.text : config.notes;
  const [text, setText] = useState(saved);
  const field = useRef(null);
  // A note written on the other computer also appears here, without touching text being typed here.
  useEffect(() => { if (document.activeElement !== field.current) setText(saved); }, [saved]);
  const send = useThrottled(notes => (o.own ? saveOption(id, 'notes', { text: notes }) : save({ notes })));
  const wheel = e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.stopPropagation(); };
  return html`<div class="body"><h2 class="cut">${o.title || t('Notes')}</h2><textarea ref=${field} aria-label=${o.title || t('Notes')} maxlength="4000" placeholder=${t('Write what is on your mind')} value=${text} onWheel=${wheel} onInput=${e => { setText(e.target.value); send(e.target.value); }}></textarea></div>`;
}

const CARDS = { clock: ClockCard, spotify: SpotifyCard, github: GithubCard, system: SystemCard, site: SiteCard, chat: ChatCard, calendar: CalendarCard, notes: NotesCard };

const STACK_FEEL = { gain: 1.15, threshold: 0.3, flick: 2.4, least: 0.12 };

// Scrolling over a card moves through its inner cards and follows the finger exactly. Right click opens editing.
export function Card({ card, shown }) {
  const { stack } = useStore('stack');
  const element = useRef(null);
  const last = card.types.length - 1;
  const index = Math.min(stack[card.id] || 0, last);
  useEffect(() => {
    const node = element.current;
    // When only one content is left, the old scroll position and hidden state are cleared. Otherwise the card looks empty.
    if (!last) { node.querySelectorAll('.slide').forEach(slide => { slide.style.visibility = slide.style.transform = slide.style.opacity = ''; }); return undefined; }
    const pager = new Pager({
      size: 420, slack: 8, tune: () => STACK_FEEL, index, count: () => last + 1,
      apply: position => {
        node.querySelectorAll('.slide').forEach((slide, i) => {
          const d = i - position;
          slide.style.visibility = Math.abs(d) >= 1 ? 'hidden' : 'inherit';
          slide.style.transform = Math.abs(d) < 0.001 ? '' : `translate3d(${d * 100}%,0,0)`;
          slide.style.opacity = 1 - Math.min(1, Math.abs(d)) * 0.6;
        });
        node.querySelectorAll('.dots i').forEach((dot, i) => dot.style.setProperty('--near', Math.max(0, 1 - Math.abs(i - position))));
      },
      onTarget: next => set({ stack: { ...store.state.stack, [card.id]: next } }),
    });
    node.pager = pager;
    pager.jump(index);
    return () => { pager.stop(); node.pager = null; };
  }, [card.id, card.types.join()]);
  useEffect(() => { const pager = element.current.pager; if (pager && pager.target !== index) pager.go(index); }, [index]);
  // Contents rotate by themselves if wanted. This pauses on touch and in power saver.
  useEffect(() => {
    if (!last || !card.rotate || !shown) return undefined;
    const timer = setInterval(() => {
      const pager = element.current?.pager;
      if (!pager || pager.mode !== 'idle' || motion.saving || performance.now() < motion.touchedUntil || store.state.night || element.current.contains(document.activeElement)) return;
      pager.go(pager.target >= last ? 0 : pager.target + 1);
    }, card.rotate * 1000);
    return () => clearInterval(timer);
  }, [card.rotate, last, shown]);
  const edit = event => {
    if (/^(INPUT|TEXTAREA)$/.test(event.target.tagName)) return;
    event.preventDefault();
    set({ settingsTab: 'pages', selectedPage: store.state.page, selectedCard: card.id, selectedType: card.types[index], goto: 'settings' });
  };
  return html`<article ref=${element} class=${`card look-${card.look || 'glass'}`} onContextMenu=${edit} style=${{ gridColumn: `${card.x + 1} / span ${card.w}`, gridRow: `${card.y + 1} / span ${card.h}` }}>
    ${card.types.map((type, i) => html`<div key=${type} class=${`slide ${i === index ? 'now' : ''}`} inert=${i !== index}><div class="fill" style=${card.scale ? { zoom: card.scale / 100 } : undefined}><${CARDS[type]} id=${card.id} o=${readOptions(CARD_OPTIONS[type], card.options?.[type])} shown=${shown && i === index} /></div></div>`)}
    ${last > 0 && html`<div class="dots" aria-hidden="true">${card.types.map(() => html`<i></i>`)}</div>`}
  </article>`;
}
