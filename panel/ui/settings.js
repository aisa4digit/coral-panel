import { html, useState, useEffect, useStore, store, call, save, set, toast, gb, Slider, count } from './lib.js';
import { Field, Pick } from './forms.js';
import { LockFace } from './lock.js';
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
  return html`<div class="setting" style="grid-template-columns:minmax(0,1fr) 170px"><div><b>${title}</b><div class="mute">${note}</div></div><button class=${config[name] ? 'on' : ''} aria-pressed=${config[name]} onClick=${() => save({ [name]: !config[name] })}>${config[name] ? 'On' : 'Off'}</button></div>`;
}

function Choice({ name, title, note, choices }) {
  const { config } = useStore('config');
  return html`<div class="setting" style="grid-template-columns:minmax(0,1fr) auto"><div><b>${title}</b><div class="mute">${note}</div></div><${Pick} name=${title} value=${config[name]} choices=${choices} set=${v => save({ [name]: v })} /></div>`;
}

function Motion() {
  return html`<div class="tile" style="padding:8px 44px"><div class="col grow scroll" style="padding-right:8px">
    <${Range} name="swipe" title="Swipe sensitivity" note="Higher values change the page with a shorter movement" min=${1} max=${10} text=${v => v} />
    <${Choice} name="pageMotion" title="Page transition" note="When moving between pages" choices=${{ depth: 'Depth', slide: 'Plain slide', fade: 'Fade' }} />
    <${Choice} name="stackScroll" title="Moving through inner cards" note="Scroll direction over a card" choices=${{ both: 'Any direction', horizontal: 'Left and right', vertical: 'Up and down' }} />
    <${Switch} name="saverCalm" title="Calm screen in power saver" note="The background and decorative animations stop in power saver mode" />
  </div></div>`;
}

// ---------- lock screen ----------
function LockPin() {
  const { linked } = useStore('linked');
  const [pin, setPin] = useState('');
  const apply = async () => { if (await call('lockPin', pin)) { setPin(''); toast('Lock PIN saved'); } };
  return html`<div class="col" style="gap:10px;flex:none"><h3 style="margin:0">PIN</h3><p class="mute small">${linked.lockPin ? `${linked.lockPin}-digit PIN is on. If you forget it, you can remove it in the Coral Panel window on your computer.` : 'You can set a PIN of 4 to 6 digits. It is asked only when unlocking.'}</p>
    <div class="row" style="gap:8px"><input type="password" inputmode="numeric" autocomplete="off" maxlength="6" aria-label="New PIN" placeholder=${linked.lockPin ? 'New PIN' : 'PIN'} value=${pin} onInput=${e => setPin(e.target.value.replace(/[^0-9]/g, ''))} onKeyDown=${e => { if (e.key === 'Enter' && pin.length >= 4) apply(); }} /><button class="on" disabled=${pin.length < 4} onClick=${apply}>Save</button>${linked.lockPin > 0 && html`<button onClick=${() => call('lockPin', '')}>Remove</button>`}</div></div>`;
}

function Lock() {
  const { config } = useStore('config');
  const { lock } = config;
  const write = (key, value) => save({ lock: { ...store.state.config.lock, [key]: value } });
  const groups = [...new Set(LOCK_OPTIONS.map(f => f.group))];
  return html`<div style="display:grid;grid-template-columns:minmax(0,1fr) 700px;gap:20px;min-height:0">
    <div class="tile"><div class="col grow scroll editor">${groups.map(g => html`<h3 key=${g}>${g}</h3>${LOCK_OPTIONS.filter(f => f.group === g).map(f => html`<${Field} key=${f.key} field=${f} value=${lock[f.key]} set=${v => write(f.key, v)} />`)}`)}</div></div>
    <div class="tile" style="gap:18px;justify-content:space-between"><div class="mini" inert><div><${LockFace} lock=${lock} /></div></div>
      <div class="row" style="gap:10px;flex:none"><button class="on grow" onClick=${() => set({ lockPreview: true })}>Try full screen</button><button onClick=${() => save({ lock: {} })}>Reset to defaults</button></div>
      <p class="mute">Clicking an empty area or pressing a key unlocks the screen. The space key or a click on the song pauses or resumes the music, and the left and right arrows change the song.</p><${LockPin} /></div></div>`;
}

