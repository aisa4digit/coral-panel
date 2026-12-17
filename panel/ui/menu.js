import { html, useState, useEffect, useRef, useStore, useNow, call, save, set, clock, Slider, Icon, t } from './lib.js';

export const PROFILES = { 'power-saver': t('Power saver'), balanced: t('Balanced'), performance: t('Performance') };

// ---------- durum simgeleri ----------
function WifiMark({ wifi, size }) {
  const level = !wifi.on || !wifi.name ? 0 : wifi.signal > 66 ? 3 : wifi.signal > 33 ? 2 : 1;
  return html`<svg width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" role="img" aria-label=${wifi.on ? wifi.name ? `Wi-Fi connected, ${wifi.name}` : t('Wi-Fi not connected') : t('Wi-Fi off')}>
    <path d="M3 9.5a13 13 0 0 1 18 0" opacity=${level > 2 ? 1 : 0.28} /><path d="M6.5 13.2a8 8 0 0 1 11 0" opacity=${level > 1 ? 1 : 0.28} /><path d="M10 16.8a3 3 0 0 1 4 0" opacity=${level > 0 ? 1 : 0.28} />${!wifi.on && html`<path d="M4 4l16 16" />`}</svg>`;
}

function BatteryMark({ battery, size }) {
  const low = battery.level <= 15 && !battery.plugged;
  return html`<svg width=${size * 1.25} height=${size} viewBox="0 0 30 24" fill="none" stroke="currentColor" stroke-width="2" role="img" aria-label=${t(battery.plugged ? 'Battery {n}, plugged in' : 'Battery {n}', { n: `${battery.level}%` })}>
    <rect x="2" y="6" width="22" height="12" rx="3.5" /><path d="M27 10v4" stroke-linecap="round" /><rect x="5" y="9" width=${Math.max(1.5, 16 * battery.level / 100)} height="6" rx="1.2" stroke="none" fill=${low ? 'var(--ac)' : 'currentColor'} />
</svg>${battery.plugged && html`<svg width=${size * 0.62} height=${size * 0.8} viewBox="0 0 14 20" fill="currentColor" style=${{ marginLeft: `${-size * 0.35}px` }} aria-hidden="true"><path d="M8.5 1L1.5 11.5h4.6L5 19l7.5-10.8H7.7z" /></svg>`}`;
}

// The bar at the bottom right and the night screen share the same icons.
export function Status({ size = 26 }) {
  const { control: c } = useStore('control');
  if (!c) return null;
  return html`<span class="status num">
    ${c.bluetooth.on && html`<${Icon} name="bluetooth" size=${size * 0.9} />`}
    ${(c.muted || c.volume === 0) && html`<${Icon} name="silent" size=${size} />`}
    <${WifiMark} wifi=${c.wifi} size=${size} />
    ${c.battery && html`<${BatteryMark} battery=${c.battery} size=${size} /><span>${c.battery.level}%</span>`}
  </span>`;
}

// ---------- quick menu ----------
const Head = ({ title, back, children }) => html`<div class="row">${back && html`<button class="icon" aria-label=${t('Back')} onClick=${back}><${Icon} name="back" /></button>`}<h2 class="grow">${title}</h2>${children}</div>`;

