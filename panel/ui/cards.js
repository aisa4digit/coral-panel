import { html, useState, useEffect, useRef, useStore, useNow, useThrottled, call, save, set, store, gb, clock, longDate, length, ago, dayLabel, Slider, Icon } from './lib.js';
import { Pager, motion } from './motion.js';
import { CARD_OPTIONS, readOptions } from './options.mjs';
import { Valley, skyState } from './scenes.js';
import { Haze } from './haze.js';

export const CARD_NAMES = { clock: 'Saat ve hava', spotify: 'Spotify', github: 'GitHub', system: 'Sunucu', site: 'Site ve servisler', chat: 'Yayın sohbeti', calendar: 'Takvim', notes: 'Notlar' };

const openSettings = () => set({ settingsTab: 'links', goto: 'settings' });

const Empty = ({ title, text, action }) => html`<div class="empty"><b>${title}</b><span class="mute">${text}</span>${action && html`<button style="margin-top:10px" onClick=${openSettings}>${action}</button>`}</div>`;

// Veri henüz gelmediyse ya da hiç alınamadıysa uygun mesajı gösterir.
function Pending({ data }) {
  return data?.error ? html`<${Empty} title="Veri alınamadı" text=${data.error} />` : html`<div class="empty"><span class="mute">Yükleniyor</span></div>`;
}

