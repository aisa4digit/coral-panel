import { html, useState, useEffect, useStore, store, call, save, set, toast, gb, Slider } from './lib.js';
import { Field, Pick } from './forms.js';
import { LockFace } from './lock.js';
import { LOCK_OPTIONS } from './options.mjs';
import { PROFILES, Wifi, Bluetooth, Power } from './menu.js';
import { Pages } from './studio.js';

const SWATCHES = ['#ec2913', '#ff7a1a', '#f5c518', '#1db954', '#1e90ff', '#8b5cf6', '#ff4f9a', '#f6f6f8'];
// Panelde yerleşik tarayıcıyı, başka bilgisayarda o bilgisayarın kendi tarayıcısını açar.
function openLink(url) {
  if (store.state.remote) window.open(url, '_blank', 'noopener');
  else { set({ goto: 'browser' }); call('browse', url, true); }
}
const newId = prefix => `${prefix}-${Date.now().toString(36)}`;

// ---------- görünüm ve ekran ----------
function Range({ name, title, note, min, max, text }) {
  const { config } = useStore('config');
  return html`<div class="setting"><div><b>${title}</b><div class="mute">${note}</div></div><${Slider} label=${title} min=${min} max=${max} value=${config[name]} onInput=${v => save({ [name]: v })} /><span class="num" style="font-size:30px;text-align:right">${text(config[name])}</span></div>`;
}

function Switch({ name, title, note }) {
  const { config } = useStore('config');
  return html`<div class="setting" style="grid-template-columns:minmax(0,1fr) 170px"><div><b>${title}</b><div class="mute">${note}</div></div><button class=${config[name] ? 'on' : ''} aria-pressed=${config[name]} onClick=${() => save({ [name]: !config[name] })}>${config[name] ? 'Açık' : 'Kapalı'}</button></div>`;
}

function Choice({ name, title, note, choices }) {
  const { config } = useStore('config');
  return html`<div class="setting" style="grid-template-columns:minmax(0,1fr) auto"><div><b>${title}</b><div class="mute">${note}</div></div><${Pick} name=${title} value=${config[name]} choices=${choices} set=${v => save({ [name]: v })} /></div>`;
}

function Motion() {
  return html`<div class="tile" style="padding:8px 44px"><div class="col grow scroll" style="padding-right:8px">
    <${Range} name="swipe" title="Kaydırma hassasiyeti" note="Yüksekse sayfa daha kısa hareketle geçer" min=${1} max=${10} text=${v => v} />
    <${Choice} name="pageMotion" title="Sayfa geçişi" note="Sayfalar arasında geçerken" choices=${{ depth: 'Derinlik', slide: 'Düz kayma', fade: 'Solma' }} />
    <${Choice} name="stackScroll" title="İç kartlarda gezinme" note="Kartın üstündeyken kaydırma yönü" choices=${{ both: 'Her yön', horizontal: 'Sağ sol', vertical: 'Yukarı aşağı' }} />
    <${Switch} name="saverCalm" title="Tasarrufta sakin ekran" note="Güç modu tasarruftayken arka plan ve süs animasyonları durur" />
  </div></div>`;
}

// ---------- kilit ekranı ----------
function LockPin() {
  const { linked } = useStore('linked');
  const [pin, setPin] = useState('');
  const apply = async () => { if (await call('lockPin', pin)) { setPin(''); toast('Kilit şifresi kaydedildi'); } };
  return html`<div class="col" style="gap:10px;flex:none"><h3 style="margin:0">Şifre</h3><p class="mute small">${linked.lockPin ? `${linked.lockPin} rakamlı şifre açık. Unutursan bilgisayarındaki Coral Panel penceresinden kaldırabilirsin.` : 'İstersen 4 ile 6 rakam arasında bir şifre koy. Yalnızca kilit açılırken sorulur.'}</p>
    <div class="row" style="gap:8px"><input type="password" inputmode="numeric" autocomplete="off" maxlength="6" aria-label="Yeni şifre" placeholder=${linked.lockPin ? 'Yeni şifre' : 'Şifre'} value=${pin} onInput=${e => setPin(e.target.value.replace(/[^0-9]/g, ''))} onKeyDown=${e => { if (e.key === 'Enter' && pin.length >= 4) apply(); }} /><button class="on" disabled=${pin.length < 4} onClick=${apply}>Kaydet</button>${linked.lockPin > 0 && html`<button onClick=${() => call('lockPin', '')}>Kaldır</button>`}</div></div>`;
}

