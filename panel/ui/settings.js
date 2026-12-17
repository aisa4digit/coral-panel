import { html, useState, useEffect, useStore, store, call, save, set, toast, gb, Slider, count, t } from './lib.js';
import { Field, Pick } from './forms.js';
import { LockFace } from './lock.js';
import { LANGS } from './i18n.mjs';
import { LOCK_OPTIONS } from './options.mjs';
import { PROFILES, Wifi, Bluetooth, Power } from './menu.js';
import { Pages } from './studio.js';

const SWATCHES = ['#ec2913', '#ff7a1a', '#f5c518', '#1db954', '#1e90ff', '#8b5cf6', '#ff4f9a', '#f6f6f8'];
// Opens the built-in browser on the panel, or the computer's own browser on another computer.
function openLink(url) {
  if (store.state.remote) window.open(url, '_blank', 'noopener');
  else { set({ goto: 'browser' }); call('browse', url, true); }
}
const newId = prefix => `${prefix}-${Date.now().toString(36)}`;

// ---------- appearance and display ----------
function Range({ name, title, note, min, max, text }) {
  const { config } = useStore('config');
  return html`<div class="setting"><div><b>${title}</b><div class="mute">${note}</div></div><${Slider} label=${title} min=${min} max=${max} value=${config[name]} onInput=${v => save({ [name]: v })} /><span class="num" style="font-size:30px;text-align:right">${text(config[name])}</span></div>`;
}

function Switch({ name, title, note }) {
  const { config } = useStore('config');
  return html`<div class="setting" style="grid-template-columns:minmax(0,1fr) 170px"><div><b>${title}</b><div class="mute">${note}</div></div><button class=${config[name] ? 'on' : ''} aria-pressed=${config[name]} onClick=${() => save({ [name]: !config[name] })}>${config[name] ? t('On') : t('Off')}</button></div>`;
}

function Choice({ name, title, note, choices }) {
  const { config } = useStore('config');
  return html`<div class="setting" style="grid-template-columns:minmax(0,1fr) auto"><div><b>${title}</b><div class="mute">${note}</div></div><${Pick} name=${title} value=${config[name]} choices=${choices} set=${v => save({ [name]: v })} /></div>`;
}

function Motion() {
  return html`<div class="tile" style="padding:8px 44px"><div class="col grow scroll" style="padding-right:8px">
    <${Range} name="swipe" title=${t('Swipe sensitivity')} note=${t('Higher values change the page with a shorter movement')} min=${1} max=${10} text=${v => v} />
    <${Choice} name="pageMotion" title=${t('Page transition')} note=${t('When moving between pages')} choices=${{ depth: t('Depth'), slide: t('Plain slide'), fade: t('Fade') }} />
    <${Choice} name="stackScroll" title=${t('Moving through inner cards')} note=${t('Scroll direction over a card')} choices=${{ both: t('Any direction'), horizontal: t('Left and right'), vertical: t('Up and down') }} />
    <${Switch} name="saverCalm" title=${t('Calm screen in power saver')} note=${t('The background and decorative animations stop in power saver mode')} />
  </div></div>`;
}

// ---------- lock screen ----------
function LockPin() {
  const { linked } = useStore('linked');
  const [pin, setPin] = useState('');
  const apply = async () => { if (await call('lockPin', pin)) { setPin(''); toast(t('Lock PIN saved')); } };
  return html`<div class="col" style="gap:10px;flex:none"><h3 style="margin:0">${t('PIN')}</h3><p class="mute small">${linked.lockPin ? `${linked.lockPin}-digit PIN is on. If you forget it, you can remove it in the Coral Panel window on your computer.` : t('You can set a PIN of 4 to 6 digits. It is asked only when unlocking.')}</p>
    <div class="row" style="gap:8px"><input type="password" inputmode="numeric" autocomplete="off" maxlength="6" aria-label=${t('New PIN')} placeholder=${linked.lockPin ? t('New PIN') : t('PIN')} value=${pin} onInput=${e => setPin(e.target.value.replace(/[^0-9]/g, ''))} onKeyDown=${e => { if (e.key === 'Enter' && pin.length >= 4) apply(); }} /><button class="on" disabled=${pin.length < 4} onClick=${apply}>${t('Save')}</button>${linked.lockPin > 0 && html`<button onClick=${() => call('lockPin', '')}>${t('Remove')}</button>`}</div></div>`;
}

