import { html, useState, useEffect, useThrottled, Slider } from './lib.js';

// ---------- ayar alanları ----------
const Flip = ({ on, label, onClick }) => html`<button class=${`flip ${on ? 'yes' : ''}`} role="switch" aria-checked=${on} aria-label=${label} onClick=${onClick}><i></i></button>`;

function Words({ field, value, set }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const send = useThrottled(set);
  return html`<input aria-label=${field.name} maxlength=${field.max} placeholder=${field.hint} value=${text} onInput=${e => { setText(e.target.value); send(e.target.value); }} />`;
}

export const Pick = ({ name, value, choices, set }) => html`<div class="chips" role="radiogroup" aria-label=${name}>${Object.entries(choices).map(([key, label]) => html`<button key=${key} role="radio" aria-checked=${value === key} class=${value === key ? 'white' : ''} onClick=${() => set(key)}>${label}</button>`)}</div>`;

const amountText = (f, value) => (f.tenths ? `${(value / 10).toFixed(1).replace('.', ',')} sn` : f.times ? `${(value / 10).toFixed(1).replace('.', ',')}×` : f.unit === '%' ? `%${value}` : `${value}${f.unit}`);

// Tanımdaki her seçenek, türüne uygun denetimle çizilir. sources: gizlenebilir öğelerin listesi
export function Field({ field: f, value, set, sources }) {
  if (f.type === 'long') return null;
  if (f.type === 'bool') return html`<div class="opt"><span class="grow">${f.name}</span><${Flip} on=${value} label=${f.name} onClick=${() => set(!value)} /></div>`;
  if (f.type === 'int') return html`<div class="opt"><span class="grow">${f.name}</span><${Slider} label=${f.name} min=${f.min} max=${f.max} value=${value} onInput=${v => set(f.step ? Math.round(v / f.step) * f.step : v)} /><span class="num amount">${amountText(f, value)}</span></div>`;
  if (f.type === 'pick') return html`<div class="opt tall"><span>${f.name}</span><${Pick} name=${f.name} value=${value} choices=${f.choices} set=${set} /></div>`;
  if (f.type === 'text') return html`<div class="opt"><span class="grow">${f.name}</span><${Words} field=${f} value=${value} set=${set} /></div>`;
  const items = sources?.[f.source] || [];
  if (!items.length) return null;
  return html`<div class="opt tall"><span>${f.name}</span><div class="chips">${items.map(([id, name]) => {
    const shown = !value.includes(id);
    return html`<button key=${id} aria-pressed=${shown} class=${shown ? 'white' : ''} onClick=${() => set(shown ? [...value, id] : value.filter(v => v !== id))}>${name}</button>`;
  })}</div></div>`;
}