function Lock() {
  const { config } = useStore('config');
  const { lock } = config;
  const write = (key, value) => save({ lock: { ...store.state.config.lock, [key]: value } });
  const groups = [...new Set(LOCK_OPTIONS.map(f => f.group))];
  return html`<div style="display:grid;grid-template-columns:minmax(0,1fr) 700px;gap:20px;min-height:0">
    <div class="tile"><div class="col grow scroll editor">${groups.map(g => html`<h3 key=${g}>${g}</h3>${LOCK_OPTIONS.filter(f => f.group === g).map(f => html`<${Field} key=${f.key} field=${f} value=${lock[f.key]} set=${v => write(f.key, v)} />`)}`)}</div></div>
    <div class="tile" style="gap:18px;justify-content:space-between"><div class="mini" inert><div><${LockFace} lock=${lock} /></div></div>
      <div class="row" style="gap:10px;flex:none"><button class="on grow" onClick=${() => set({ lockPreview: true })}>Tam ekran dene</button><button onClick=${() => save({ lock: {} })}>Varsayılana dön</button></div>
      <p class="mute">Boş bir yere tıklamak ya da bir tuşa basmak kilidi açar. Boşluk tuşu ve şarkıya tıklamak müziği durdurur veya sürdürür, sağ ve sol ok şarkı değiştirir.</p><${LockPin} /></div></div>`;
}

const BACKGROUNDS = { aurora: ['Işık', 'Yavaşça akan sis ve vurgu rengi'], silk: ['İpek', 'Dalgalanan ince ışık telleri'], contour: ['Harita', 'Kıpırdayan yükselti çizgileri'], stars: ['Uzay', 'Derinliği olan yıldızlar'], music: ['Müzik', 'Çalan albümün rengini alır'], none: ['Düz', 'Hareketsiz siyah'] };

function Look() {
  const { config: c } = useStore('config');
  return html`<div class="tile" style="padding:30px 44px"><div class="row" style="margin-bottom:20px"><h2 class="grow">Arka plan</h2><span class="mute">Seçince hemen değişir</span></div>
    <div class="looks">${Object.entries(BACKGROUNDS).map(([key, [name, note]]) => html`<button class=${`look ${key} ${c.background === key ? 'white' : ''}`} aria-pressed=${c.background === key} onClick=${() => save({ background: key })}><b>${name}</b><span>${note}</span></button>`)}</div>
    <div class="col grow scroll" style="padding-right:8px;margin-top:8px">
      <${Range} name="backgroundStrength" title="Arka plan gücü" note="Azaltınca daha sade görünür" min=${10} max=${100} text=${v => `%${v}`} />
      <div class="setting" style="grid-template-columns:minmax(0,1fr) auto"><div><b>Vurgu rengi</b><div class="mute">Güneş, seçili öğeler, düğmeler ve uyarılar</div></div><div class="row" style="gap:10px">${SWATCHES.map(s => html`<button class="swatch" aria-label=${`Vurgu rengi ${s}`} aria-pressed=${c.accent === s} style=${{ background: s }} onClick=${() => save({ accent: s })}></button>`)}<label for="accent" style="margin-left:14px">Özel</label><input id="accent" type="color" value=${c.accent} onChange=${e => save({ accent: e.target.value })} /></div></div>
    </div></div>`;
}

function Screen() {
  const hour = v => `${String(v).padStart(2, '0')}.00`;
  return html`<div class="tile" style="padding:8px 44px"><div class="col grow scroll" style="padding-right:8px">
    <${Range} name="homeMinutes" title="Ana sayfaya dön" note="Dokunulmazsa. Sıfırda kapalı." min=${0} max=${60} text=${v => (v ? `${v} dk` : 'Kapalı')} />
    <${Range} name="brightness" title="Gündüz parlaklığı" note="Ekran arka ışığı" min=${5} max=${100} text=${v => `%${v}`} />
    <${Range} name="nightBrightness" title="Gece parlaklığı" note="Kilit ekranı açıkken" min=${1} max=${60} text=${v => `%${v}`} />
    <${Range} name="nightFrom" title="Kilit ekranı başlangıcı" note="Ekran bu saatten sonra boştaysa kararır" min=${0} max=${23} text=${hour} />
    <${Range} name="nightTo" title="Kilit ekranı bitişi" note="Ekran bu saatte yeniden açılır" min=${0} max=${23} text=${hour} />
    <${Switch} name="nightEnabled" title="Otomatik kilit ekranı" note="Belirlediğin saatlerde" />
    <${Switch} name="nightSaver" title="Gece güç tasarrufu" note="Gece tasarrufa geçer, gündüz akıcılık için seçtiğin güç moduna döner" />
    <${Switch} name="chatOnLive" title="Yayında sohbete geç" note="Yayın başlayınca ana sayfadaki kart değişir" />
  </div></div>`;
}