function Lock({ shown }) {
  const { config } = useStore('config');
  const { lock } = config;
  const write = (key, value) => save({ lock: { ...store.state.config.lock, [key]: value } });
  const groups = [...new Set(LOCK_OPTIONS.map(f => f.group))];
  return html`<div style="display:grid;grid-template-columns:minmax(0,1fr) 700px;gap:20px;min-height:0">
    <div class="tile"><div class="col grow scroll editor">${groups.map(g => html`<h3 key=${g}>${t(g)}</h3>${LOCK_OPTIONS.filter(f => f.group === g).map(f => html`<${Field} key=${f.key} field=${f} value=${lock[f.key]} set=${v => write(f.key, v)} />`)}`)}</div></div>
    <div class="tile" style="gap:18px;justify-content:space-between"><div class="mini" inert><div><${LockFace} lock=${lock} paused=${!shown} /></div></div>
      <div class="row" style="gap:10px;flex:none"><button class="on grow" onClick=${() => set({ lockPreview: true })}>${t('Try full screen')}</button><button onClick=${() => save({ lock: {} })}>${t('Reset to defaults')}</button></div>
      <p class="mute">${t('Clicking an empty area or pressing a key unlocks the screen. The space key or a click on the song pauses or resumes the music, and the left and right arrows change the song.')}</p><${LockPin} /></div></div>`;
}

const BACKGROUNDS = { aurora: [t('Light'), t('Slowly drifting mist and the accent color')], silk: [t('Silk'), t('Thin waving threads of light')], contour: [t('Map'), t('Moving contour lines')], stars: [t('Space'), t('Stars with depth')], music: [t('Music'), t('Takes the colors of the current album')], none: [t('Plain'), t('Still black')] };

function Look() {
  const { config: c } = useStore('config');
  return html`<div class="tile" style="padding:30px 44px"><div class="row" style="margin-bottom:20px"><h2 class="grow">${t('Background')}</h2><span class="mute">${t('Changes as soon as you choose')}</span></div>
    <div class="looks">${Object.entries(BACKGROUNDS).map(([key, [name, note]]) => html`<button class=${`look ${key} ${c.background === key ? 'white' : ''}`} aria-pressed=${c.background === key} onClick=${() => save({ background: key })}><b>${name}</b><span>${note}</span></button>`)}</div>
    <div class="col grow scroll" style="padding-right:8px;margin-top:8px">
      <${Range} name="backgroundStrength" title=${t('Background strength')} note=${t('Lower values look calmer')} min=${10} max=${100} text=${v => `${v}%`} />
      <div class="setting" style="grid-template-columns:minmax(0,1fr) auto"><div><b>${t('Accent color')}</b><div class="mute">${t('The sun, selected items, buttons and alerts')}</div></div><div class="row" style="gap:10px">${SWATCHES.map(s => html`<button class="swatch" aria-label=${`Accent color ${s}`} aria-pressed=${c.accent === s} style=${{ background: s }} onClick=${() => save({ accent: s })}></button>`)}<label for="accent" style="margin-left:14px">${t('Custom')}</label><input id="accent" type="color" value=${c.accent} onChange=${e => save({ accent: e.target.value })} /></div></div>
      <${Choice} name="language" title=${t('Interface language')} note=${t('Changes the language of the panel and its messages')} choices=${LANGS} />
    </div></div>`;
}