function Main({ open, close }) {
  const { control: c, config, night, remote } = useStore('control', 'config', 'night');
  if (!c) return html`<p class="mute">${t('Loading')}</p>`;
  const order = Object.keys(PROFILES);
  return html`
    <div class="row" style="gap:10px"><span class="grow num" style="font-size:22px;font-weight:600">${c.battery ? `${c.battery.level}%${c.battery.plugged ? ', plugged in' : ', on battery'}` : t('Plugged in')}</span><button onClick=${() => { close(); set({ goto: 'settings' }); }}>${t('Settings')}</button><button onClick=${() => { close(); call(night ? 'wake' : 'sleep'); }}>${night ? t('Wake') : t('Dim')}</button><button class="icon" aria-label=${t('Power options')} onClick=${() => open('power')}><${Icon} name="power" /></button></div>
    <div class="sliders">
      <button class=${`icon ${c.muted ? 'on' : ''}`} aria-label=${c.muted ? t('Unmute') : t('Mute')} aria-pressed=${c.muted} disabled=${c.volume === null} onClick=${() => call('mute', !c.muted)}><${Icon} name=${c.muted ? 'silent' : 'sound'} size=${26} /></button><${Slider} label=${t('Computer volume')} value=${c.volume} disabled=${c.volume === null} onInput=${v => call('volume', v)} /><span class="num" style="text-align:right">${c.volume === null ? 'none' : c.muted ? t('Off') : `${c.volume}%`}</span>
      <span style="display:flex;justify-content:center"><${Icon} name="sun" size=${26} /></span><${Slider} label=${t('Screen brightness')} min=${5} value=${config.brightness} onInput=${v => save({ brightness: v })} /><span class="num" style="text-align:right">${config.brightness}%</span>
    </div>
    <div class="tiles">
      <button class=${c.wifi.on ? 'on' : ''} onClick=${() => open('wifi')}>Wi-Fi<span class="cut">${c.wifi.on ? c.wifi.name || t('Not connected') : t('Off')}</span></button>
      <button class=${c.bluetooth.on ? 'on' : ''} onClick=${() => open('bluetooth')}>Bluetooth<span class="cut">${c.bluetooth.on ? c.bluetooth.name || t('On') : t('Off')}</span></button>
      <button disabled=${!c.profile} onClick=${() => call('profile', order[(order.indexOf(c.profile) + 1) % order.length])}>${t('Power mode')}<span>${PROFILES[c.profile] || t('None')}</span></button>
      <button class=${c.warm ? 'on' : ''} aria-pressed=${c.warm} onClick=${() => call('warm', !c.warm)}>${t('Night light')}<span>${c.warm ? t('On') : t('Off')}</span></button>
    </div>${remote && html`<p class="mute small">${t('Everything here controls Coral, not this computer.')}</p>`}`;
}