const BACKGROUNDS = { aurora: ['Light', 'Slowly drifting mist and the accent color'], silk: ['Silk', 'Thin waving threads of light'], contour: ['Map', 'Moving contour lines'], stars: ['Space', 'Stars with depth'], music: ['Music', 'Takes the colors of the current album'], none: ['Plain', 'Still black'] };

function Look() {
  const { config: c } = useStore('config');
  return html`<div class="tile" style="padding:30px 44px"><div class="row" style="margin-bottom:20px"><h2 class="grow">Background</h2><span class="mute">Changes as soon as you choose</span></div>
    <div class="looks">${Object.entries(BACKGROUNDS).map(([key, [name, note]]) => html`<button class=${`look ${key} ${c.background === key ? 'white' : ''}`} aria-pressed=${c.background === key} onClick=${() => save({ background: key })}><b>${name}</b><span>${note}</span></button>`)}</div>
    <div class="col grow scroll" style="padding-right:8px;margin-top:8px">
      <${Range} name="backgroundStrength" title="Background strength" note="Lower values look calmer" min=${10} max=${100} text=${v => `${v}%`} />
      <div class="setting" style="grid-template-columns:minmax(0,1fr) auto"><div><b>Accent color</b><div class="mute">The sun, selected items, buttons and alerts</div></div><div class="row" style="gap:10px">${SWATCHES.map(s => html`<button class="swatch" aria-label=${`Accent color ${s}`} aria-pressed=${c.accent === s} style=${{ background: s }} onClick=${() => save({ accent: s })}></button>`)}<label for="accent" style="margin-left:14px">Custom</label><input id="accent" type="color" value=${c.accent} onChange=${e => save({ accent: e.target.value })} /></div></div>
    </div></div>`;
}

function Screen() {
  const hour = v => `${String(v).padStart(2, '0')}.00`;
  return html`<div class="tile" style="padding:8px 44px"><div class="col grow scroll" style="padding-right:8px">
    <${Range} name="homeMinutes" title="Return to the home page" note="When not touched. Zero turns it off." min=${0} max=${60} text=${v => (v ? `${v} min` : 'Off')} />
    <${Range} name="brightness" title="Daytime brightness" note="Screen backlight" min=${5} max=${100} text=${v => `${v}%`} />
    <${Range} name="nightBrightness" title="Night brightness" note="While the lock screen is on" min=${1} max=${60} text=${v => `${v}%`} />
    <${Range} name="nightFrom" title="Lock screen starts" note="The screen dims after this time when idle" min=${0} max=${23} text=${hour} />
    <${Range} name="nightTo" title="Lock screen ends" note="The screen turns on again at this time" min=${0} max=${23} text=${hour} />
    <${Switch} name="nightEnabled" title="Automatic lock screen" note="During the hours you set" />
    <${Switch} name="nightSaver" title="Power saving at night" note="Saves power at night and returns to your chosen power mode in the morning" />
    <${Switch} name="chatOnLive" title="Switch to chat when live" note="The home page card changes when the stream starts" />
  </div></div>`;
}

// ---------- mouse ----------
const onOff = (key, name) => ({ key, name, type: 'bool' });
const POINTER = [
  { key: 'speed', name: 'Pointer speed', type: 'int', min: -10, max: 10, unit: '' }, { key: 'scroll', name: 'Scroll speed', type: 'int', min: 2, max: 30, unit: '', times: true },
  onOff('accel', 'Accelerate fast movements'), onOff('tap', 'Tap to click'), onOff('natural', 'Natural scrolling on the touchpad'), onOff('mouseNatural', 'Natural scrolling on the mouse'), onOff('left', 'Left-handed'),
];