// ---------- fare ----------
const onOff = (key, name) => ({ key, name, type: 'bool' });
const POINTER = [
  { key: 'speed', name: 'İmleç hızı', type: 'int', min: -10, max: 10, unit: '' }, { key: 'scroll', name: 'Kaydırma hızı', type: 'int', min: 2, max: 30, unit: '', times: true },
  onOff('accel', 'Hızlı harekette ivmelen'), onOff('tap', 'Dokunarak tıkla'), onOff('natural', 'Touchpad’de doğal kaydırma'), onOff('mouseNatural', 'Farede doğal kaydırma'), onOff('left', 'Sol el düzeni'),
];

function Mouse() {
  const { config: c } = useStore('config');
  const [ready, setReady] = useState(true);
  useEffect(() => { call('info').then(i => { if (i) setReady(i.pointer); }); }, []);
  const write = (key, value) => save({ pointer: { ...store.state.config.pointer, [key]: value } });
  return html`<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:20px;min-height:0">
    <div class="tile"><div class="col grow scroll editor"><h3>İşaretçi</h3>
      <div class="opt tall"><span>Görünüm</span><${Pick} name="İşaretçi görünümü" value=${c.pointerStyle} choices=${{ system: 'Sistem', light: 'Beyaz', dark: 'Siyah', accent: 'Vurgu rengi' }} set=${v => save({ pointerStyle: v })} /></div>
      ${c.pointerStyle !== 'system' && html`<${Field} field=${{ key: 'size', name: 'Boyut', type: 'int', min: 20, max: 64, unit: ' px' }} value=${c.pointerSize} set=${v => save({ pointerSize: v })} />`}
      <${Field} field=${{ key: 'hide', name: 'Hareketsizken gizle', type: 'int', min: 1, max: 10, unit: ' sn' }} value=${c.cursorSeconds} set=${v => save({ cursorSeconds: v })} />
      <${Field} field=${onOff('light', 'İmleci izleyen ışık')} value=${c.pointerLight} set=${v => save({ pointerLight: v })} />
      <p class="mute small" style="margin:16px 0">Görünüm ve boyut panelde geçerli. Açılan web sitelerinde sistemin işaretçisi kalır.</p></div>
      <div class="trypad">İşaretçiyi burada dene</div></div>
    <div class="tile"><div class="col grow scroll editor"><h3>Fare ve touchpad</h3>${ready ? POINTER.map(f => html`<${Field} key=${f.key} field=${f} value=${c.pointer[f.key]} set=${v => write(f.key, v)} />`)
    : html`<p class="mute">Hız ve dokunma ayarları için Coral’da bir kerelik kurulum gerekiyor. README dosyasında “Fare ayarlarını açmak” başlığında yazıyor.</p>`}</div></div></div>`;
}

// ---------- ağ ve ses ----------
function Network() {
  const { control: c } = useStore('control');
  const [info, setInfo] = useState(null);
  const load = () => call('info').then(i => { if (i) setInfo(i); });
  useEffect(() => { load(); call('refresh', 'control'); }, []);
  if (!c) return html`<div class="tile"><p class="mute">Yükleniyor</p></div>`;
  return html`<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:auto minmax(0,1fr);gap:20px;min-height:0">
    <div class="tile" style="grid-column:1/-1;gap:6px"><h2>Ses</h2>
      <div class="opt" style="border:0"><span class="grow">Ses düzeyi</span><${Slider} label="Ses düzeyi" value=${c.volume} disabled=${c.volume === null} onInput=${v => call('volume', v)} /><span class="num amount">${c.muted ? 'Kapalı' : `%${c.volume ?? 0}`}</span><button onClick=${() => call('mute', !c.muted)}>${c.muted ? 'Sesi aç' : 'Sustur'}</button></div>
      <div class="opt"><span class="grow">Ses çıkışı</span><div class="chips">${info?.sinks.map(s => html`<button key=${s.id} aria-pressed=${s.active} class=${s.active ? 'white' : ''} onClick=${async () => { await call('sink', s.id); load(); }}>${s.name}</button>`)}</div></div></div>
    <div class="tile" style="gap:16px"><${Wifi} /></div><div class="tile" style="gap:16px"><${Bluetooth} /></div></div>`;
}