export function Wifi({ back }) {
  const { control: c } = useStore('control');
  const [list, setList] = useState(null);
  const [target, setTarget] = useState(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState('');
  const [asking, setAsking] = useState(false);
  const load = async () => setList((await call('networks')) || []);
  useEffect(() => { if (c.wifi.on) load(); }, [c.wifi.on]);
  const join = async (n, secret) => {
    setBusy(n.ssid);
    await call('joinNetwork', n.ssid, secret);
    setBusy(''); setTarget(null); setPassword('');
    load();
  };
  const pick = n => { if (n.active || busy) return; if (n.secure && !n.known) setTarget(n); else join(n); };
  const flip = () => { if (c.wifi.on && !asking) { setAsking(true); return; } setAsking(false); call('wifi', !c.wifi.on); };
  return html`<${Head} title="Wi-Fi" back=${back}><button class=${asking ? 'on' : ''} onClick=${flip}>${c.wifi.on ? (asking ? t('Yes, turn off') : t('Turn off')) : t('Turn on')}</button><//>
    ${asking && html`<p class="soft">${t('If Wi-Fi is turned off, Nextcloud and this computer cannot be reached over the network.')}</p>`}
    ${target && html`<div class="row"><input type="password" autocomplete="off" aria-label=${`${target.ssid} password`} placeholder=${`${target.ssid} password`} value=${password} onInput=${e => setPassword(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter' && password) join(target, password); }} /><button class="on" disabled=${!password || busy} onClick=${() => join(target, password)}>${t('Connect')}</button></div>`}
    <div class="col scroll" style="gap:8px">${!c.wifi.on ? html`<p class="mute">${t('Wi-Fi is off.')}</p>` : !list ? html`<p class="mute">${t('Looking for networks')}</p>` : list.map(n => html`<button class=${n.active ? 'white' : ''} style="display:flex;align-items:center;gap:12px;flex:none;text-align:left" onClick=${() => pick(n)}><span class="grow cut">${n.ssid}</span><span class="num" style="font-weight:500">${busy === n.ssid ? t('Connecting') : n.active ? t('Connected') : `${n.signal}%`}</span></button>`)}</div>`;
}

export function Bluetooth({ back }) {
  const { control: c } = useStore('control');
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState('');
  const load = async scan => { if (scan) setBusy('scan'); const next = await call('devices', scan); if (next) setList(next); if (scan) setBusy(''); };
  useEffect(() => { if (c.bluetooth.on) load(false); }, [c.bluetooth.on]);
  const connect = async d => { setBusy(d.mac); await call('connectDevice', d.mac, !d.connected); setBusy(''); load(false); };
  return html`<${Head} title="Bluetooth" back=${back}><button disabled=${!c.bluetooth.on || busy === 'scan'} onClick=${() => load(true)}>${busy === 'scan' ? t('Searching') : t('Search')}</button><button onClick=${() => call('bluetooth', !c.bluetooth.on)}>${c.bluetooth.on ? t('Turn off') : t('Turn on')}</button><//>
    <div class="col scroll" style="gap:14px">${!c.bluetooth.on ? html`<p class="mute">${t('Bluetooth is off.')}</p>` : list && !list.length ? html`<p class="mute">${t('No devices. Put your device in pairing mode and press Search.')}</p>` : list?.map(d => html`<div class="row" style="flex:none"><div class="grow"><div class="cut" style="font-weight:600">${d.name}</div><div class="mute">${d.connected ? t('Connected') : d.paired ? t('Paired') : t('New device')}</div></div><button disabled=${Boolean(busy)} onClick=${() => connect(d)}>${busy === d.mac ? t('Wait') : d.connected ? t('Disconnect') : t('Connect')}</button></div>`)}</div>`;
}

export function Power({ back }) {
  const [asking, setAsking] = useState('');
  const press = action => { if (asking === action) call('power', action); else setAsking(action); };
  return html`<${Head} title=${t('Power')} back=${back} />${[['panel', t('Restart the panel')], ['reboot', t('Restart Coral')], ['poweroff', t('Shut down Coral')]].map(([action, label]) => html`<button class=${asking === action ? 'on' : ''} style="min-height:72px" onClick=${() => press(action)}>${asking === action ? t('Are you sure? Press again') : label}</button>`)}${asking && asking !== 'panel' && html`<p class="soft">${t('Nextcloud and the bots will stop too.')}</p>`}`;
}

const VIEWS = { main: Main, wifi: Wifi, bluetooth: Bluetooth, power: Power };

// The clock and icons in the bar. Hovering opens the menu, and moving away from both closes it.
export function Corner() {
  const { menu } = useStore('menu');
  const now = useNow(1000);
  const [view, setView] = useState('main');
  const root = useRef(null);
  const timer = useRef(0);
  const sheet = useRef(null);
  const floor = useRef(0);
  const later = (value, delay) => { clearTimeout(timer.current); timer.current = setTimeout(() => set({ menu: value }), delay); };
  const leave = () => { if (root.current.querySelector('input[type=password]') !== document.activeElement || !document.activeElement) later(false, 260); };
  useEffect(() => {
    if (menu) return undefined;
    const back = setTimeout(() => { floor.current = 0; setView('main'); }, 260);
    return () => clearTimeout(back);
  }, [menu]);
  useEffect(() => {
    const outside = event => { if (!root.current.contains(event.target)) { clearTimeout(timer.current); set({ menu: false }); } };
    const escape = event => { if (event.key === 'Escape') set({ menu: false }); };
    window.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', escape);
    return () => { window.removeEventListener('pointerdown', outside); window.removeEventListener('keydown', escape); };
  }, []);
  // The menu does not shrink when a short page such as Bluetooth opens. Otherwise the cursor would end up outside and the menu would close.
  const show = next => { floor.current = Math.max(floor.current, sheet.current?.offsetHeight || 0); setView(next); };
  return html`<div class="corner" ref=${root} onPointerEnter=${() => later(true, menu ? 0 : 90)} onPointerLeave=${leave}>
    <section class=${`menu ${menu ? 'open' : ''}`} aria-label=${t('Quick menu')} inert=${!menu}><div key=${view} ref=${sheet} class="sheet" style=${{ minHeight: `${floor.current}px` }}><${VIEWS[view]} open=${show} back=${() => show('main')} close=${() => { clearTimeout(timer.current); set({ menu: false }); }} /></div></section>
    <button class="clock" aria-label=${t('Quick menu')} aria-expanded=${Boolean(menu)} onClick=${() => { clearTimeout(timer.current); set({ menu: true }); }}><${Status} /><span class="num time">${clock(now)}</span></button>
  </div>`;
}