function Mouse() {
  const { config: c } = useStore('config');
  const [ready, setReady] = useState(true);
  useEffect(() => { call('info').then(i => { if (i) setReady(i.pointer); }); }, []);
  const write = (key, value) => save({ pointer: { ...store.state.config.pointer, [key]: value } });
  return html`<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:20px;min-height:0">
    <div class="tile"><div class="col grow scroll editor"><h3>Pointer</h3>
      <div class="opt tall"><span>Appearance</span><${Pick} name="Pointer style" value=${c.pointerStyle} choices=${{ system: 'System', light: 'White', dark: 'Black', accent: 'Accent color' }} set=${v => save({ pointerStyle: v })} /></div>
      ${c.pointerStyle !== 'system' && html`<${Field} field=${{ key: 'size', name: 'Size', type: 'int', min: 20, max: 64, unit: ' px' }} value=${c.pointerSize} set=${v => save({ pointerSize: v })} />`}
      <${Field} field=${{ key: 'hide', name: 'Hide when still', type: 'int', min: 1, max: 10, unit: ' s' }} value=${c.cursorSeconds} set=${v => save({ cursorSeconds: v })} />
      <${Field} field=${onOff('light', 'Light that follows the pointer')} value=${c.pointerLight} set=${v => save({ pointerLight: v })} />
      <p class="mute small" style="margin:16px 0">Style and size apply inside the panel. Websites keep the system pointer.</p></div>
      <div class="trypad">Try the pointer here</div></div>
    <div class="tile"><div class="col grow scroll editor"><h3>Mouse and touchpad</h3>${ready ? POINTER.map(f => html`<${Field} key=${f.key} field=${f} value=${c.pointer[f.key]} set=${v => write(f.key, v)} />`)
    : html`<p class="mute">Speed and tap settings need a one-time setup on Coral. See “Enable pointer settings” in the README.</p>`}</div></div></div>`;
}

// ---------- network and sound ----------
function Network() {
  const { control: c } = useStore('control');
  const [info, setInfo] = useState(null);
  const load = () => call('info').then(i => { if (i) setInfo(i); });
  useEffect(() => { load(); call('refresh', 'control'); }, []);
  if (!c) return html`<div class="tile"><p class="mute">Loading</p></div>`;
  return html`<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:auto minmax(0,1fr);gap:20px;min-height:0">
    <div class="tile" style="grid-column:1/-1;gap:6px"><h2>Volume</h2>
      <div class="opt" style="border:0"><span class="grow">Volume</span><${Slider} label="Volume" value=${c.volume} disabled=${c.volume === null} onInput=${v => call('volume', v)} /><span class="num amount">${c.muted ? 'Off' : `${c.volume ?? 0}%`}</span><button onClick=${() => call('mute', !c.muted)}>${c.muted ? 'Unmute' : 'Mute'}</button></div>
      <div class="opt"><span class="grow">Sound output</span><div class="chips">${info?.sinks.map(s => html`<button key=${s.id} aria-pressed=${s.active} class=${s.active ? 'white' : ''} onClick=${async () => { await call('sink', s.id); load(); }}>${s.name}</button>`)}</div></div></div>
    <div class="tile" style="gap:16px"><${Wifi} /></div><div class="tile" style="gap:16px"><${Bluetooth} /></div></div>`;
}