// ---------- sistem ----------
function System() {
  const { control: c, system: s } = useStore('control', 'system');
  const [i, setInfo] = useState(null);
  useEffect(() => { call('info').then(v => { if (v) setInfo(v); }); }, []);
  const up = s?.uptime ? `${Math.floor(s.uptime / 86400) ? `${Math.floor(s.uptime / 86400)} gün ` : ''}${Math.floor((s.uptime % 86400) / 3600)} saat ${Math.floor((s.uptime % 3600) / 60)} dakika` : '';
  const facts = i && [['Bilgisayar', [i.host, i.model].filter(Boolean).join(', ')], ['İşletim sistemi', i.os], ['Çekirdek', i.kernel], ['İşlemci', `${i.cpu}, ${i.cores} iş parçacığı`], ['Bellek', s?.memTotal ? `${gb(i.memory)}, ${gb(s.memTotal - s.memUsed)} boş` : gb(i.memory)],
    ['Disk', s?.diskTotal && `${gb(s.diskTotal)}, ${gb(s.diskFree)} boş`], ['Sıcaklık', s?.temp && `${s.temp} °C`], ['Pil', c?.battery && `%${c.battery.level}${c.battery.plugged ? ', prizde' : ''}`], ['Yerel adres', i.address], ['Açık kalma', up], ['Güncellemeler', `${i.updates ? `${i.updates} paket bekliyor` : 'Güncel'}${i.reboot ? ', yeniden başlatma gerekiyor' : ''}`], ['Panel sürümü', i.panel]].filter(f => f[1]);
  return html`<div style="display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:20px;min-height:0">
    <div class="tile" style="padding:34px 38px;gap:26px"><h2>Bu bilgisayar</h2>${facts ? html`<div class="facts num scroll">${facts.map(([name, value]) => html`<span>${name}</span><span>${value}</span>`)}</div>` : html`<p class="mute">Okunuyor</p>`}</div>
    <div class="col" style="gap:20px"><div class="tile" style="gap:16px"><h2>Güç modu</h2>${c?.profile ? html`<${Pick} name="Güç modu" value=${c.profile} choices=${PROFILES} set=${v => call('profile', v)} />` : html`<p class="mute">Bu bilgisayarda yok.</p>`}<p class="mute small">Tasarrufta arka plan ve süs animasyonları da durur.</p></div>
      <div class="tile" style="gap:12px"><${Power} /></div></div></div>`;
}

// ---------- bağlantılar ----------
function Spotify() {
  const { linked } = useStore('linked');
  const [id, setId] = useState('');
  return html`<div class="form"><h2>Spotify</h2>
    ${linked.spotify ? html`<p>Spotify bağlı. Çaldığın müziği ana sayfadan yönetebilirsin.</p><button onClick=${() => call('unlink', 'spotify')}>Bağlantıyı kaldır</button>` : html`
      <p class="mute">Spotify Premium gerekir. developer.spotify.com adresinde bir uygulama oluştur, Web API'yi seç ve yönlendirme adresi olarak şunu ekle:</p><p style="user-select:text;font-weight:600">${linked.redirect}</p>
      <label>Client ID<input value=${id} spellcheck="false" placeholder=${linked.spotifyClient ? 'Kayıtlı. Değiştirmek için yaz.' : '32 karakter'} onInput=${e => setId(e.target.value)} /></label>
      <button class="on" onClick=${() => call('spotifyLogin', id)}>Spotify'da oturum aç</button><button onClick=${() => openLink('https://developer.spotify.com/dashboard')}>Spotify geliştirici sayfasını aç</button>`}</div>`;
}

const TOKEN_PAGE = 'https://github.com/settings/personal-access-tokens/new?name=Coral+Panel&description=Coral+Panel+salt+okunur&expires_in=365&contents=read&issues=read&pull_requests=read&actions=read';

