import { html, useState, useEffect, useStore, useNow, call, save, set, gb, length, watchesKick, Slider, Icon } from './lib.js';
import { Pick } from './forms.js';
import { Site } from './site.js';
import { Chat } from './cards.js';

const openObs = () => set({ settingsTab: 'links', settingsLink: 'obs', goto: 'settings' });
const obs = (...args) => call('obs', ...args);

// Geri alınamayan işler iki kez basınca olur. Dört saniye içinde basılmazsa vazgeçilmiş sayılır.
function Sure({ ask, onClick, class: name = '', children, ...rest }) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return undefined;
    const timer = setTimeout(() => setAsking(false), 4000);
    return () => clearTimeout(timer);
  }, [asking]);
  return html`<button ...${rest} class=${asking ? 'white' : name} onClick=${() => { setAsking(!asking); if (asking) onClick(); }}>${asking ? ask : children}</button>`;
}

const STATES = { off: 'OBS’e ulaşılamıyor', setup: 'OBS bağlı değil' };

function Offline({ o }) {
  return html`<div class="tile grow" style="align-items:flex-start;justify-content:center;gap:16px;padding:48px 56px">
    <h1>${o.setup ? STATES.setup : o.error || STATES.off}</h1>
    <p class="mute" style="font-size:24px;max-width:760px">${o.setup ? 'Sahneleri, sesleri, yayını ve kaydı buradan yönetmek için bir kez bağla. Ana bilgisayarına program ya da eklenti kurulmaz, OBS’in kendi uzaktan denetimi kullanılır.' : 'Ana bilgisayarında OBS açılınca kendiliğinden bağlanır.'}</p>
    <button class=${o.setup ? 'on' : ''} style="margin-top:8px" onClick=${openObs}>${o.setup ? 'OBS’i bağla' : 'Bağlantı ayarları'}</button></div>`;
}

function Scenes({ o }) {
  return html`<div class="tile" style="padding:22px;gap:12px"><h2 style="padding:4px 8px">Sahneler</h2>
    <div class="col grow scroll" style="gap:10px">${o.scenes.map(name => html`<button key=${name} aria-pressed=${name === o.scene} class=${`scene cut ${name === o.scene ? 'white' : ''}`} onClick=${() => obs('scene', name)}>${name}</button>`)}</div></div>`;
}

const PACES = { 0: 'Kapalı', 2: 'Seyrek', 0.1: 'Akıcı' };

// Yayındayken Kick'in oynatıcısı, diğer zamanlarda istenirse OBS'ten alınan görüntü
function Watch({ o, page }) {
  const { obsShot, config, live, browser, remote } = useStore('obsShot', 'config', 'live', 'browser');
  const every = config.obsPreview;
  const kick = watchesKick({ config, live });
  const error = kick && browser.pageErrors.kick;
  const slot = kick && !error && !remote;
  useEffect(() => {
    const tell = () => window.dispatchEvent(new Event('slot'));
    tell();
    return () => { setTimeout(tell); };
  }, [slot]);
  const slowed = every > 0 && every < 1 && (o?.stream?.on || o?.record?.on);
  const note = kick ? 'Kick’ten geliyor, birkaç saniye geriden' : slowed ? 'Yayın ve kayıtta 2 saniyede bire iner' : every === 0.1 ? 'Saniyede 10 kare' : every ? `${every} saniyede bir` : '';
  return html`<div class="col grow" style="gap:12px"><div class="row" style="gap:10px;flex:none">${o && html`<${Pick} name="Önizleme" value=${String(every)} choices=${PACES} set=${v => save({ obsPreview: Number(v) })} />`}<span class="grow mute small cut">${note}</span>
      ${config.streamPlatform === 'kick' && html`<div class="chips"><button class=${config.kickView ? 'white' : ''} aria-pressed=${config.kickView} onClick=${() => save({ kickView: !config.kickView })}>Yayındayken Kick</button></div>`}</div>
    <div class="watch" data-slot=${slot ? page : undefined}>${slot ? html`<${Site} page=${page} />`
    : error ? html`<div class="empty middle-text"><b>Kick görüntüsü açılamadı</b><button onClick=${() => call('retryPage', 'kick')}>Yeniden dene</button></div>`
      : kick ? html`<div class="empty middle-text"><b>Yayın Coral’ın ekranında oynuyor</b></div>`
        : every && obsShot ? html`<img src=${obsShot} decoding="sync" alt=${`${o.scene} sahnesi`} />`
          : html`<div class="empty middle-text"><h1>${o.scene}</h1><span class="mute">${every ? 'Görüntü bekleniyor' : 'Önizleme kapalı, oyunundan güç almaz'}</span></div>`}</div></div>`;
}