// ---------- system ----------
function System() {
  const { control: c, system: s } = useStore('control', 'system');
  const [i, setInfo] = useState(null);
  useEffect(() => { call('info').then(v => { if (v) setInfo(v); }); }, []);
  const up = s?.uptime ? `${Math.floor(s.uptime / 86400) ? `${count(Math.floor(s.uptime / 86400), 'day')}, ` : ''}${count(Math.floor((s.uptime % 86400) / 3600), 'hour')} ${count(Math.floor((s.uptime % 3600) / 60), 'minute')}` : '';
  const facts = i && [['Computer', [i.host, i.model].filter(Boolean).join(', ')], ['Operating system', i.os], ['Kernel', i.kernel], ['CPU', `${i.cpu}, ${i.cores} threads`], ['Memory', s?.memTotal ? `${gb(i.memory)}, ${gb(s.memTotal - s.memUsed)} free` : gb(i.memory)],
    ['Disk', s?.diskTotal && `${gb(s.diskTotal)}, ${gb(s.diskFree)} free`], ['Temperature', s?.temp && `${s.temp} °C`], ['Battery', c?.battery && `${c.battery.level}%${c.battery.plugged ? ', plugged in' : ''}`], ['Local address', i.address], ['Uptime', up], ['Updates', `${i.updates ? `${i.updates} packages waiting` : 'Up to date'}${i.reboot ? ', restart required' : ''}`], ['Panel version', i.panel]].filter(f => f[1]);
  return html`<div style="display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:20px;min-height:0">
    <div class="tile" style="padding:34px 38px;gap:26px"><h2>This computer</h2>${facts ? html`<div class="facts num scroll">${facts.map(([name, value]) => html`<span>${name}</span><span>${value}</span>`)}</div>` : html`<p class="mute">Reading</p>`}</div>
    <div class="col" style="gap:20px"><div class="tile" style="gap:16px"><h2>Power mode</h2>${c?.profile ? html`<${Pick} name="Power mode" value=${c.profile} choices=${PROFILES} set=${v => call('profile', v)} />` : html`<p class="mute">Not available on this computer.</p>`}<p class="mute small">In power saver mode the background and decorative animations also stop.</p></div>
      <div class="tile" style="gap:12px"><${Power} /></div></div></div>`;
}

// ---------- connections ----------
function Spotify() {
  const { linked } = useStore('linked');
  const [id, setId] = useState('');
  return html`<div class="form"><h2>Spotify</h2>
    ${linked.spotify ? html`<p>Spotify is connected. You can control your music from the home page.</p><button onClick=${() => call('unlink', 'spotify')}>Disconnect account</button>` : html`
      <p class="mute">Requires Spotify Premium. Create an app at developer.spotify.com, select the Web API and add this redirect URI:</p><p style="user-select:text;font-weight:600">${linked.redirect}</p>
      <label>Client ID<input value=${id} spellcheck="false" placeholder=${linked.spotifyClient ? 'Saved. Type to replace it.' : '32 characters'} onInput=${e => setId(e.target.value)} /></label>
      <button class="on" onClick=${() => call('spotifyLogin', id)}>Log in to Spotify</button><button onClick=${() => openLink('https://developer.spotify.com/dashboard')}>Open the Spotify developer page</button>`}</div>`;
}

const TOKEN_PAGE = 'https://github.com/settings/personal-access-tokens/new?name=Coral+Panel&description=Coral+Panel+salt+okunur&expires_in=365&contents=read&issues=read&pull_requests=read&actions=read';