function Github() {
  const { linked, config } = useStore('linked', 'config');
  const [token, setToken] = useState('');
  const [repo, setRepo] = useState('');
  const add = () => {
    const name = repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$|\/$/g, '');
    if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(name)) { toast('Depoyu sahip/depo biçiminde yaz'); return; }
    save({ repos: [...config.repos, name] });
    setRepo('');
  };
  return html`<div class="form"><h2>GitHub</h2>
    ${linked.github ? html`<div class="row"><span class="grow">Anahtar kayıtlı.</span><button onClick=${() => call('unlink', 'github')}>Anahtarı sil</button></div>` : html`<p class="mute">Aşağıdaki düğme GitHub'ın anahtar sayfasını izinler seçili olarak açar. Orada depolarını seç, Generate token'a bas ve çıkan anahtarı buraya yapıştır.</p><button onClick=${() => openLink(TOKEN_PAGE)}>GitHub'da anahtar oluştur</button>
      <label>Erişim anahtarı<input type="password" autocomplete="off" value=${token} onInput=${e => setToken(e.target.value)} /></label><button class="on" disabled=${!token.trim()} onClick=${() => { call('link', 'github', [token]); setToken(''); }}>Anahtarı kaydet</button>`}
    <label style="margin-top:10px">Depo ekle<div class="row"><input placeholder="sahip/depo" spellcheck="false" value=${repo} onInput=${e => setRepo(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter') add(); }} /><button onClick=${add}>Ekle</button></div></label>
    ${config.repos.map(r => html`<div class="row"><span class="grow cut">${r}</span><button onClick=${() => save({ repos: config.repos.filter(x => x !== r) })}>Kaldır</button></div>`)}</div>`;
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
    if (!/^[\w-]{0,30}$/.test(name)) { toast('Yalnızca kanal adını yaz'); return; }
    setChannel(name);
    save(kick ? { kickChannel: name } : { twitchChannel: name });
  };
  return html`<div class="form"><h2>Yayın</h2>
    <div class="row" style="gap:10px">${[['twitch', 'Twitch'], ['kick', 'Kick']].map(([key, name]) => html`<button class=${config.streamPlatform === key ? 'white' : ''} aria-pressed=${config.streamPlatform === key} style="flex:1" onClick=${() => save({ streamPlatform: key })}>${name}</button>`)}</div>
    <label>${kick ? 'Kick' : 'Twitch'} kanal adı<div class="row"><input spellcheck="false" value=${channel} onInput=${e => setChannel(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter') apply(); }} /><button class="on" onClick=${apply}>Kaydet</button></div></label>
    ${kick ? html`<p class="mute">Sohbet ve yayın durumu için kanal adı yeterli, hesap bağlamak gerekmez.</p>` : html`
      <p class="mute">Sohbet için bu yeterli, hesap bağlamak gerekmez. Yayının başladığını otomatik anlamak için dev.twitch.tv'de bir uygulama oluştur:</p>
      ${linked.twitch ? html`<div class="row"><span class="grow">Yayın durumu izleniyor.</span><button onClick=${() => call('unlink', 'twitch')}>Bilgileri sil</button></div>` : html`
        <label>Client ID<input spellcheck="false" value=${id} onInput=${e => setId(e.target.value)} /></label><label>Client Secret<input type="password" autocomplete="off" value=${secret} onInput=${e => setSecret(e.target.value)} /></label>
        <button class="on" disabled=${!id.trim() || !secret.trim()} onClick=${() => { call('link', 'twitch', [id, secret]); setId(''); setSecret(''); }}>Kaydet</button>`}`}</div>`;
}

