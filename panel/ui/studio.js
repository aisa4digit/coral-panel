import { html, useState, useRef, useStore, save, set, toast, Icon, t } from './lib.js';
import { CARD_NAMES } from './cards.js';
import { Field, Pick } from './forms.js';
import { COLS, ROWS, arrange, freeSpot } from './layout.js';
import { CARD_OPTIONS, readOptions } from './options.mjs';

const newId = prefix => `${prefix}-${Date.now().toString(36)}`;

// ---------- page layout ----------
const box = c => ({ left: `${(c.x / COLS) * 100}%`, top: `${(c.y / ROWS) * 100}%`, width: `${(c.w / COLS) * 100}%`, height: `${(c.h / ROWS) * 100}%` });

// A dragged card follows the finger exactly and cards in the way slide to make room. If it is pulled back, they all return.
function Board({ page, change, selected, choose }) {
  const board = useRef(null);
  const [drag, setDrag] = useState(null);

  const start = (event, card, mode) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    choose(card.id);
    setDrag({ mode, from: card, card, cards: page.cards, x: event.clientX, y: event.clientY, dx: 0, dy: 0 });
  };
  const move = event => {
    if (!drag) return;
    const r = board.current.getBoundingClientRect();
    const dx = ((event.clientX - drag.x) / r.width) * COLS;
    const dy = ((event.clientY - drag.y) / r.height) * ROWS;
    const f = drag.from;
    const card = drag.mode === 'move'
      ? { ...f, x: Math.max(0, Math.min(COLS - f.w, f.x + Math.round(dx))), y: Math.max(0, Math.min(ROWS - f.h, f.y + Math.round(dy))) }
      : { ...f, w: Math.max(2, Math.min(COLS - f.x, f.w + Math.round(dx))), h: Math.max(2, Math.min(ROWS - f.y, f.h + Math.round(dy))) };
    const same = ['x', 'y', 'w', 'h'].every(k => card[k] === drag.card[k]);
    // At a position where no room can be made, the last valid layout stays.
    const cards = same ? drag.cards : arrange(page.cards, card);
    setDrag({ ...drag, dx, dy, card, cards: cards || drag.cards });
  };
  const end = () => {
    if (!drag) return;
    setDrag(null);
    if (drag.cards !== page.cards) change(drag.cards);
  };
  const add = type => {
    const spot = freeSpot(page.cards);
    if (!spot) { toast(t('No room. Shrink or remove a card first.')); return; }
    const id = newId('card');
    change([...page.cards, { id, types: [type], ...spot }]);
    choose(id);
  };

  const shown = drag ? drag.cards : page.cards;
  return html`
    <div class="board" ref=${board} onPointerDown=${() => choose('')}>
      ${drag && html`<div class="landing" style=${box(shown.find(c => c.id === drag.from.id))}><div></div></div>`}
      ${shown.map(c => {
    const held = drag?.from.id === c.id;
    const f = held ? drag.from : c;
    const place = !held ? c : drag.mode === 'move' ? { ...f, x: Math.max(0, Math.min(COLS - f.w, f.x + drag.dx)), y: Math.max(0, Math.min(ROWS - f.h, f.y + drag.dy)) }
      : { ...f, w: Math.max(2, Math.min(COLS - f.x, f.w + drag.dx)), h: Math.max(2, Math.min(ROWS - f.y, f.h + drag.dy)) };
    const original = page.cards.find(o => o.id === c.id);
    return html`<div key=${c.id} class=${`block ${c.id === selected ? 'now' : ''} ${held ? 'held' : ''}`} style=${box(place)}>
        <div onPointerDown=${e => start(e, original, 'move')} onPointerMove=${move} onPointerUp=${end} onPointerCancel=${() => setDrag(null)}>${c.types.map((type, i) => html`<div class=${`cut ${i ? 'also' : ''}`}>${c.options?.[type]?.title || CARD_NAMES[type]}</div>`)}
          <span class="grip" onPointerDown=${e => start(e, original, 'size')} onPointerMove=${e => { e.stopPropagation(); move(e); }} onPointerUp=${e => { e.stopPropagation(); end(); }} onPointerCancel=${() => setDrag(null)}></span></div></div>`;
  })}</div>
    <p class="mute small">${t('Drag a card and the others make room. Click to edit it, or pick a new card below.')}</p>
    <div class="chips">${Object.entries(CARD_NAMES).map(([type, name]) => html`<button onClick=${() => add(type)}>${name}</button>`)}</div>`;
}

// ---------- details of the selected card ----------
const LOOKS = { glass: t('Glass'), solid: t('Solid'), outline: t('Outline'), clear: t('Transparent') };
const SCALE = { name: t('Text size'), type: 'int', min: 70, max: 140, unit: '%' };
const ROTATE = { name: t('Rotate by itself'), type: 'int', min: 0, max: 120, unit: ' s' };

