import { html, useState, useEffect, useStore, useNow, call, save, set, gb, length, watchesKick, Slider, Icon, t } from './lib.js';
import { Pick } from './forms.js';
import { Site } from './site.js';
import { Chat } from './cards.js';

const openObs = () => set({ settingsTab: 'links', settingsLink: 'obs', goto: 'settings' });
const obs = (...args) => call('obs', ...args);

// Actions that cannot be undone need two presses. Without a second press within four seconds, they are cancelled.
function Sure({ ask, onClick, class: name = '', children, ...rest }) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return undefined;
    const timer = setTimeout(() => setAsking(false), 4000);
    return () => clearTimeout(timer);
  }, [asking]);
  return html`<button ...${rest} class=${asking ? 'white' : name} onClick=${() => { setAsking(!asking); if (asking) onClick(); }}>${asking ? ask : children}</button>`;
}

const STATES = { off: t('Cannot reach OBS'), setup: t('OBS is not connected') };

function Offline({ o }) {
  return html`<div class="tile grow" style="align-items:flex-start;justify-content:center;gap:16px;padding:48px 56px">
    <h1>${o.setup ? STATES.setup : o.error || STATES.off}</h1>
    <p class="mute" style="font-size:24px;max-width:760px">${o.setup ? t('Connect once to control scenes, sound, streaming and recording from here. Nothing is installed on your main PC. It uses the remote control built into OBS.') : t('Connects by itself when OBS opens on your main PC.')}</p>
    <button class=${o.setup ? 'on' : ''} style="margin-top:8px" onClick=${openObs}>${o.setup ? t('Connect OBS') : t('Connection settings')}</button></div>`;
}

function Scenes({ o }) {
  return html`<div class="tile" style="padding:22px;gap:12px"><h2 style="padding:4px 8px">${t('Scenes')}</h2>
    <div class="col grow scroll" style="gap:10px">${o.scenes.map(name => html`<button key=${name} aria-pressed=${name === o.scene} class=${`scene cut ${name === o.scene ? 'white' : ''}`} onClick=${() => obs('scene', name)}>${name}</button>`)}</div></div>`;
}

const PACES = { 0: t('Off'), 2: t('Occasional'), 0.1: t('Smooth') };

// Kick's player while live, otherwise an optional picture from OBS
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
  const note = kick ? t('From Kick, a few seconds behind') : slowed ? t('Drops to one every 2 seconds while live or recording') : every === 0.1 ? t('10 frames per second') : every ? t('One frame every {n} seconds', { n: every }) : '';
  return html`<div class="col grow" style="gap:12px"><div class="row" style="gap:10px;flex:none">${o && html`<${Pick} name=${t('Preview')} value=${String(every)} choices=${PACES} set=${v => save({ obsPreview: Number(v) })} />`}<span class="grow mute small cut">${note}</span>
      ${config.streamPlatform === 'kick' && html`<div class="chips"><button class=${config.kickView ? 'white' : ''} aria-pressed=${config.kickView} onClick=${() => save({ kickView: !config.kickView })}>${t('Kick while live')}</button></div>`}</div>
    <div class="watch" data-slot=${slot ? page : undefined}>${slot ? html`<${Site} page=${page} />`
    : error ? html`<div class="empty middle-text"><b>${t('Could not open the Kick picture')}</b><button onClick=${() => call('retryPage', 'kick')}>${t('Try again')}</button></div>`
      : kick ? html`<div class="empty middle-text"><b>${t('The stream is playing on the Coral screen')}</b></div>`
        : every && obsShot ? html`<img src=${obsShot} decoding="sync" alt=${t('{scene} scene', { scene: o.scene })} />`
          : html`<div class="empty middle-text"><h1>${o.scene}</h1><span class="mute">${every ? t('Waiting for the picture') : t('Preview is off and takes no power from your game')}</span></div>`}</div></div>`;
}

