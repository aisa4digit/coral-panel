import { html, useState, useEffect, useRef, useStore, store } from './lib.js';

const SPECIAL = { Enter: 'Enter', Backspace: 'Backspace', Delete: 'Delete', Tab: 'Tab', Escape: 'Escape', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown' };

// Coral'da açık olan sitenin görüntüsünü gösterir, tıklamaları ve yazıyı ona iletir.
function RemoteSite({ active }) {
  const [image, setImage] = useState('');
  const box = useRef(null);
  useEffect(() => {
    if (!active) return undefined;
    let stopped = false;
    (async () => {
      while (!stopped) {
        const result = await window.panel.call('viewShot');
        if (stopped) return;
        if (result.ok && result.value) setImage(result.value);
        await new Promise(done => setTimeout(done, 180));
      }
    })();
    return () => { stopped = true; };
  }, [active]);
  const at = e => { const r = box.current.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };
  const send = event => window.panel.call('viewInput', event);
  const press = e => {
    box.current.focus();
    send({ type: 'click', ...at(e), button: e.button === 2 ? 'right' : 'left', count: e.detail });
  };
  const scroll = e => {
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.stopPropagation();
    send({ type: 'wheel', ...at(e), dx: 0, dy: e.deltaY });
  };
  const key = e => {
    const held = e.ctrlKey || e.metaKey;
    const command = held && !e.altKey && /^[acxz]$/i.test(e.key);
    // Türkçe klavyede @ ve € gibi karakterler Ctrl+Alt (AltGr) ile yazılır.
    const typed = e.key.length === 1 && (!held || e.altKey);
    if (typed) send({ type: 'text', text: e.key });
    else if (SPECIAL[e.key] || command) send({ type: 'key', key: SPECIAL[e.key] || e.key.toUpperCase(), shift: e.shiftKey, control: held, alt: e.altKey });
    else return;
    e.preventDefault();
  };
  const paste = e => { e.preventDefault(); send({ type: 'text', text: e.clipboardData.getData('text/plain') }); };
  return html`<div ref=${box} class="far" tabindex="0" data-keys aria-label="Coral'da açık site" onMouseDown=${press} onContextMenu=${e => e.preventDefault()} onWheel=${scroll} onKeyDown=${key} onPaste=${paste}>
    ${image ? html`<img src=${image} alt="" draggable=${false} />` : html`<span class="mute">Coral'dan görüntü bekleniyor</span>`}</div>`;
}

// Açık site ayrı bir katmandır. Kayarken ve menü açıkken yerine son görüntüsü geçer.
export function Site({ page }) {
  const { frozen, remote, page: current } = useStore('frozen', 'page');
  if (remote) return html`<${RemoteSite} active=${current === page} />`;
  return frozen?.page === page ? html`<img class="still" src=${frozen.image} alt="" />` : html`<span class="mute">Yükleniyor</span>`;
}

export const currentPage = () => store.state.config.pages.find(p => p.id === store.state.page);