function CardEditor({ page, card, change, close }) {
  const { config, selectedType } = useStore('config', 'selectedType');
  const type = card.types.includes(selectedType) ? selectedType : card.types[0];
  const patch = next => change(page.cards.map(c => (c.id === card.id ? { ...c, ...next } : c)));
  const move = (index, step) => {
    const types = [...card.types];
    [types[index], types[index + step]] = [types[index + step], types[index]];
    patch({ types });
  };
  const place = next => {
    const cards = arrange(page.cards, { ...card, ...next });
    if (cards) change(cards); else toast(t('There is no room there'));
  };
  const copy = () => {
    const spot = freeSpot(page.cards);
    if (!spot) { toast(t('No room for a copy')); return; }
    const id = newId('card');
    change([...page.cards, { ...structuredClone(card), id, ...spot }]);
    set({ selectedCard: id });
  };
  const sources = { repos: config.repos.map(r => r.split('/')[1]).map(r => [r, r]), services: config.services.map(s => [s.id, s.name]) };
  const values = readOptions(CARD_OPTIONS[type], card.options?.[type]);
  const write = (key, value) => patch({ options: { ...card.options, [type]: { ...card.options?.[type], [key]: value } } });
  const step = (name, key, low, high) => html`<div class="steps"><span class="mute">${name}</span><button class="icon" aria-label=${`Decrease ${name}`} disabled=${card[key] <= low} onClick=${() => place({ [key]: card[key] - 1 })}><${Icon} name="minus" size=${20} /></button><b class="num">${card[key]}</b><button class="icon" aria-label=${`Increase ${name}`} disabled=${card[key] >= high} onClick=${() => place({ [key]: card[key] + 1 })}><${Icon} name="plus" size=${20} /></button></div>`;
  const left = Object.keys(CARD_NAMES).filter(kind => !card.types.includes(kind));
  const many = card.types.length > 1;
  return html`<div class="row"><h2 class="grow cut">${t('Edit card')}</h2><button class="icon" aria-label=${t('Close editing')} onClick=${close}><${Icon} name="close" /></button></div>
    <div class="col grow scroll editor">
      <h3>${t('Inner cards')}</h3>
      <p class="mute small">${t('With more than one, scroll over the card to move through them. Select one to see its options.')}</p>
      ${card.types.map((kind, i) => html`<div key=${kind} class=${`inner ${kind === type ? 'now' : ''}`}><button class="clear grow cut" aria-pressed=${kind === type} onClick=${() => set({ selectedType: kind })}>${CARD_NAMES[kind]}</button>
        ${many && html`<button class="icon clear" aria-label=${t('Move {name} forward', { name: CARD_NAMES[kind] })} disabled=${i === 0} onClick=${() => move(i, -1)}><${Icon} name="up" size=${20} /></button><button class="icon clear" aria-label=${t('Move {name} back', { name: CARD_NAMES[kind] })} disabled=${i === card.types.length - 1} onClick=${() => move(i, 1)}><${Icon} name="down" size=${20} /></button><button class="icon clear" aria-label=${t('Remove {name}', { name: CARD_NAMES[kind] })} onClick=${() => patch({ types: card.types.filter(x => x !== kind) })}><${Icon} name="close" size=${18} /></button>`}</div>`)}
      ${left.length > 0 && html`<div class="chips add">${left.map(kind => html`<button aria-label=${t('Add inner card {name}', { name: CARD_NAMES[kind] })} onClick=${() => { patch({ types: [...card.types, kind] }); set({ selectedType: kind }); }}><${Icon} name="plus" size=${16} />${CARD_NAMES[kind]}</button>`)}</div>`}
      <h3>${CARD_NAMES[type]} content</h3>
      <div key=${`${card.id}-${type}`}>${CARD_OPTIONS[type].map(f => html`<${Field} key=${f.key} field=${f} value=${values[f.key]} set=${v => write(f.key, v)} sources=${sources} />`)}</div>
      <h3>${t('Card style')}</h3>
      <div class="opt tall"><span>${t('Surface')}</span><${Pick} name=${t('Surface')} value=${card.look || 'glass'} choices=${LOOKS} set=${look => patch({ look })} /></div>
      <${Field} field=${SCALE} value=${card.scale || 100} set=${scale => patch({ scale })} />
      ${many && html`<${Field} field=${ROTATE} value=${card.rotate || 0} set=${rotate => patch({ rotate })} />`}
      <h3>${t('Place and size')}</h3>
      <div class="place">${step(t('Width'), 'w', 2, COLS - card.x)}${step(t('Height'), 'h', 2, ROWS - card.y)}${step(t('From left'), 'x', 0, COLS - card.w)}${step(t('From top'), 'y', 0, ROWS - card.h)}</div>
    </div>
    <div class="row" style="gap:10px"><button class="grow" onClick=${copy}>${t('Duplicate')}</button><button class="grow" onClick=${() => { change(page.cards.filter(c => c.id !== card.id)); close(); }}>${t('Remove card')}</button></div>`;
}