function Github() {
  const { linked, config } = useStore('linked', 'config');
  const [token, setToken] = useState('');
  const [repo, setRepo] = useState('');
  const add = () => {
    const name = repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$|\/$/g, '');
    if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(name)) { toast('Write the repository as owner/repo'); return; }
    save({ repos: [...config.repos, name] });
    setRepo('');
  };
  return html`<div class="form"><h2>GitHub</h2>
    ${linked.github ? html`<div class="row"><span class="grow">A token is saved.</span><button onClick=${() => call('unlink', 'github')}>Delete token</button></div>` : html`<p class="mute">The button below opens the GitHub token page with the permissions selected. Choose your repositories there, press Generate token and paste the token here.</p><button onClick=${() => openLink(TOKEN_PAGE)}>Create a token on GitHub</button>
      <label>Access token<input type="password" autocomplete="off" value=${token} onInput=${e => setToken(e.target.value)} /></label><button class="on" disabled=${!token.trim()} onClick=${() => { call('link', 'github', [token]); setToken(''); }}>Save token</button>`}
    <label style="margin-top:10px">Add a repository<div class="row"><input placeholder="owner/repo" spellcheck="false" value=${repo} onInput=${e => setRepo(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter') add(); }} /><button onClick=${add}>Add</button></div></label>
    ${config.repos.map(r => html`<div class="row"><span class="grow cut">${r}</span><button onClick=${() => save({ repos: config.repos.filter(x => x !== r) })}>Remove</button></div>`)}</div>`;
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
    if (!/^[\w-]{0,30}$/.test(name)) { toast('Write only the channel name'); return; }
    setChannel(name);
    save(kick ? { kickChannel: name } : { twitchChannel: name });
  };
  return html`<div class="form"><h2>Stream</h2>
    <div class="row" style="gap:10px">${[['twitch', 'Twitch'], ['kick', 'Kick']].map(([key, name]) => html`<button class=${config.streamPlatform === key ? 'white' : ''} aria-pressed=${config.streamPlatform === key} style="flex:1" onClick=${() => save({ streamPlatform: key })}>${name}</button>`)}</div>
    <label>${kick ? 'Kick' : 'Twitch'} channel name<div class="row"><input spellcheck="false" value=${channel} onInput=${e => setChannel(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter') apply(); }} /><button class="on" onClick=${apply}>Save</button></div></label>
    ${kick ? html`<p class="mute">The channel name is enough for chat and live status. No account is needed.</p>` : html`
      <p class="mute">This is enough for chat. No account is needed. To detect automatically when the stream starts, create an app at dev.twitch.tv:</p>
      ${linked.twitch ? html`<div class="row"><span class="grow">Live status is being watched.</span><button onClick=${() => call('unlink', 'twitch')}>Delete details</button></div>` : html`
        <label>Client ID<input spellcheck="false" value=${id} onInput=${e => setId(e.target.value)} /></label><label>Client Secret<input type="password" autocomplete="off" value=${secret} onInput=${e => setSecret(e.target.value)} /></label>
        <button class="on" disabled=${!id.trim() || !secret.trim()} onClick=${() => { call('link', 'twitch', [id, secret]); setId(''); setSecret(''); }}>Save</button>`}`}</div>`;
}