function Screen() {
  const hour = v => `${String(v).padStart(2, '0')}:00`;
  return html`<div class="tile" style="padding:8px 44px"><div class="col grow scroll" style="padding-right:8px">
    <${Range} name="homeMinutes" title=${t('Return to the home page')} note=${t('When not touched. Zero turns it off.')} min=${0} max=${60} text=${v => (v ? t('{n} min', { n: v }) : t('Off'))} />
    <${Range} name="brightness" title=${t('Daytime brightness')} note=${t('Screen backlight')} min=${5} max=${100} text=${v => `${v}%`} />
    <${Range} name="nightBrightness" title=${t('Night brightness')} note=${t('While the lock screen is on')} min=${1} max=${60} text=${v => `${v}%`} />
    <${Range} name="nightFrom" title=${t('Lock screen starts')} note=${t('The screen dims after this time when idle')} min=${0} max=${23} text=${hour} />
    <${Range} name="nightTo" title=${t('Lock screen ends')} note=${t('The screen turns on again at this time')} min=${0} max=${23} text=${hour} />
    <${Switch} name="nightEnabled" title=${t('Automatic lock screen')} note=${t('During the hours you set')} />
    <${Switch} name="nightSaver" title=${t('Power saving at night')} note=${t('Saves power at night and returns to your chosen power mode in the morning')} />
    <${Switch} name="chatOnLive" title=${t('Switch to chat when live')} note=${t('The home page card changes when the stream starts')} />
  </div></div>`;
}

// ---------- mouse ----------
const onOff = (key, name) => ({ key, name, type: 'bool' });
const POINTER = [
  { key: 'speed', name: t('Pointer speed'), type: 'int', min: -10, max: 10, unit: '' }, { key: 'scroll', name: t('Scroll speed'), type: 'int', min: 2, max: 30, unit: '', times: true },
  onOff('accel', t('Accelerate fast movements')), onOff('tap', t('Tap to click')), onOff('natural', t('Natural scrolling on the touchpad')), onOff('mouseNatural', t('Natural scrolling on the mouse')), onOff('left', t('Left-handed')),
];

function Mouse() {
  const { config: c } = useStore('config');
  const [ready, setReady] = useState(true);
  useEffect(() => { call('info').then(i => { if (i) setReady(i.pointer); }); }, []);
  const write = (key, value) => save({ pointer: { ...store.state.config.pointer, [key]: value } });
  return html`<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:20px;min-height:0">
    <div class="tile"><div class="col grow scroll editor"><h3>${t('Pointer')}</h3>
      <div class="opt tall"><span>${t('Appearance')}</span><${Pick} name=${t('Pointer style')} value=${c.pointerStyle} choices=${{ system: t('System'), light: t('White'), dark: t('Black'), accent: t('Accent color') }} set=${v => save({ pointerStyle: v })} /></div>
      ${c.pointerStyle !== 'system' && html`<${Field} field=${{ key: 'size', name: t('Size'), type: 'int', min: 20, max: 64, unit: ' px' }} value=${c.pointerSize} set=${v => save({ pointerSize: v })} />`}
      <${Field} field=${{ key: 'hide', name: t('Hide when still'), type: 'int', min: 1, max: 10, unit: ' s' }} value=${c.cursorSeconds} set=${v => save({ cursorSeconds: v })} />
      <${Field} field=${onOff('light', t('Light that follows the pointer'))} value=${c.pointerLight} set=${v => save({ pointerLight: v })} />
      <p class="mute small" style="margin:16px 0">${t('Style and size apply inside the panel. Websites keep the system pointer.')}</p></div>
      <div class="trypad">${t('Try the pointer here')}</div></div>
    <div class="tile"><div class="col grow scroll editor"><h3>${t('Mouse and touchpad')}</h3>${ready ? POINTER.map(f => html`<${Field} key=${f.key} field=${f} value=${c.pointer[f.key]} set=${v => write(f.key, v)} />`)
    : html`<p class="mute">${t('Speed and tap settings need a one-time setup on Coral. See “Enable pointer settings” in the README.')}</p>`}</div></div></div>`;
}