// ---------- saat ve hava ----------
// Değişen rakam yukarı kayar, diğerleri yerinde kalır.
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
        ${o.now && html`<div class="row" style="align-items:baseline;gap:20px"><span class="now num">${weather.temp}°</span><span class="cut" style="font-size:22px">${config.location.name}, ${weather.sky}. Hissedilen ${weather.feels}°</span></div>`}
        ${o.hours && html`<div class="hours">${weather.hours.map(h => html`<div><span class="num">${clock(h.at).slice(0, 2)}</span><b class="num">${h.temp}°</b><div class="cut">${h.sky}</div></div>`)}</div>`}`
    : html`<span>${weather?.error ? 'Hava durumu alınamadı' : 'Hava durumu yükleniyor'}</span>`}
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
  return html`<div class="devices" role="menu" aria-label="Spotify cihazları"><div class="row"><b class="grow" style="font-size:24px">Nerede çalsın?</b><button class="icon" aria-label="Kapat" onClick=${close}><${Icon} name="close" size=${22} /></button></div>
    <div class="col scroll" style="gap:8px">${devices.length ? devices.map(d => html`<button role="menuitemradio" aria-checked=${d.active} class=${`device ${d.active ? 'now' : ''}`} onClick=${() => pick(d)}><${Icon} name=${d.active ? 'sound' : 'speaker'} /><span class="grow cut">${d.name}</span>${busy === d.id ? html`<span class="small">Geçiliyor</span>` : d.active && html`<${Icon} name="check" />`}</button>`)
    : html`<span class="dim">Açık cihaz yok. Telefonunda ya da bilgisayarında Spotify'ı aç.</span>`}</div></div>`;
}

function SpotifyCard({ o, shown }) {
  const { spotify: s, linked, art, night } = useStore('spotify', 'linked', 'art', 'night');
  const now = useNow(1000);
  const [menu, setMenu] = useState(false);
  // Komuttan sonra yeni durum gelene kadar düğme hemen tepki verir.
  const [guess, setGuess] = useState(null);
  useEffect(() => setGuess(null), [s]);
  if (!s || s.setup || (!s.devices && s.error)) {
    return html`<div class="spotify setup" style="--art:#1f3d2a">${s?.error ? html`<${Empty} title="Spotify'a ulaşılamadı" text=${s.error} />`
      : s?.setup ? html`<${Empty} title="Spotify bağlı değil" text="Başka cihazda çalan müziği buradan yönet." />` : html`<${Pending} data=${s} />`}
      ${s?.setup && !linked.spotify && html`<button class="pill" style="align-self:flex-start" onClick=${openSettings}>Spotify'ı bağla</button>`}</div>`;
  }
  const act = (name, value) => call('spotify', name, value);
  const playing = guess ?? s.playing;
  const position = Math.min(s.duration || 0, (s.position || 0) + (s.playing ? now - s.at : 0));
  const current = s.devices.find(d => d.active)?.name || s.device;
  const sheet = menu && html`<${Devices} devices=${s.devices} close=${() => setMenu(false)} />`;
  const opener = html`<button class="pill" aria-haspopup="menu" aria-expanded=${menu} onClick=${() => setMenu(true)}><${Icon} name="speaker" size=${22} /><span class="cut">${current || 'Cihaz seç'}</span></button>`;
  if (!s.title) {
    return html`<div class="spotify setup" style="--art:#3a3a40"><div class="empty"><b>Şu an bir şey çalmıyor</b><span class="dim">${s.devices.length ? 'Devam etmek için bir cihaz seç.' : 'Telefonunda ya da bilgisayarında Spotify’ı aç.'}</span></div><div class="row">${opener}</div>${sheet}</div>`;
  }
  const seek = e => { const r = e.currentTarget.getBoundingClientRect(); act('seek', ((e.clientX - r.left) / r.width) * s.duration); };
  const volume = o.volume && s.volume !== null;
  const image = s.cover && s.cover === art?.url ? art.image : '';
  const ambient = o.theme === 'ambient';
  return html`<div class=${`spotify ${o.cover ? '' : 'bare'} ${ambient ? 'ambient' : ''}`} style=${{ '--art': s.color }}>
    ${ambient && html`<div class="air" aria-hidden="true">${image && html`<${Haze} image=${image} moving=${o.drift && shown && playing && !night} />`}${o.cover && image && html`<img key=${image} src=${image} alt="" decoding="async" />`}</div>`}
    ${o.cover && !ambient && html`<div class="cover">${image ? html`<img key=${image} src=${image} alt="Albüm kapağı" decoding="async" />` : html`<${Icon} name="sound" size=${72} />`}</div>`}
    <div class="col">
      <span class="song cut" key=${s.title}>${s.title}</span>
      <span class="dim cut artist">${s.artist}</span>
      <div class=${`row ${o.buttons ? 'keys' : ''}`} style="margin-top:auto;gap:8px">
        ${o.buttons && html`<button aria-label="Önceki şarkı" onClick=${() => act('previous')}><${Icon} name="previous" size=${30} /></button>`}
        <button class="play" aria-label=${playing ? 'Duraklat' : 'Çal'} onClick=${() => { setGuess(!playing); act(playing ? 'pause' : 'play'); }}><${Icon} name=${playing ? 'pause' : 'play'} size=${32} /></button>
        ${o.buttons && html`<button aria-label="Sonraki şarkı" onClick=${() => act('next')}><${Icon} name="next" size=${30} /></button>`}
      </div>
    </div>
    ${o.seek && html`<div class="row wide"><span class="num">${length(position)}</span>
      <button class="seek" aria-label="Şarkıda ilerle" onClick=${seek}><span class="bar"><i style=${{ transform: `scaleX(${s.duration ? position / s.duration : 0})` }}></i></span></button>
      <span class="num">${length(s.duration)}</span></div>`}
    ${(o.devices || volume) && html`<div class="row wide" style="gap:22px">${o.devices && opener}${volume && html`<div class="row grow" style="gap:12px"><${Icon} name="sound" /><${Slider} label="Spotify sesi" value=${s.volume} onInput=${v => act('volume', v)} /></div>`}</div>`}
    ${sheet}
  </div>`;
}

// ---------- GitHub ----------
const KIND = { failed: 'Başarısız', pr: 'Açık PR', issue: 'Issue', commit: 'Commit' };

export function GithubSetup({ data }) {
  if (!data?.setup) return html`<${Pending} data=${data} />`;
  return html`<${Empty} title="GitHub bağlı değil" text=${data.setup === 'token' ? 'Salt okunur bir anahtar ekle.' : 'İzlenecek depoları ekle.'} action="GitHub'ı ayarla" />`;
}

function GithubCard({ o }) {
  const { github } = useStore('github');
  const now = useNow(60000);
  const feed = github?.feed?.filter(f => o[f.kind] && !o.repos.includes(f.repo));
  return html`<div class="body" style="gap:6px"><h2 class="cut" style="margin-bottom:8px">${o.title || 'GitHub'}</h2>
    ${!feed ? html`<${GithubSetup} data=${github} />` : !feed.length ? html`<${Empty} title="Her şey sakin" text="Son yedi günde hareket yok." />`
    : html`<div class="fit">${feed.map(f => html`<div class="feed"><span class="cut">${f.title}</span><span class=${f.kind === 'failed' || f.kind === 'issue' ? 'soft' : f.kind === 'commit' ? 'mute' : ''}>${KIND[f.kind]}</span><span class="mute small cut">${f.repo}</span><span class="mute small">${ago(f.at, now)}</span></div>`)}</div>`}
  </div>`;
}

// ---------- sunucu ----------
const Meter = ({ name, value, text, hot }) => html`<div class="meter"><span class="mute">${name}</span><div class="bar"><i style=${{ transform: `scaleX(${Math.max(0, Math.min(100, value || 0)) / 100})`, background: hot ? 'var(--ac)' : undefined }}></i></div><span class="num">${text}</span></div>`;

// İşlemcinin son birkaç dakikası kartın arkasında silik bir çizgi olarak durur.
const history = [];
function Pulse({ system }) {
  const last = useRef(null);
  if (system.cpu !== null && last.current !== system) { last.current = system; history.push(system.cpu); if (history.length > 48) history.shift(); }
  if (history.length < 3) return null;
  const points = history.map((v, i) => `${((i / (history.length - 1)) * 600).toFixed(1)},${(116 - v * 1.1).toFixed(1)}`).join(' ');
  return html`<svg class="pulse" viewBox="0 0 600 120" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="pulse" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--ac)" stop-opacity=".3" /><stop offset="1" stop-color="var(--ac)" stop-opacity="0" /></linearGradient></defs><polygon points=${`0,120 ${points} 600,120`} fill="url(#pulse)" /><polyline points=${points} fill="none" stroke="var(--ac)" stroke-opacity=".6" stroke-width="2" vector-effect="non-scaling-stroke" /></svg>`;
}