function Big({ o, now }) {
  const { stream, record, replay } = o;
  const taken = record.ms + (record.on && !record.paused ? now - record.at : 0);
  return html`<div class="outputs">
    <div class=${`output ${stream.on ? 'live' : ''}`}><div class="grow"><span>${stream.on ? 'Yayındasın' : 'Yayın kapalı'}</span><b class="num">${length(stream.on ? now - stream.since : 0)}</b></div>
      <${Sure} ask="Emin misin?" class=${stream.on ? '' : 'on'} onClick=${() => obs('stream', !stream.on)}>${stream.on ? 'Yayını bitir' : 'Yayını başlat'}<//></div>
    <div class=${`output ${record.on ? 'tape' : ''}`}><div class="grow"><span>${!record.on ? 'Kayıt kapalı' : record.paused ? 'Kayıt duraklatıldı' : html`<i class="dot"></i>Kaydediyor`}</span><b class="num">${length(taken)}</b></div>
      ${record.on ? html`<button onClick=${() => obs('chapter')}>İşaret koy</button><button onClick=${() => obs('pause', !record.paused)}>${record.paused ? 'Sürdür' : 'Duraklat'}</button><${Sure} ask="Emin misin?" onClick=${() => obs('record', false)}>Bitir<//>` : html`${replay && html`<button onClick=${() => obs('replay')}>${replay.on ? 'Son anları kaydet' : 'Son anları tut'}</button>`}<button class="on" onClick=${() => obs('record', true)}>Kaydı başlat</button>`}</div>
  </div>`;
}

function Sounds({ o }) {
  return html`<div class="tile" style="gap:8px;padding:24px 28px"><h2>Sesler</h2><div class="col grow scroll" style="padding-right:6px">${o.sounds.length ? o.sounds.map(s => html`<div key=${s.name} class=${`voice ${s.muted ? 'muted' : ''}`}>
    <button class=${`icon ${s.muted ? 'on' : ''}`} aria-pressed=${s.muted} aria-label=${`${s.name} ${s.muted ? 'sesini aç' : 'sesini kapat'}`} onClick=${() => obs('mute', s.name, !s.muted)}><${Icon} name=${s.muted ? 'silent' : 'sound'} /></button>
    <span class="cut">${s.name}</span><${Slider} label=${`${s.name} ses düzeyi`} value=${s.volume} onInput=${v => obs('volume', s.name, v)} /><span class="num" style="text-align:right">%${s.volume}</span></div>`) : html`<div class="empty"><span class="mute">Bu sahnede ses kaynağı yok.</span></div>`}</div></div>`;
}

function Items({ o }) {
  return html`<div class="tile" style="gap:12px;padding:24px 28px"><h2>Kaynaklar</h2><div class="chips scroll grow" style="align-content:flex-start">${o.items.map(i => html`<button key=${i.id} aria-pressed=${i.on} class=${i.on ? 'white' : ''} onClick=${() => obs('item', i.id, !i.on)}>${i.name}</button>`)}</div>
    ${o.health && html`<p class="mute small num">${[`${o.health.fps} kare/sn`, o.health.kbps !== null && `${o.health.kbps} kb/sn`, `%${String(o.health.dropped).replace('.', ',')} kayıp kare`, `Kayıt diskinde ${gb(o.health.free)} boş`].filter(Boolean).join(', ')}</p>`}</div>`;
}

export function StreamPage({ page }) {
  const { live, config, obs: o } = useStore('live', 'config', 'obs');
  const now = useNow(1000);
  const ready = o?.on && o.scenes;
  const facts = live.live ? [`${live.viewers} izleyici`, live.game, live.title].filter(Boolean) : [live.known ? 'Kanal yayında değil' : 'Yayın durumu bilinmiyor'];
  return html`<div class=${`studio-live ${ready ? '' : 'alone'}`}>
    ${ready ? html`<${Scenes} o=${o} /><div class="col" style="gap:20px"><${Watch} o=${o} page=${page.id} /><${Big} o=${o} now=${now} /></div>` : watchesKick({ config, live }) ? html`<${Watch} page=${page.id} />` : html`<${Offline} o=${o || { setup: true }} />`}
    <div class="tile talkbox" style="gap:14px"><h2>${config.streamPlatform === 'kick' ? 'Kick' : 'Twitch'} sohbeti</h2><p class="mute small cut">${facts.join(', ')}</p><${Chat} big /></div>
    ${ready && html`<${Items} o=${o} /><${Sounds} o=${o} />`}
  </div>`;
}