// ---------- pages ----------
export function Pages() {
  const { config, selectedPage, selectedCard } = useStore('config', 'selectedPage', 'selectedCard');
  const [address, setAddress] = useState('');
  const [asking, setAsking] = useState('');
  const pages = config.pages;
  const page = pages.find(p => p.id === selectedPage) || pages[0];
  const card = page.type === 'grid' && page.cards.find(c => c.id === selectedCard);
  const index = pages.indexOf(page);
  const choose = id => set({ selectedCard: id });
  const open = id => set({ selectedPage: id, selectedCard: '' });
  const write = next => save({ pages: next });
  const change = patch => write(pages.map(p => (p.id === page.id ? { ...p, ...patch } : p)));
  const move = step => {
    const next = [...pages];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    write(next);
  };
  const add = item => {
    if (pages.length >= 14) { toast(t('There can be at most 14 pages')); return; }
    const at = pages.findIndex(p => p.type === 'settings');
    const entry = { id: newId('page'), hidden: false, url: '', cards: [], ...item };
    write([...pages.slice(0, at), entry, ...pages.slice(at)]);
    open(entry.id);
  };
  const addWeb = () => {
    const url = address.trim();
    if (!/^(https?:\/\/)?[^\s/.]+(\.[^\s/.]+)+(\/\S*)?$/i.test(url) && !/^(https?:\/\/)?(localhost|[\d.]+)(:\d+)?(\/\S*)?$/i.test(url)) { toast(t('Enter a valid address, for example example.com')); return; }
    add({ type: 'web', url, name: url.replace(/^https?:\/\/(www\.)?/i, '').split('/')[0].slice(0, 24) });
    setAddress('');
  };
  const remove = () => {
    if (asking !== page.id) { setAsking(page.id); setTimeout(() => setAsking(a => (a === page.id ? '' : a)), 4000); return; }
    setAsking('');
    write(pages.filter(p => p.id !== page.id));
  };
  const removable = (page.type === 'web' || page.type === 'grid') && page.id !== 'home';
  return html`<div class="studio">
    <div class="tile" style="gap:8px;padding:24px 20px"><h2 style="margin:0 10px 10px">${t('Pages')}</h2>
      <div class="col grow scroll" style="gap:6px">${pages.map(p => html`<button key=${p.id} class=${`pagerow cut ${p.id === page.id ? 'white' : 'clear'} ${p.hidden ? 'away' : ''}`} aria-pressed=${p.id === page.id} onClick=${() => open(p.id)}>${t(p.name)}</button>`)}</div>
      <label for="new-url" class="small" style="margin:10px 10px 0">${t('Add a website')}</label>
      <div class="row" style="gap:8px"><input id="new-url" placeholder="example.com" spellcheck="false" value=${address} onInput=${e => setAddress(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter') addWeb(); }} /><button class="icon on" aria-label=${t('Add the site as a page')} onClick=${addWeb}><${Icon} name="plus" /></button></div>
      <button onClick=${() => add({ type: 'grid', name: t('New page') })}>${t('Add a card page')}</button>
    </div>
    <div class="tile" style="gap:14px"><div class="row" style="gap:8px;flex:none"><input key=${page.id} class="grow" aria-label=${t('Page name')} maxlength="24" style="font-size:24px;font-weight:600" value=${page.name} onChange=${e => (e.target.value.trim() ? change({ name: e.target.value }) : (e.target.value = page.name))} />
        <button class="icon" aria-label=${t('Move page earlier')} disabled=${index === 0} onClick=${() => move(-1)}><${Icon} name="up" /></button><button class="icon" aria-label=${t('Move page later')} disabled=${index === pages.length - 1} onClick=${() => move(1)}><${Icon} name="down" /></button>
        ${page.type !== 'settings' && html`<button onClick=${() => change({ hidden: !page.hidden })}>${page.hidden ? t('Show') : t('Hide')}</button>`}${removable && html`<button class=${asking === page.id ? 'on' : ''} onClick=${remove}>${asking === page.id ? t('Sure?') : t('Delete')}</button>`}</div>
      ${page.type === 'grid' ? html`<${Board} key=${page.id} page=${page} change=${cards => change({ cards })} selected=${selectedCard} choose=${choose} />`
    : page.type === 'web' ? html`<label class="col" style="gap:8px">${t('Address')}<input key=${page.url} value=${page.url} spellcheck="false" onChange=${e => change({ url: e.target.value })} /></label>`
      : html`<div class="empty"><b>${t('The layout of this page is fixed')}</b><span class="mute">${t('You can change its name and order.')}</span></div>`}
    </div>
    <div class="tile" style="gap:14px;padding:24px">${card ? html`<${CardEditor} key=${card.id} page=${page} card=${card} change=${cards => change({ cards })} close=${() => choose('')} />`
    : html`<div class="empty"><b>${t('No card selected')}</b><span class="mute">${t('Click a card in the layout. Inner cards, content, surface and size are changed here. Right-clicking a card on the panel also opens this.')}</span></div>`}</div></div>`;
}
