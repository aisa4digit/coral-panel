import { html, useState, useEffect, useRef, useStore, useNow, call, save, set, clock, Slider, Icon } from './lib.js';

export const PROFILES = { 'power-saver': 'Tasarruf', balanced: 'Dengeli', performance: 'Performans' };

// ---------- durum simgeleri ----------
function WifiMark({ wifi, size }) {
  const level = !wifi.on || !wifi.name ? 0 : wifi.signal > 66 ? 3 : wifi.signal > 33 ? 2 : 1;
  return html`<svg width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" role="img" aria-label=${wifi.on ? wifi.name ? `Wi-Fi bağlı, ${wifi.name}` : 'Wi-Fi bağlı değil' : 'Wi-Fi kapalı'}>
    <path d="M3 9.5a13 13 0 0 1 18 0" opacity=${level > 2 ? 1 : 0.28} /><path d="M6.5 13.2a8 8 0 0 1 11 0" opacity=${level > 1 ? 1 : 0.28} /><path d="M10 16.8a3 3 0 0 1 4 0" opacity=${level > 0 ? 1 : 0.28} />${!wifi.on && html`<path d="M4 4l16 16" />`}</svg>`;
}

function BatteryMark({ battery, size }) {
  const low = battery.level <= 15 && !battery.plugged;
  return html`<svg width=${size * 1.25} height=${size} viewBox="0 0 30 24" fill="none" stroke="currentColor" stroke-width="2" role="img" aria-label=${`Pil yüzde ${battery.level}${battery.plugged ? ', prizde' : ''}`}>
    <rect x="2" y="6" width="22" height="12" rx="3.5" /><path d="M27 10v4" stroke-linecap="round" /><rect x="5" y="9" width=${Math.max(1.5, 16 * battery.level / 100)} height="6" rx="1.2" stroke="none" fill=${low ? 'var(--ac)' : 'currentColor'} />
</svg>${battery.plugged && html`<svg width=${size * 0.62} height=${size * 0.8} viewBox="0 0 14 20" fill="currentColor" style=${{ marginLeft: `${-size * 0.35}px` }} aria-hidden="true"><path d="M8.5 1L1.5 11.5h4.6L5 19l7.5-10.8H7.7z" /></svg>`}`;
}

// Sağ alttaki çubukta ve gece ekranında aynı simgeler kullanılır.
export function Status({ size = 26 }) {
  const { control: c } = useStore('control');
  if (!c) return null;
  return html`<span class="status num">
    ${c.bluetooth.on && html`<${Icon} name="bluetooth" size=${size * 0.9} />`}
    ${(c.muted || c.volume === 0) && html`<${Icon} name="silent" size=${size} />`}
    <${WifiMark} wifi=${c.wifi} size=${size} />
    ${c.battery && html`<${BatteryMark} battery=${c.battery} size=${size} /><span>%${c.battery.level}</span>`}
  </span>`;
}

// ---------- hızlı menü ----------
const Head = ({ title, back, children }) => html`<div class="row">${back && html`<button class="icon" aria-label="Geri" onClick=${back}><${Icon} name="back" /></button>`}<h2 class="grow">${title}</h2>${children}</div>`;