function ObsLink() {
  const { linked, config, obs } = useStore('linked', 'config', 'obs');
  const [host, setHost] = useState(config.obsHost);
  const [port, setPort] = useState(String(config.obsPort));
  const [password, setPassword] = useState('');
  const apply = async () => {
    const name = host.trim().replace(/^wss?:\/\//i, '').replace(/[:/].*$/, '');
    if (!/^[a-z0-9][a-z0-9.-]*$/i.test(name)) { toast('Bilgisayar adını ya da adresini yaz'); return; }
    setHost(name);
    if (password.trim()) { await call('link', 'obs', [password]); setPassword(''); }
    await save({ obsHost: name, obsPort: Number(port) || 4455 });
  };
  return html`<div class="form"><h2>OBS</h2><p>${obs?.on ? 'Bağlı. Yayın sayfasından yönetebilirsin.' : obs?.setup ? 'Henüz bağlı değil.' : obs?.error || 'OBS kapalı ya da ulaşılamıyor. Açılınca kendiliğinden bağlanır.'}</p>
    <p class="mute">Ana bilgisayarında OBS’i aç, Araçlar menüsünden WebSocket Sunucu Ayarları’na gir ve sunucuyu etkinleştir. Bağlantı bilgilerini göster’e basınca çıkan parolayı buraya yaz.</p>
    <div class="row" style="align-items:flex-end"><label class="grow">Bilgisayar adı veya adresi<input spellcheck="false" placeholder="bilgisayar.local" value=${host} onInput=${e => setHost(e.target.value)} /></label><label style="width:150px">Kapı<input inputmode="numeric" value=${port} onInput=${e => setPort(e.target.value.replace(/\D/g, ''))} /></label></div>
    <label>Parola<input type="password" autocomplete="off" placeholder=${linked.obs ? 'Kayıtlı. Değiştirmek için yaz.' : ''} value=${password} onInput=${e => setPassword(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter') apply(); }} /></label>
    <div class="row" style="gap:10px"><button class="on grow" onClick=${apply}>Kaydet ve bağlan</button>${config.obsHost && html`<button onClick=${async () => { await call('unlink', 'obs'); save({ obsHost: '' }); setHost(''); }}>Bağlantıyı kaldır</button>`}</div>
    <p class="mute small">Bağlanmıyorsa ana bilgisayarın güvenlik duvarı bu kapıyı yerel ağa açmalı.</p></div>`;
}

function Place() {
  const { config } = useStore('config');
  const [name, setName] = useState('');
  const [found, setFound] = useState(null);
  const search = async () => { const list = name.trim() && await call('findPlace', name); if (list) setFound(list); };
  return html`<div class="form"><h2>Hava durumu konumu</h2><p>Şu an ${config.location.name}</p>
    <label>Şehir veya ilçe<div class="row"><input value=${name} onInput=${e => setName(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter') search(); }} /><button onClick=${search}>Ara</button></div></label>
    ${found && !found.length && html`<p class="mute">Sonuç bulunamadı.</p>`}
    ${found?.map(p => html`<button style="text-align:left" onClick=${() => { save({ location: { name: p.name, lat: p.lat, lon: p.lon } }); setFound(null); setName(''); }}>${p.name}<span class="mute" style="font-weight:500"> ${p.detail}</span></button>`)}
    <p class="mute small">Hava durumu verileri Open-Meteo.com'dan alınır (CC BY 4.0).</p></div>`;
}

function Calendar() {
  const { config } = useStore('config');
  const [url, setUrl] = useState('');
  return html`<div class="form"><h2>Takvim</h2><p class="mute">Nextcloud, Google veya başka bir takvimin ICS bağlantısını ekle. Bu bağlantıyı bilen takvimi görebilir, kimseyle paylaşma.</p>
    <label>ICS bağlantısı<div class="row"><input spellcheck="false" value=${url} onInput=${e => setUrl(e.target.value)} /><button onClick=${() => { if (url.trim()) save({ calendars: [...config.calendars, url] }); setUrl(''); }}>Ekle</button></div></label>
    ${config.calendars.map(c => html`<div class="row"><span class="grow cut">${new URL(c).hostname}</span><button onClick=${() => save({ calendars: config.calendars.filter(x => x !== c) })}>Kaldır</button></div>`)}</div>`;
}

function Services() {
  const { config } = useStore('config');
  const [site, setSite] = useState(config.site);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const add = () => {
    const value = target.trim();
    if (!name.trim() || !value) { toast('Ad ve adres yaz'); return; }
    const kind = /\.service$/.test(value) ? 'unit' : 'http';
    save({ services: [...config.services, { id: newId('srv'), name, note: kind === 'unit' ? 'Arka plan servisi' : 'Web servisi', kind, target: value }] });
    setName('');
    setTarget('');
  };
  return html`<div class="form"><h2>Site ve servisler</h2>
    <label>Site adı<input value=${site.name} onInput=${e => setSite({ ...site, name: e.target.value })} /></label><label>Site adresi<input spellcheck="false" value=${site.url} onInput=${e => setSite({ ...site, url: e.target.value })} /></label><button onClick=${() => save({ site })}>Siteyi kaydet</button>
    <div class="row" style="margin-top:14px;align-items:flex-end"><label class="grow">Servis adı<input value=${name} onInput=${e => setName(e.target.value)} /></label><label class="grow">Adres veya birim<input spellcheck="false" placeholder="example-bot.service" value=${target} onInput=${e => setTarget(e.target.value)} /></label><button onClick=${add}>Ekle</button></div>
    ${config.services.map(s => html`<div class="row"><span class="grow cut">${s.name} <span class="mute">${s.target}</span></span><button onClick=${() => save({ services: config.services.filter(x => x.id !== s.id) })}>Kaldır</button></div>`)}</div>`;
}

function Web() {
  const { config } = useStore('config');
  const [text, setText] = useState(config.favorites.join('\n'));
  const [asking, setAsking] = useState(false);
  return html`<div class="form"><h2>Tarayıcı</h2><label>Sık kullanılanlar, her satıra bir adres<textarea style="height:300px" spellcheck="false" value=${text} onInput=${e => setText(e.target.value)}></textarea></label><button onClick=${() => save({ favorites: text.split('\n').filter(l => l.trim()) })}>Kaydet</button>
    <p class="mute" style="margin-top:14px">Çerezleri ve oturumları silersen tüm sitelerden çıkış yapılır.</p><button class=${asking ? 'on' : ''} onClick=${() => { if (asking) call('browserClear'); setAsking(!asking); }}>${asking ? 'Evet, hepsini sil' : 'Tarayıcı verilerini sil'}</button></div>`;
}

const LINKS = { spotify: ['Spotify', Spotify], github: ['GitHub', Github], stream: ['Yayın', Stream], obs: ['OBS', ObsLink], place: ['Hava durumu', Place], calendar: ['Takvim', Calendar], services: ['Site ve servisler', Services], web: ['Tarayıcı', Web] };

function Links() {
  const { linked, config, obs, settingsLink } = useStore('linked', 'config', 'obs', 'settingsLink');
  const channel = config.streamPlatform === 'kick' ? config.kickChannel : config.twitchChannel;
  const open = LINKS[settingsLink] ? settingsLink : 'spotify';
  const setOpen = key => set({ settingsLink: key });
  const status = { spotify: linked.spotify ? 'Bağlı' : 'Bağlı değil', github: linked.github ? `${config.repos.length} depo` : 'Bağlı değil', stream: channel ? `${config.streamPlatform === 'kick' ? 'Kick' : 'Twitch'}, ${channel}` : 'Kanal yok', obs: obs?.on ? 'Bağlı' : config.obsHost ? 'Bekliyor' : 'Bağlı değil', place: config.location.name, calendar: config.calendars.length ? `${config.calendars.length} takvim` : 'Eklenmedi', services: config.site.name, web: `${config.favorites.length} kısayol` };
  return html`<div style="display:grid;grid-template-columns:480px minmax(0,1fr);gap:20px;min-height:0"><div class="tile" style="gap:10px;padding:20px">${Object.entries(LINKS).map(([key, [name]]) => html`<button class=${open === key ? 'white' : ''} aria-pressed=${open === key} style="min-height:80px;text-align:left;font-size:24px" onClick=${() => setOpen(key)}>${name}<div class="cut" style="font-size:18px;font-weight:500;margin-top:4px">${status[key]}</div></button>`)}</div>
    <div class="tile"><div class="grow scroll" style="padding:6px">${html`<${LINKS[open][1]} key=${open} />`}</div></div></div>`;
}

const TABS = { pages: ['Sayfalar', Pages], look: ['Görünüm', Look], lock: ['Kilit ekranı', Lock], motion: ['Hareket', Motion], screen: ['Ekran', Screen], mouse: ['Fare', Mouse], network: ['Ağ ve ses', Network], system: ['Sistem', System], links: ['Bağlantılar', Links] };

export function SettingsPage() {
  const { settingsTab } = useStore('settingsTab');
  const tab = TABS[settingsTab] ? settingsTab : 'pages';
  return html`<div style="display:grid;grid-template-columns:300px minmax(0,1fr);grid-template-rows:minmax(0,1fr);gap:20px;height:100%">
    <div class="col" style="gap:10px"><h1 style="margin:6px 0 20px">Ayarlar</h1>${Object.entries(TABS).map(([key, [name]]) => html`<button class=${tab === key ? 'on' : ''} aria-pressed=${tab === key} style="min-height:68px;text-align:left;font-size:24px" onClick=${() => set({ settingsTab: key })}>${name}</button>`)}<button style="min-height:68px;margin-top:auto;text-align:left" onClick=${() => call('sleep')}>Ekranı kilitle</button></div>
    <${TABS[tab][1]} /></div>`;
}
