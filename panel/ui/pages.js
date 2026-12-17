import { html, useState, useEffect, useRef, useStore, useNow, call, set, gb, ago, agoText, weekday, Icon, count, t } from './lib.js';
import { Site } from './site.js';
import { Card, GithubSetup, SERVICE } from './cards.js';
import { StreamPage } from './stream.js';
import { SettingsPage } from './settings.js';

function GridPage({ page, shown }) {
  if (!page.cards.length) {
    return html`<div class="tile" style="height:100%"><div class="empty" style="align-items:center"><b>${t('This page is empty')}</b><span class="mute">${t('You can add cards in Settings.')}</span><button style="margin-top:10px" onClick=${() => set({ settingsTab: 'pages', selectedPage: page.id, goto: 'settings' })}>${t('Edit the page')}</button></div></div>`;
  }
  return html`<div class="grid">${page.cards.map(card => html`<${Card} key=${card.id} card=${card} shown=${shown} />`)}</div>`;
}

// ---------- GitHub ----------
const RUNS = { ok: t('Passed'), failed: t('Failed'), running: t('Running'), none: t('No builds') };

function GithubPage() {
  const { github: g } = useStore('github');
  const now = useNow(60000);
  if (!g?.repos) return html`<div class="tile" style="height:100%"><${GithubSetup} data=${g} /></div>`;
  const failed = g.repos.filter(r => r.run === 'failed');
  const total = g.week.reduce((sum, d) => sum + d.count, 0);
  const most = Math.max(1, ...g.week.map(d => d.count));
  const title = failed.length > 1 ? t('{n} builds need your attention', { n: failed.length }) : failed.length ? t('One build needs your attention') : t('Your repositories are fine');
  return html`<div style="display:grid;grid-template-columns:minmax(0,1fr) 620px;gap:20px;height:100%">
    <div class="tile" style="padding:34px 38px"><div class="row" style="margin-bottom:20px"><h1 class="grow">${title}</h1>${g.error && html`<span class="soft">${t('Could not update')}</span>`}</div>
      <div class="col grow scroll">${g.repos.map(r => html`<div class="repo"><div style="min-width:0"><b class="cut" style="display:block">${r.name}</b><div class="mute cut">${r.last}</div></div><span class=${`badge ${r.run === 'failed' ? 'bad' : ''}`}>${RUNS[r.run]}</span><span><big class="num">${r.prs}</big> <span class="mute">${t('open PRs')}</span></span><span><big class="num">${r.issues}</big> <span class="mute">${t('issues')}</span></span></div>`)}</div>
      ${g.missing.length > 0 && html`<p class="soft" style="margin-top:14px">${t('Repositories that could not be read:')} ${g.missing.join(', ')}</p>`}
    </div>
    <div class="col" style="gap:20px">
      ${failed.slice(0, 2).map(r => html`<div style="background:var(--ac);color:var(--ac-text);border-radius:24px;padding:30px;flex:none"><h2 class="cut">${t('Failed:')} ${r.runName}</h2><p style="font-size:22px;font-weight:600;margin-top:10px">${t('{name} repository, {branch} branch, {time}.', { name: r.name, branch: r.branch, time: agoText(r.runAt, now) })}</p></div>`)}
      <div class="tile grow"><h2>${total ? t(total === 1 ? '{n} commit this week' : '{n} commits this week', { n: total }) : t('No commits this week')}</h2><div class="week">${g.week.map(d => html`<div><span class="num" style="font-size:24px">${d.count}</span><i class=${d.count === most ? 'top' : ''} style=${{ height: `${Math.max(4, (d.count / most) * 330)}px` }}></i><span class="mute">${weekday(d.at)}</span></div>`)}</div></div>
    </div>
  </div>`;
}