function Main({ open, close }) {
  const { control: c, config, night, remote } = useStore('control', 'config', 'night');
  if (!c) return html`<p class="mute">Yükleniyor</p>`;
  const order = Object.keys(PROFILES);
  return html`
    <div class="row" style="gap:10px"><span class="grow num" style="font-size:22px;font-weight:600">${c.battery ? `%${c.battery.level}${c.battery.plugged ? ', prizde' : ', pilde'}` : 'Prizde'}</span><button onClick=${() => { close(); set({ goto: 'settings' }); }}>Ayarlar</button><button onClick=${() => { close(); call(night ? 'wake' : 'sleep'); }}>${night ? 'Uyandır' : 'Karart'}</button><button class="icon" aria-label="Güç seçenekleri" onClick=${() => open('power')}><${Icon} name="power" /></button></div>
    <div class="sliders">
      <button class=${`icon ${c.muted ? 'on' : ''}`} aria-label=${c.muted ? 'Sesi aç' : 'Sesi kapat'} aria-pressed=${c.muted} disabled=${c.volume === null} onClick=${() => call('mute', !c.muted)}><${Icon} name=${c.muted ? 'silent' : 'sound'} size=${26} /></button><${Slider} label="Bilgisayar sesi" value=${c.volume} disabled=${c.volume === null} onInput=${v => call('volume', v)} /><span class="num" style="text-align:right">${c.volume === null ? 'yok' : c.muted ? 'Kapalı' : `%${c.volume}`}</span>
      <span style="display:flex;justify-content:center"><${Icon} name="sun" size=${26} /></span><${Slider} label="Ekran parlaklığı" min=${5} value=${config.brightness} onInput=${v => save({ brightness: v })} /><span class="num" style="text-align:right">%${config.brightness}</span>
    </div>
    <div class="tiles">
      <button class=${c.wifi.on ? 'on' : ''} onClick=${() => open('wifi')}>Wi-Fi<span class="cut">${c.wifi.on ? c.wifi.name || 'Bağlı değil' : 'Kapalı'}</span></button>
      <button class=${c.bluetooth.on ? 'on' : ''} onClick=${() => open('bluetooth')}>Bluetooth<span class="cut">${c.bluetooth.on ? c.bluetooth.name || 'Açık' : 'Kapalı'}</span></button>
      <button disabled=${!c.profile} onClick=${() => call('profile', order[(order.indexOf(c.profile) + 1) % order.length])}>Güç modu<span>${PROFILES[c.profile] || 'Yok'}</span></button>
      <button class=${c.warm ? 'on' : ''} aria-pressed=${c.warm} onClick=${() => call('warm', !c.warm)}>Gece ışığı<span>${c.warm ? 'Açık' : 'Kapalı'}</span></button>
    </div>${remote && html`<p class="mute small">Buradaki her şey Coral'ı yönetir, bu bilgisayarı değil.</p>`}`;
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
  return html`<${Head} title="Wi-Fi" back=${back}><button class=${asking ? 'on' : ''} onClick=${flip}>${c.wifi.on ? (asking ? 'Evet, kapat' : 'Kapat') : 'Aç'}</button><//>
    ${asking && html`<p class="soft">Wi-Fi kapanırsa Nextcloud'a ve bu bilgisayara ağdan ulaşılamaz.</p>`}
    ${target && html`<div class="row"><input type="password" autocomplete="off" aria-label=${`${target.ssid} parolası`} placeholder=${`${target.ssid} parolası`} value=${password} onInput=${e => setPassword(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter' && password) join(target, password); }} /><button class="on" disabled=${!password || busy} onClick=${() => join(target, password)}>Bağlan</button></div>`}
    <div class="col scroll" style="gap:8px">${!c.wifi.on ? html`<p class="mute">Wi-Fi kapalı.</p>` : !list ? html`<p class="mute">Ağlar aranıyor</p>` : list.map(n => html`<button class=${n.active ? 'white' : ''} style="display:flex;align-items:center;gap:12px;flex:none;text-align:left" onClick=${() => pick(n)}><span class="grow cut">${n.ssid}</span><span class="num" style="font-weight:500">${busy === n.ssid ? 'Bağlanıyor' : n.active ? 'Bağlı' : `%${n.signal}`}</span></button>`)}</div>`;
}

export function Bluetooth({ back }) {
  const { control: c } = useStore('control');
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState('');
  const load = async scan => { if (scan) setBusy('scan'); const next = await call('devices', scan); if (next) setList(next); if (scan) setBusy(''); };
  useEffect(() => { if (c.bluetooth.on) load(false); }, [c.bluetooth.on]);
  const connect = async d => { setBusy(d.mac); await call('connectDevice', d.mac, !d.connected); setBusy(''); load(false); };
  return html`<${Head} title="Bluetooth" back=${back}><button disabled=${!c.bluetooth.on || busy === 'scan'} onClick=${() => load(true)}>${busy === 'scan' ? 'Aranıyor' : 'Ara'}</button><button onClick=${() => call('bluetooth', !c.bluetooth.on)}>${c.bluetooth.on ? 'Kapat' : 'Aç'}</button><//>
    <div class="col scroll" style="gap:14px">${!c.bluetooth.on ? html`<p class="mute">Bluetooth kapalı.</p>` : list && !list.length ? html`<p class="mute">Cihaz yok. Cihazını eşleştirme moduna alıp Ara'ya bas.</p>` : list?.map(d => html`<div class="row" style="flex:none"><div class="grow"><div class="cut" style="font-weight:600">${d.name}</div><div class="mute">${d.connected ? 'Bağlı' : d.paired ? 'Eşleştirildi' : 'Yeni cihaz'}</div></div><button disabled=${Boolean(busy)} onClick=${() => connect(d)}>${busy === d.mac ? 'Bekle' : d.connected ? 'Bağlantıyı kes' : 'Bağlan'}</button></div>`)}</div>`;
}

export function Power({ back }) {
  const [asking, setAsking] = useState('');
  const press = action => { if (asking === action) call('power', action); else setAsking(action); };
  return html`<${Head} title="Güç" back=${back} />${[['panel', 'Paneli yeniden başlat'], ['reboot', 'Coral’ı yeniden başlat'], ['poweroff', 'Coral’ı kapat']].map(([action, label]) => html`<button class=${asking === action ? 'on' : ''} style="min-height:72px" onClick=${() => press(action)}>${asking === action ? 'Emin misin? Yeniden bas' : label}</button>`)}${asking && asking !== 'panel' && html`<p class="soft">Nextcloud ve botlar da duracak.</p>`}`;
}

const VIEWS = { main: Main, wifi: Wifi, bluetooth: Bluetooth, power: Power };

// Çubuktaki saat ve simgeler. Üstüne gelince menü açılır, ikisinden de uzaklaşınca kapanır.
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
  // Bluetooth gibi kısa bir sayfa açılınca menü küçülmez. Küçülseydi imleç dışarıda kalır ve menü kapanırdı.
  const show = next => { floor.current = Math.max(floor.current, sheet.current?.offsetHeight || 0); setView(next); };
  return html`<div class="corner" ref=${root} onPointerEnter=${() => later(true, menu ? 0 : 90)} onPointerLeave=${leave}>
    <section class=${`menu ${menu ? 'open' : ''}`} aria-label="Hızlı menü" inert=${!menu}><div key=${view} ref=${sheet} class="sheet" style=${{ minHeight: `${floor.current}px` }}><${VIEWS[view]} open=${show} back=${() => show('main')} close=${() => { clearTimeout(timer.current); set({ menu: false }); }} /></div></section>
    <button class="clock" aria-label="Hızlı menü" aria-expanded=${Boolean(menu)} onClick=${() => { clearTimeout(timer.current); set({ menu: true }); }}><${Status} /><span class="num time">${clock(now)}</span></button>
  </div>`;
}