function SystemCard({ o }) {
  const { system: s } = useStore('system');
  const name = html`<h2 class="cut">${o.title || 'Sunucu'}</h2>`;
  if (!s?.memTotal) return html`<div class="body">${name}<${Pending} data=${s} /></div>`;
  const memory = (s.memUsed / s.memTotal) * 100;
  const disk = (1 - s.diskFree / s.diskTotal) * 100;
  return html`<div class="body">${o.graph && html`<${Pulse} system=${s} />`}${name}<div class="lines">
    ${o.cpu && html`<${Meter} name="İşlemci" value=${s.cpu} text=${s.cpu === null ? '…' : `%${s.cpu}`} hot=${s.cpu > 90} />`}
    ${o.memory && html`<${Meter} name="Bellek" value=${memory} text=${gb(s.memUsed)} hot=${memory > 90} />`}
    ${o.temp && html`<${Meter} name="Sıcaklık" value=${s.temp} text=${s.temp === null ? 'yok' : `${s.temp} °C`} hot=${s.temp > 85} />`}
    ${o.disk && html`<${Meter} name="Disk" value=${disk} text=${`${gb(s.diskFree)} boş`} hot=${disk > 90} />`}
  </div></div>`;
}

// ---------- site ve servisler ----------
export const SERVICE = { running: 'Çalışıyor', failed: 'Yanıt yok', stopped: 'Durdu', missing: 'Kurulmadı' };

function SiteCard({ o }) {
  const { services: s, config } = useStore('services', 'config');
  if (!s?.site) return html`<div class="body"><h2>${o.title || config.site.name}</h2><${Pending} data=${s} /></div>`;
  return html`<div class="body"><h2 class="cut" style="padding-right:80px">${o.title || s.site.name}</h2><div class="lines" style="justify-content:flex-start;gap:15px;padding-top:8px">
    ${o.site && html`<div class="row"><span class="grow">Site</span><span class=${s.site.up ? 'num' : 'soft'}>${s.site.up ? `${s.site.ms} ms` : s.site.status ? `Hata ${s.site.status}` : 'Yanıt yok'}</span></div>`}
    ${s.list.filter(v => !o.services.includes(v.id)).map(v => html`<div class="row"><span class="grow cut">${v.name}</span><span class=${v.state === 'running' ? '' : v.state === 'failed' ? 'soft' : 'mute'}>${SERVICE[v.state]}</span></div>`)}
  </div></div>`;
}