function Big({ o, now }) {
  const { stream, record, replay } = o;
  const taken = record.ms + (record.on && !record.paused ? now - record.at : 0);
  return html`<div class="outputs">
    <div class=${`output ${stream.on ? 'live' : ''}`}><div class="grow"><span>${stream.on ? t('You are live') : t('Stream is offline')}</span><b class="num">${length(stream.on ? now - stream.since : 0)}</b></div>
      <${Sure} ask=${t('Are you sure?')} class=${stream.on ? '' : 'on'} onClick=${() => obs('stream', !stream.on)}>${stream.on ? t('End stream') : t('Start stream')}<//></div>
    <div class=${`output ${record.on ? 'tape' : ''}`}><div class="grow"><span>${!record.on ? t('Not recording') : record.paused ? t('Recording paused') : html`<i class="dot"></i>${t('Recording')}`}</span><b class="num">${length(taken)}</b></div>
      ${record.on ? html`<button onClick=${() => obs('chapter')}>${t('Add marker')}</button><button onClick=${() => obs('pause', !record.paused)}>${record.paused ? t('Resume') : t('Pause')}</button><${Sure} ask=${t('Are you sure?')} onClick=${() => obs('record', false)}>${t('Finish')}<//>` : html`${replay && html`<button onClick=${() => obs('replay')}>${replay.on ? t('Save replay') : t('Keep replay')}</button>`}<button class="on" onClick=${() => obs('record', true)}>${t('Start recording')}</button>`}</div>
  </div>`;
}

function Sounds({ o }) {
  return html`<div class="tile" style="gap:8px;padding:24px 28px"><h2>${t('Audio')}</h2><div class="col grow scroll" style="padding-right:6px">${o.sounds.length ? o.sounds.map(s => html`<div key=${s.name} class=${`voice ${s.muted ? 'muted' : ''}`}>
    <button class=${`icon ${s.muted ? 'on' : ''}`} aria-pressed=${s.muted} aria-label=${`${s.muted ? t('Unmute') : t('Mute')} ${s.name}`} onClick=${() => obs('mute', s.name, !s.muted)}><${Icon} name=${s.muted ? 'silent' : 'sound'} /></button>
    <span class="cut">${s.name}</span><${Slider} label=${`${s.name} volume`} value=${s.volume} onInput=${v => obs('volume', s.name, v)} /><span class="num" style="text-align:right">${s.volume}%</span></div>`) : html`<div class="empty"><span class="mute">${t('This scene has no audio sources.')}</span></div>`}</div></div>`;
}

function Items({ o }) {
  return html`<div class="tile" style="gap:12px;padding:24px 28px"><h2>${t('Sources')}</h2><div class="chips scroll grow" style="align-content:flex-start">${o.items.map(i => html`<button key=${i.id} aria-pressed=${i.on} class=${i.on ? 'white' : ''} onClick=${() => obs('item', i.id, !i.on)}>${i.name}</button>`)}</div>
    ${o.health && html`<p class="mute small num">${[`${o.health.fps} fps`, o.health.kbps !== null && `${o.health.kbps} kb/s`, `${String(o.health.dropped)}% dropped frames`, `${gb(o.health.free)} free on the recording disk`].filter(Boolean).join(', ')}</p>`}</div>`;
}

export function StreamPage({ page }) {
  const { live, config, obs: o } = useStore('live', 'config', 'obs');
  const now = useNow(1000);
  const ready = o?.on && o.scenes;
  const facts = live.live ? [`${live.viewers} ${live.viewers === 1 ? 'viewer' : 'viewers'}`, live.game, live.title].filter(Boolean) : [live.known ? t('The channel is offline') : t('Live status is unknown')];
  return html`<div class=${`studio-live ${ready ? '' : 'alone'}`}>
    ${ready ? html`<${Scenes} o=${o} /><div class="col" style="gap:20px"><${Watch} o=${o} page=${page.id} /><${Big} o=${o} now=${now} /></div>` : watchesKick({ config, live }) ? html`<${Watch} page=${page.id} />` : html`<${Offline} o=${o || { setup: true }} />`}
    <div class="tile talkbox" style="gap:14px"><h2>${t('{platform} chat', { platform: config.streamPlatform === 'kick' ? 'Kick' : 'Twitch' })}</h2><p class="mute small cut">${facts.join(', ')}</p><${Chat} big /></div>
    ${ready && html`<${Items} o=${o} /><${Sounds} o=${o} />`}
  </div>`;
}