function ObsLink() {
  const { linked, config, obs } = useStore('linked', 'config', 'obs');
  const [host, setHost] = useState(config.obsHost);
  const [port, setPort] = useState(String(config.obsPort));
  const [password, setPassword] = useState('');
  const apply = async () => {
    const name = host.trim().replace(/^wss?:\/\//i, '').replace(/[:/].*$/, '');
    if (!/^[a-z0-9][a-z0-9.-]*$/i.test(name)) { toast('Write the name or address of the computer'); return; }
    setHost(name);
    if (password.trim()) { await call('link', 'obs', [password]); setPassword(''); }
    await save({ obsHost: name, obsPort: Number(port) || 4455 });
  };
  return html`<div class="form"><h2>OBS</h2><p>${obs?.on ? 'Connected. You can control it from the Stream page.' : obs?.setup ? 'Not connected yet.' : obs?.error || 'OBS is closed or cannot be reached. It connects by itself when OBS opens.'}</p>
    <p class="mute">Open OBS on your main PC, go to WebSocket Server Settings in the Tools menu and enable the server. Press Show Connect Info and enter the password here.</p>
    <div class="row" style="align-items:flex-end"><label class="grow">Computer name or address<input spellcheck="false" placeholder="computer.local" value=${host} onInput=${e => setHost(e.target.value)} /></label><label style="width:150px">Port<input inputmode="numeric" value=${port} onInput=${e => setPort(e.target.value.replace(/\D/g, ''))} /></label></div>
    <label>Password<input type="password" autocomplete="off" placeholder=${linked.obs ? 'Saved. Type to replace it.' : ''} value=${password} onInput=${e => setPassword(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter') apply(); }} /></label>
    <div class="row" style="gap:10px"><button class="on grow" onClick=${apply}>Save and connect</button>${config.obsHost && html`<button onClick=${async () => { await call('unlink', 'obs'); save({ obsHost: '' }); setHost(''); }}>Disconnect account</button>`}</div>
    <p class="mute small">If it does not connect, the firewall on the main PC must allow this port on the local network.</p></div>`;
}

function Place() {
  const { config } = useStore('config');
  const [name, setName] = useState('');
  const [found, setFound] = useState(null);
  const search = async () => { const list = name.trim() && await call('findPlace', name); if (list) setFound(list); };
  return html`<div class="form"><h2>Weather location</h2><p>Currently ${config.location.name}</p>
    <label>City or district<div class="row"><input value=${name} onInput=${e => setName(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter') search(); }} /><button onClick=${search}>Search</button></div></label>
    ${found && !found.length && html`<p class="mute">No results found.</p>`}
    ${found?.map(p => html`<button style="text-align:left" onClick=${() => { save({ location: { name: p.name, lat: p.lat, lon: p.lon } }); setFound(null); setName(''); }}>${p.name}<span class="mute" style="font-weight:500"> ${p.detail}</span></button>`)}
    <p class="mute small">Weather data comes from Open-Meteo.com (CC BY 4.0).</p></div>`;
}

function Calendar() {
  const { config } = useStore('config');
  const [url, setUrl] = useState('');
  return html`<div class="form"><h2>Calendar</h2><p class="mute">Add the ICS link of a calendar from Nextcloud, Google or elsewhere. Anyone with this link can see the calendar, so do not share it.</p>
    <label>ICS link<div class="row"><input spellcheck="false" value=${url} onInput=${e => setUrl(e.target.value)} /><button onClick=${() => { if (url.trim()) save({ calendars: [...config.calendars, url] }); setUrl(''); }}>Add</button></div></label>
    ${config.calendars.map(c => html`<div class="row"><span class="grow cut">${new URL(c).hostname}</span><button onClick=${() => save({ calendars: config.calendars.filter(x => x !== c) })}>Remove</button></div>`)}</div>`;
}

function Services() {
  const { config } = useStore('config');
  const [site, setSite] = useState(config.site);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const add = () => {
    const value = target.trim();
    if (!name.trim() || !value) { toast('Enter a name and an address'); return; }
    const kind = /\.service$/.test(value) ? 'unit' : 'http';
    save({ services: [...config.services, { id: newId('srv'), name, note: kind === 'unit' ? 'Background service' : 'Web service', kind, target: value }] });
    setName('');
    setTarget('');
  };
  return html`<div class="form"><h2>Site and services</h2>
    <label>Site name<input value=${site.name} onInput=${e => setSite({ ...site, name: e.target.value })} /></label><label>Site address<input spellcheck="false" value=${site.url} onInput=${e => setSite({ ...site, url: e.target.value })} /></label><button onClick=${() => save({ site })}>Save site</button>
    <div class="row" style="margin-top:14px;align-items:flex-end"><label class="grow">Service name<input value=${name} onInput=${e => setName(e.target.value)} /></label><label class="grow">Address or unit<input spellcheck="false" placeholder="example-bot.service" value=${target} onInput=${e => setTarget(e.target.value)} /></label><button onClick=${add}>Add</button></div>
    ${config.services.map(s => html`<div class="row"><span class="grow cut">${s.name} <span class="mute">${s.target}</span></span><button onClick=${() => save({ services: config.services.filter(x => x.id !== s.id) })}>Remove</button></div>`)}</div>`;
}

function Web() {
  const { config } = useStore('config');
  const [text, setText] = useState(config.favorites.join('\n'));
  const [asking, setAsking] = useState(false);
  return html`<div class="form"><h2>Browser</h2><label>Favorites, one address per line<textarea style="height:300px" spellcheck="false" value=${text} onInput=${e => setText(e.target.value)}></textarea></label><button onClick=${() => save({ favorites: text.split('\n').filter(l => l.trim()) })}>Save</button>
    <p class="mute" style="margin-top:14px">Deleting cookies and sessions logs you out of all sites.</p><button class=${asking ? 'on' : ''} onClick=${() => { if (asking) call('browserClear'); setAsking(!asking); }}>${asking ? 'Yes, delete everything' : 'Delete browser data'}</button></div>`;
}

const LINKS = { spotify: ['Spotify', Spotify], github: ['GitHub', Github], stream: ['Stream', Stream], obs: ['OBS', ObsLink], place: ['Weather', Place], calendar: ['Calendar', Calendar], services: ['Site and services', Services], web: ['Browser', Web] };

function Links() {
  const { linked, config, obs, settingsLink } = useStore('linked', 'config', 'obs', 'settingsLink');
  const channel = config.streamPlatform === 'kick' ? config.kickChannel : config.twitchChannel;
  const open = LINKS[settingsLink] ? settingsLink : 'spotify';
  const setOpen = key => set({ settingsLink: key });
  const status = { spotify: linked.spotify ? 'Connected' : 'Not connected', github: linked.github ? `${config.repos.length} ${config.repos.length === 1 ? 'repository' : 'repositories'}` : 'Not connected', stream: channel ? `${config.streamPlatform === 'kick' ? 'Kick' : 'Twitch'}, ${channel}` : 'No channel', obs: obs?.on ? 'Connected' : config.obsHost ? 'Waiting' : 'Not connected', place: config.location.name, calendar: config.calendars.length ? `${config.calendars.length} ${config.calendars.length === 1 ? 'calendar' : 'calendars'}` : 'Not added', services: config.site.name, web: `${config.favorites.length} shortcuts` };
  return html`<div style="display:grid;grid-template-columns:480px minmax(0,1fr);gap:20px;min-height:0"><div class="tile" style="gap:10px;padding:20px">${Object.entries(LINKS).map(([key, [name]]) => html`<button class=${open === key ? 'white' : ''} aria-pressed=${open === key} style="min-height:80px;text-align:left;font-size:24px" onClick=${() => setOpen(key)}>${name}<div class="cut" style="font-size:18px;font-weight:500;margin-top:4px">${status[key]}</div></button>`)}</div>
    <div class="tile"><div class="grow scroll" style="padding:6px">${html`<${LINKS[open][1]} key=${open} />`}</div></div></div>`;
}

const TABS = { pages: ['Pages', Pages], look: ['Appearance', Look], lock: ['Lock screen', Lock], motion: ['Motion', Motion], screen: ['Display', Screen], mouse: ['Mouse', Mouse], network: ['Network and sound', Network], system: ['System', System], links: ['Connections', Links] };

export function SettingsPage() {
  const { settingsTab } = useStore('settingsTab');
  const tab = TABS[settingsTab] ? settingsTab : 'pages';
  return html`<div style="display:grid;grid-template-columns:300px minmax(0,1fr);grid-template-rows:minmax(0,1fr);gap:20px;height:100%">
    <div class="col" style="gap:10px"><h1 style="margin:6px 0 20px">Settings</h1>${Object.entries(TABS).map(([key, [name]]) => html`<button class=${tab === key ? 'on' : ''} aria-pressed=${tab === key} style="min-height:68px;text-align:left;font-size:24px" onClick=${() => set({ settingsTab: key })}>${name}</button>`)}<button style="min-height:68px;margin-top:auto;text-align:left" onClick=${() => call('sleep')}>Lock the screen</button></div>
    <${TABS[tab][1]} /></div>`;
}