// ---------- network and sound ----------
function Network() {
  const { control: c } = useStore('control');
  const [info, setInfo] = useState(null);
  const load = () => call('info').then(i => { if (i) setInfo(i); });
  useEffect(() => { load(); call('refresh', 'control'); }, []);
  if (!c) return html`<div class="tile"><p class="mute">${t('Loading')}</p></div>`;
  return html`<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:auto minmax(0,1fr);gap:20px;min-height:0">
    <div class="tile" style="grid-column:1/-1;gap:6px"><h2>${t('Volume')}</h2>
      <div class="opt" style="border:0"><span class="grow">${t('Volume')}</span><${Slider} label=${t('Volume')} value=${c.volume} disabled=${c.volume === null} onInput=${v => call('volume', v)} /><span class="num amount">${c.muted ? t('Off') : `${c.volume ?? 0}%`}</span><button onClick=${() => call('mute', !c.muted)}>${c.muted ? t('Unmute') : t('Mute')}</button></div>
      <div class="opt"><span class="grow">${t('Sound output')}</span><div class="chips">${info?.sinks.map(s => html`<button key=${s.id} aria-pressed=${s.active} class=${s.active ? 'white' : ''} onClick=${async () => { await call('sink', s.id); load(); }}>${s.name}</button>`)}</div></div></div>
    <div class="tile" style="gap:16px"><${Wifi} /></div><div class="tile" style="gap:16px"><${Bluetooth} /></div></div>`;
}

// ---------- system ----------
function System() {
  const { control: c, system: s } = useStore('control', 'system');
  const [i, setInfo] = useState(null);
  useEffect(() => { call('info').then(v => { if (v) setInfo(v); }); }, []);
  const up = s?.uptime ? [[Math.floor(s.uptime / 86400), 'day'], [Math.floor((s.uptime % 86400) / 3600), 'hour'], [Math.floor((s.uptime % 3600) / 60), 'minute']].filter(([n], i) => n || i === 2).map(([n, unit]) => count(n, unit)).join(', ') : '';
  const facts = i && [[t('Computer'), [i.host, i.model].filter(Boolean).join(', ')], [t('Operating system'), i.os], [t('Kernel'), i.kernel], [t('CPU'), `${i.cpu}, ${t('{n} threads', { n: i.cores })}`], [t('Memory'), s?.memTotal ? `${gb(i.memory)}, ${t('{n} free', { n: gb(s.memTotal - s.memUsed) })}` : gb(i.memory)],
    [t('Disk'), s?.diskTotal && `${gb(s.diskTotal)}, ${t('{n} free', { n: gb(s.diskFree) })}`], [t('Temperature'), s?.temp && `${s.temp} °C`], [t('Battery'), c?.battery && `${c.battery.level}%${c.battery.plugged ? `, ${t('plugged in')}` : ''}`], [t('Local address'), i.address], [t('Uptime'), up], [t('Updates'), `${i.updates ? t('{n} packages waiting', { n: i.updates }) : t('Up to date')}${i.reboot ? t(', restart required') : ''}`], [t('Panel version'), i.panel]].filter(f => f[1]);
  return html`<div style="display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:20px;min-height:0">
    <div class="tile" style="padding:34px 38px;gap:26px"><h2>${t('This computer')}</h2>${facts ? html`<div class="facts num scroll">${facts.map(([name, value]) => html`<span>${name}</span><span>${value}</span>`)}</div>` : html`<p class="mute">${t('Reading')}</p>`}</div>
    <div class="col" style="gap:20px"><div class="tile" style="gap:16px"><h2>${t('Power mode')}</h2>${c?.profile ? html`<${Pick} name=${t('Power mode')} value=${c.profile} choices=${PROFILES} set=${v => call('profile', v)} />` : html`<p class="mute">${t('Not available on this computer.')}</p>`}<p class="mute small">${t('In power saver mode the background and decorative animations also stop.')}</p></div>
      <div class="tile" style="gap:12px"><${Power} /></div></div></div>`;
}