// ---------- sohbet ----------
export function Chat({ big, count = 24 }) {
  const { chat, config, live } = useStore('chat', 'config', 'live');
  const kick = config.streamPlatform === 'kick';
  if (!(kick ? config.kickChannel : config.twitchChannel)) return html`<${Empty} title="Kanal eklenmedi" text=${`${kick ? 'Kick' : 'Twitch'} kanalını ekle, sohbet burada aksın.`} action="Kanalı ekle" />`;
  if (live.error && !chat.length) return html`<${Empty} title="Yayına ulaşılamadı" text=${live.error} action="Kanalı kontrol et" />`;
  if (!chat.length) return html`<${Empty} title=${live.known && !live.live ? 'Yayın kapalı' : 'Henüz mesaj yok'} text="Yeni mesajlar burada akar." />`;
  return html`<div class=${`talk ${big ? 'big' : ''}`}>${chat.slice(-count).map(m => html`<p key=${m.id}><strong>${m.user}</strong> ${m.text}</p>`)}</div>`;
}

function ChatCard({ o }) {
  const { live } = useStore('live');
  const now = useNow(1000);
  return html`<div class="body"><div class="row"><h2 class="cut">${o.title || 'Yayın sohbeti'}</h2>${o.time && live.live && html`<span class="num mute">${length(now - live.since)}</span>`}</div><${Chat} big=${o.big} count=${o.count} /></div>`;
}

// ---------- takvim ve notlar ----------
function CalendarCard({ o }) {
  const { calendar: c } = useStore('calendar');
  const now = useNow(60000);
  return html`<div class="body"><h2 class="cut">${o.title || 'Takvim'}</h2>${c?.empty ? html`<${Empty} title="Takvim eklenmedi" text="Takvimin bağlantısını ekle." action="Takvim ekle" />`
    : !c?.events ? html`<${Pending} data=${c} />` : !c.events.length ? html`<${Empty} title="Önün açık" text="İki hafta içinde etkinlik yok." />`
      : html`<div class="lines" style="justify-content:flex-start;gap:18px;padding-top:10px">${c.events.slice(0, o.count).map(e => html`<div class="row">${o.hour && html`<span class="num soft" style="width:92px;flex:none;font-weight:600">${e.allDay ? 'Tüm gün' : clock(e.at)}</span>`}<span class="grow cut">${e.title}</span>${o.day && html`<span class="mute">${dayLabel(e.at, now)}</span>`}</div>`)}</div>`}</div>`;
}

// Bir içeriğin ayarını, o sırada başka yerde yapılan değişikliği ezmeden yazar.
function saveOption(cardId, type, patch) {
  const pages = store.state.config.pages.map(p => ({ ...p, cards: p.cards.map(c => (c.id === cardId ? { ...c, options: { ...c.options, [type]: { ...c.options?.[type], ...patch } } } : c)) }));
  return save({ pages });
}

function NotesCard({ o, id }) {
  const { config } = useStore('config');
  const saved = o.own ? o.text : config.notes;
  const [text, setText] = useState(saved);
  const field = useRef(null);
  // Diğer bilgisayardan yazılan not buraya da yansır, o sırada burada yazılan metne dokunulmaz.
  useEffect(() => { if (document.activeElement !== field.current) setText(saved); }, [saved]);
  const send = useThrottled(notes => (o.own ? saveOption(id, 'notes', { text: notes }) : save({ notes })));
  const wheel = e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.stopPropagation(); };
  return html`<div class="body"><h2 class="cut">${o.title || 'Notlar'}</h2><textarea ref=${field} aria-label=${o.title || 'Notlar'} maxlength="4000" placeholder="Aklındakini yaz" value=${text} onWheel=${wheel} onInput=${e => { setText(e.target.value); send(e.target.value); }}></textarea></div>`;
}

const CARDS = { clock: ClockCard, spotify: SpotifyCard, github: GithubCard, system: SystemCard, site: SiteCard, chat: ChatCard, calendar: CalendarCard, notes: NotesCard };

const STACK_FEEL = { gain: 1.15, threshold: 0.3, flick: 2.4, least: 0.12 };

// Kartın üstünde kaydırmak içindeki kartları gezdirir ve parmağı birebir izler. Sağ tık düzenlemeyi açar.
export function Card({ card, shown }) {
  const { stack } = useStore('stack');
  const element = useRef(null);
  const last = card.types.length - 1;
  const index = Math.min(stack[card.id] || 0, last);
  useEffect(() => {
    const node = element.current;
    // Tek içerik kalınca önceki kaydırmadan kalan konum ve gizlilik silinir, yoksa kart boş görünür.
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
  // İstenirse içerikler kendiliğinden döner. Dokunulduğunda ve tasarrufta bekler.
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