// ---------- browser ----------
function BrowserPage({ page }) {
  const { browser: b, config } = useStore('browser', 'config');
  const [text, setText] = useState('');
  const [editing, setEditing] = useState(false);
  const input = useRef(null);
  useEffect(() => { if (!editing) setText(b.url); }, [b.url, editing]);
  const go = value => { if (!value.trim()) return; setEditing(false); input.current?.blur(); call('browse', value); };
  return html`<div class="tile" style="height:100%;padding:14px;gap:12px">
    ${b.open && html`<div class="row" style="gap:8px;flex:none">${b.tabs.map(tab => html`<div key=${tab.id} class=${`btab ${tab.active ? 'now' : ''}`}><button class="grow cut" style="text-align:left;padding:0 0 0 20px" aria-pressed=${tab.active} onClick=${() => call('browserTab', tab.id)}>${tab.title}</button><button class="icon" aria-label=${t('Close tab {name}', { name: tab.title })} onClick=${() => call('browserCloseTab', tab.id)}><${Icon} name="close" size=${20} /></button></div>`)}<button class="icon" aria-label=${t('New tab')} onClick=${() => call('browse', 'https://duckduckgo.com/', true)}><${Icon} name="plus" /></button></div>`}
    <div class="row" style="gap:8px;flex:none">
      <button class="icon" aria-label=${t('Back')} disabled=${!b.back} onClick=${() => call('browserGo', 'back')}><${Icon} name="back" /></button>
      <button class="icon" aria-label=${t('Forward')} disabled=${!b.forward} onClick=${() => call('browserGo', 'forward')}><${Icon} name="forward" /></button>
      <button class="icon" aria-label=${t('Reload')} disabled=${!b.open} onClick=${() => call('browserGo', 'reload')}><${Icon} name="reload" /></button>
      <input ref=${input} aria-label=${t('Address or search')} placeholder=${t('Type an address or search')} spellcheck="false" value=${text} onFocus=${e => { setEditing(true); e.target.select(); }} onBlur=${() => setEditing(false)} onInput=${e => setText(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter') go(text); }} />
      <button class="on" onMouseDown=${e => e.preventDefault()} onClick=${() => go(text)}>${t('Go')}</button>
    </div>
    <div class="slot" data-slot=${b.open && !b.error ? 'browser' : undefined}>
      ${b.error ? html`<h2>${b.error}</h2><button onClick=${() => call('browserGo', 'reload')}>${t('Try again')}</button>`
    : b.open ? html`<${Site} page=${page.id} />`
      : html`<h1 style="font-size:64px">${t('Where to?')}</h1><p class="mute" style="font-size:22px">${t('The browser is closed and uses no memory. Choosing a site opens it.')}</p><div class="favs">${config.favorites.map(f => html`<button class="cut" onClick=${() => go(f)}>${f.replace(/^https?:\/\//, '')}</button>`)}</div>`}
    </div>
  </div>`;
}

function WebPage({ page }) {
  const { browser } = useStore('browser');
  const error = browser.pageErrors[page.id];
  return html`<div class="slot" style="height:100%;background:var(--panel)" data-slot=${error ? undefined : page.id}>${error ? html`<h2>${error}</h2><button onClick=${() => call('retryPage', page.id)}>${t('Try again')}</button>` : html`<${Site} page=${page.id} />`}</div>`;
}

// ---------- server ----------
function ServerPage() {
  const { system: s, services } = useStore('system', 'services');
  const [asking, setAsking] = useState('');
  const rows = [];
  if (s?.memTotal) {
    const rest = Math.max(0, s.memUsed - s.docker - s.panel - s.browser);
    rows.push([t('Available'), s.memTotal - s.memUsed, '#d8d8dd', '#0b0b0c'], [t('Containers'), s.docker, '#0b0b0c', '#f6f6f8'], ['Panel', s.panel, 'var(--ac)', 'var(--ac-text)'], [t('Browser'), s.browser, '#a6a6ad', '#0b0b0c'], [t('System and other'), rest, '#55555c', '#ffffff']);
  }
  const restart = id => {
    if (asking !== id) { setAsking(id); setTimeout(() => setAsking(a => (a === id ? '' : a)), 4000); return; }
    setAsking('');
    call('restartService', id);
  };
  return html`<div style="display:grid;grid-template-columns:560px minmax(0,1fr);gap:20px;height:100%">
    <div class="tile" style="background:var(--ink);color:var(--bg);padding:36px">
      ${s?.memTotal ? html`<h1>${t('{free} of memory free', { free: gb(s.memTotal - s.memUsed) })}</h1><p style="font-size:22px;color:#5c5c63;margin-top:12px">${t('Total {total}. {host} has been up for {time}.', { total: gb(s.memTotal), host: s.host, time: Math.floor(s.uptime / 86400) ? count(Math.floor(s.uptime / 86400), 'day') : count(Math.max(1, Math.floor(s.uptime / 3600)), 'hour') })}</p>
        <div class="col grow" style="gap:6px;margin-top:28px;border-radius:16px;overflow:hidden">${rows.filter(r => r[1] > 0).map(([n, v, bg, fg]) => html`<div class="mem" style=${{ flex: `${Math.max(1, Math.round(v / 1e7))} 0 52px`, background: bg, color: fg }}><span>${n}</span><span class="num">${gb(v)}</span></div>`)}</div>` : html`<h1>${t('Reading memory')}</h1>`}
    </div>
    <div class="tile" style="padding:34px 38px"><h2 style="font-size:36px;margin-bottom:18px">${t('Services')}</h2>
      <div class="col grow scroll">${services?.list?.length ? services.list.map(v => html`<div class="service"><div style="min-width:0"><b class="cut" style="display:block">${v.name}</b><span class="mute">${v.note}</span></div><span class=${v.state === 'running' ? '' : v.state === 'failed' ? 'soft' : 'mute'}>${SERVICE[v.state]}</span>${v.canRestart ? html`<button class=${asking === v.id ? 'on' : ''} style="padding:0 10px" onClick=${() => restart(v.id)}>${asking === v.id ? t('Are you sure?') : t('Restart')}</button>` : html`<span></span>`}</div>`) : html`<div class="empty"><b>${t('No services added')}</b><span class="mute">${t('You can add services in Settings.')}</span></div>`}</div>
    </div>
  </div>`;
}

const PAGES = { grid: GridPage, github: GithubPage, stream: StreamPage, browser: BrowserPage, web: WebPage, server: ServerPage, settings: SettingsPage };
export const Page = ({ page, shown }) => html`<${PAGES[page.type]} page=${page} shown=${shown} />`;