// ---------- connections ----------
function Spotify() {
  const { linked } = useStore('linked');
  const [id, setId] = useState('');
  return html`<div class="form"><h2>Spotify</h2>
    ${linked.spotify ? html`<p>${t('Spotify is connected. You can control your music from the home page.')}</p><button onClick=${() => call('unlink', 'spotify')}>${t('Disconnect account')}</button>` : html`
      <p class="mute">${t('Requires Spotify Premium. Create an app at developer.spotify.com, select the Web API and add this redirect URI:')}</p><p style="user-select:text;font-weight:600">${linked.redirect}</p>
      <label>Client ID<input value=${id} spellcheck="false" placeholder=${linked.spotifyClient ? t('Saved. Type to replace it.') : '32 characters'} onInput=${e => setId(e.target.value)} /></label>
      <button class="on" onClick=${() => call('spotifyLogin', id)}>${t('Log in to Spotify')}</button><button onClick=${() => openLink('https://developer.spotify.com/dashboard')}>${t('Open the Spotify developer page')}</button>`}</div>`;
}

const TOKEN_PAGE = 'https://github.com/settings/personal-access-tokens/new?name=Coral+Panel&description=Coral+Panel+read-only&expires_in=365&contents=read&issues=read&pull_requests=read&actions=read';

function Github() {
  const { linked, config } = useStore('linked', 'config');
  const [token, setToken] = useState('');
  const [repo, setRepo] = useState('');
  const add = () => {
    const name = repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$|\/$/g, '');
    if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(name)) { toast(t('Write the repository as owner/repo')); return; }
    save({ repos: [...config.repos, name] });
    setRepo('');
  };
  return html`<div class="form"><h2>GitHub</h2>
    ${linked.github ? html`<div class="row"><span class="grow">${t('A token is saved.')}</span><button onClick=${() => call('unlink', 'github')}>${t('Delete token')}</button></div>` : html`<p class="mute">${t('The button below opens the GitHub token page with the permissions selected. Choose your repositories there, press Generate token and paste the token here.')}</p><button onClick=${() => openLink(TOKEN_PAGE)}>${t('Create a token on GitHub')}</button>
      <label>${t('Access token')}<input type="password" autocomplete="off" value=${token} onInput=${e => setToken(e.target.value)} /></label><button class="on" disabled=${!token.trim()} onClick=${() => { call('link', 'github', [token]); setToken(''); }}>${t('Save token')}</button>`}
    <label style="margin-top:10px">${t('Add a repository')}<div class="row"><input placeholder="owner/repo" spellcheck="false" value=${repo} onInput=${e => setRepo(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter') add(); }} /><button onClick=${add}>${t('Add')}</button></div></label>
    ${config.repos.map(r => html`<div class="row"><span class="grow cut">${r}</span><button onClick=${() => save({ repos: config.repos.filter(x => x !== r) })}>${t('Remove')}</button></div>`)}</div>`;
}

function Stream() {
  const { linked, config } = useStore('linked', 'config');
  const kick = config.streamPlatform === 'kick';
  const saved = kick ? config.kickChannel : config.twitchChannel;
  const [channel, setChannel] = useState(saved);
  const [id, setId] = useState('');
  const [secret, setSecret] = useState('');
  useEffect(() => setChannel(saved), [config.streamPlatform]);
  const apply = () => {
    const name = channel.trim().replace(/^(https?:\/\/)?(www\.)?(kick\.com|twitch\.tv)\//i, '').replace(/\/.*$/, '');
    if (!/^[\w-]{0,30}$/.test(name)) { toast(t('Write only the channel name')); return; }
    setChannel(name);
    save(kick ? { kickChannel: name } : { twitchChannel: name });
  };
  return html`<div class="form"><h2>${t('Stream')}</h2>
    <div class="row" style="gap:10px">${[['twitch', 'Twitch'], ['kick', 'Kick']].map(([key, name]) => html`<button class=${config.streamPlatform === key ? 'white' : ''} aria-pressed=${config.streamPlatform === key} style="flex:1" onClick=${() => save({ streamPlatform: key })}>${name}</button>`)}</div>
    <label>${kick ? 'Kick' : 'Twitch'} channel name<div class="row"><input spellcheck="false" value=${channel} onInput=${e => setChannel(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter') apply(); }} /><button class="on" onClick=${apply}>${t('Save')}</button></div></label>
    ${kick ? html`<p class="mute">${t('The channel name is enough for chat and live status. No account is needed.')}</p>` : html`
      <p class="mute">${t('This is enough for chat. No account is needed. To detect automatically when the stream starts, create an app at dev.twitch.tv:')}</p>
      ${linked.twitch ? html`<div class="row"><span class="grow">${t('Live status is being watched.')}</span><button onClick=${() => call('unlink', 'twitch')}>${t('Delete details')}</button></div>` : html`
        <label>Client ID<input spellcheck="false" value=${id} onInput=${e => setId(e.target.value)} /></label><label>Client Secret<input type="password" autocomplete="off" value=${secret} onInput=${e => setSecret(e.target.value)} /></label>
        <button class="on" disabled=${!id.trim() || !secret.trim()} onClick=${() => { call('link', 'twitch', [id, secret]); setId(''); setSecret(''); }}>${t('Save')}</button>`}`}</div>`;
}

function ObsLink() {
  const { linked, config, obs } = useStore('linked', 'config', 'obs');
  const [host, setHost] = useState(config.obsHost);
  const [port, setPort] = useState(String(config.obsPort));
  const [password, setPassword] = useState('');
  const apply = async () => {
    const name = host.trim().replace(/^wss?:\/\//i, '').replace(/[:/].*$/, '');
    if (!/^[a-z0-9][a-z0-9.-]*$/i.test(name)) { toast(t('Write the name or address of the computer')); return; }
    setHost(name);
    if (password.trim()) { await call('link', 'obs', [password]); setPassword(''); }
    await save({ obsHost: name, obsPort: Number(port) || 4455 });
  };
  return html`<div class="form"><h2>OBS</h2><p>${obs?.on ? t('Connected. You can control it from the Stream page.') : obs?.setup ? t('Not connected yet.') : obs?.error || t('OBS is closed or cannot be reached. It connects by itself when OBS opens.')}</p>
    <p class="mute">${t('Open OBS on your main PC, go to WebSocket Server Settings in the Tools menu and enable the server. Press Show Connect Info and enter the password here.')}</p>
    <div class="row" style="align-items:flex-end"><label class="grow">${t('Computer name or address')}<input spellcheck="false" placeholder="computer.local" value=${host} onInput=${e => setHost(e.target.value)} /></label><label style="width:150px">${t('Port')}<input inputmode="numeric" value=${port} onInput=${e => setPort(e.target.value.replace(/\D/g, ''))} /></label></div>
    <label>${t('Password')}<input type="password" autocomplete="off" placeholder=${linked.obs ? t('Saved. Type to replace it.') : ''} value=${password} onInput=${e => setPassword(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter') apply(); }} /></label>
    <div class="row" style="gap:10px"><button class="on grow" onClick=${apply}>${t('Save and connect')}</button>${config.obsHost && html`<button onClick=${async () => { await call('unlink', 'obs'); save({ obsHost: '' }); setHost(''); }}>${t('Disconnect account')}</button>`}</div>
    <p class="mute small">${t('If it does not connect, the firewall on the main PC must allow this port on the local network.')}</p></div>`;
}

function Place() {
  const { config } = useStore('config');
  const [name, setName] = useState('');
  const [found, setFound] = useState(null);
  const search = async () => { const list = name.trim() && await call('findPlace', name); if (list) setFound(list); };
  return html`<div class="form"><h2>${t('Weather location')}</h2><p>${t('Currently')} ${config.location.name}</p>
    <label>${t('City or district')}<div class="row"><input value=${name} onInput=${e => setName(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter') search(); }} /><button onClick=${search}>${t('Search')}</button></div></label>
    ${found && !found.length && html`<p class="mute">${t('No results found.')}</p>`}
    ${found?.map(p => html`<button style="text-align:left" onClick=${() => { save({ location: { name: p.name, lat: p.lat, lon: p.lon } }); setFound(null); setName(''); }}>${p.name}<span class="mute" style="font-weight:500"> ${p.detail}</span></button>`)}
    <p class="mute small">${t('Weather data comes from Open-Meteo.com (CC BY 4.0).')}</p></div>`;
}

function Calendar() {
  const { config } = useStore('config');
  const [url, setUrl] = useState('');
  return html`<div class="form"><h2>${t('Calendar')}</h2><p class="mute">${t('Add the ICS link of a calendar from Nextcloud, Google or elsewhere. Anyone with this link can see the calendar, so do not share it.')}</p>
    <label>${t('ICS link')}<div class="row"><input spellcheck="false" value=${url} onInput=${e => setUrl(e.target.value)} /><button onClick=${() => { if (url.trim()) save({ calendars: [...config.calendars, url] }); setUrl(''); }}>${t('Add')}</button></div></label>
    ${config.calendars.map(c => html`<div class="row"><span class="grow cut">${new URL(c).hostname}</span><button onClick=${() => save({ calendars: config.calendars.filter(x => x !== c) })}>${t('Remove')}</button></div>`)}</div>`;
}

function Services() {
  const { config } = useStore('config');
  const [site, setSite] = useState(config.site);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const add = () => {
    const value = target.trim();
    if (!name.trim() || !value) { toast(t('Enter a name and an address')); return; }
    const kind = /\.service$/.test(value) ? 'unit' : 'http';
    save({ services: [...config.services, { id: newId('srv'), name, note: kind === 'unit' ? t('Background service') : t('Web service'), kind, target: value }] });
    setName('');
    setTarget('');
  };
  return html`<div class="form"><h2>${t('Site and services')}</h2>
    <label>${t('Site name')}<input value=${site.name} onInput=${e => setSite({ ...site, name: e.target.value })} /></label><label>${t('Site address')}<input spellcheck="false" value=${site.url} onInput=${e => setSite({ ...site, url: e.target.value })} /></label><button onClick=${() => save({ site })}>${t('Save site')}</button>
    <div class="row" style="margin-top:14px;align-items:flex-end"><label class="grow">${t('Service name')}<input value=${name} onInput=${e => setName(e.target.value)} /></label><label class="grow">${t('Address or unit')}<input spellcheck="false" placeholder="example-bot.service" value=${target} onInput=${e => setTarget(e.target.value)} /></label><button onClick=${add}>${t('Add')}</button></div>
    ${config.services.map(s => html`<div class="row"><span class="grow cut">${s.name} <span class="mute">${s.target}</span></span><button onClick=${() => save({ services: config.services.filter(x => x.id !== s.id) })}>${t('Remove')}</button></div>`)}</div>`;
}

function Web() {
  const { config } = useStore('config');
  const [text, setText] = useState(config.favorites.join('\n'));
  const [asking, setAsking] = useState(false);
  return html`<div class="form"><h2>${t('Browser')}</h2><label>${t('Favorites, one address per line')}<textarea style="height:300px" spellcheck="false" value=${text} onInput=${e => setText(e.target.value)}></textarea></label><button onClick=${() => save({ favorites: text.split('\n').filter(l => l.trim()) })}>${t('Save')}</button>
    <p class="mute" style="margin-top:14px">${t('Deleting cookies and sessions logs you out of all sites.')}</p><button class=${asking ? 'on' : ''} onClick=${() => { if (asking) call('browserClear'); setAsking(!asking); }}>${asking ? t('Yes, delete everything') : t('Delete browser data')}</button></div>`;
}

const LINKS = { spotify: ['Spotify', Spotify], github: ['GitHub', Github], stream: [t('Stream'), Stream], obs: ['OBS', ObsLink], place: [t('Weather'), Place], calendar: [t('Calendar'), Calendar], services: [t('Site and services'), Services], web: [t('Browser'), Web] };

function Links() {
  const { linked, config, obs, settingsLink } = useStore('linked', 'config', 'obs', 'settingsLink');
  const channel = config.streamPlatform === 'kick' ? config.kickChannel : config.twitchChannel;
  const open = LINKS[settingsLink] ? settingsLink : 'spotify';
  const setOpen = key => set({ settingsLink: key });
  const status = { spotify: linked.spotify ? t('Connected') : t('Not connected'), github: linked.github ? t(config.repos.length === 1 ? '{n} repository' : '{n} repositories', { n: config.repos.length }) : t('Not connected'), stream: channel ? `${config.streamPlatform === 'kick' ? 'Kick' : 'Twitch'}, ${channel}` : t('No channel'), obs: obs?.on ? t('Connected') : config.obsHost ? t('Waiting') : t('Not connected'), place: config.location.name, calendar: config.calendars.length ? `${config.calendars.length} ${config.calendars.length === 1 ? 'calendar' : 'calendars'}` : t('Not added'), services: config.site.name, web: t('{n} shortcuts', { n: config.favorites.length }) };
  return html`<div style="display:grid;grid-template-columns:480px minmax(0,1fr);gap:20px;min-height:0"><div class="tile" style="gap:10px;padding:20px">${Object.entries(LINKS).map(([key, [name]]) => html`<button class=${open === key ? 'white' : ''} aria-pressed=${open === key} style="min-height:80px;text-align:left;font-size:24px" onClick=${() => setOpen(key)}>${name}<div class="cut" style="font-size:18px;font-weight:500;margin-top:4px">${status[key]}</div></button>`)}</div>
    <div class="tile"><div class="grow scroll" style="padding:6px">${html`<${LINKS[open][1]} key=${open} />`}</div></div></div>`;
}

const TABS = { pages: [t('Pages'), Pages], look: [t('Appearance'), Look], lock: [t('Lock screen'), Lock], motion: [t('Motion'), Motion], screen: [t('Display'), Screen], mouse: [t('Mouse'), Mouse], network: [t('Network and sound'), Network], system: [t('System'), System], links: [t('Connections'), Links] };

export function SettingsPage({ shown }) {
  const { settingsTab } = useStore('settingsTab');
  const tab = TABS[settingsTab] ? settingsTab : 'pages';
  return html`<div style="display:grid;grid-template-columns:300px minmax(0,1fr);grid-template-rows:minmax(0,1fr);gap:20px;height:100%">
    <div class="col" style="gap:10px"><h1 style="margin:6px 0 20px">${t('Settings')}</h1>${Object.entries(TABS).map(([key, [name]]) => html`<button class=${tab === key ? 'on' : ''} aria-pressed=${tab === key} style="min-height:68px;text-align:left;font-size:24px" onClick=${() => set({ settingsTab: key })}>${name}</button>`)}<button style="min-height:68px;margin-top:auto;text-align:left" onClick=${() => call('sleep')}>${t('Lock the screen')}</button></div>
    <${TABS[tab][1]} shown=${shown} /></div>`;
}
