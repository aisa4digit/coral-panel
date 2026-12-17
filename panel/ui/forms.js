import { html, useState, useEffect, useRef, useThrottled, Slider, t } from './lib.js';

// ---------- option fields ----------
const Flip = ({ on, label, onClick }) => html`<button class=${`flip ${on ? 'yes' : ''}`} role="switch" aria-checked=${on} aria-label=${label} onClick=${onClick}><i></i></button>`;

function Words({ field, value, set }) {
  const [text, setText] = useState(value);
  const input = useRef(null);
  // While typing, the saved (trimmed) value coming back must not overwrite what is in the box.
  useEffect(() => { if (document.activeElement !== input.current) setText(value); }, [value]);
  const send = useThrottled(set);
  return html`<input ref=${input} aria-label=${t(field.name)} maxlength=${field.max} placeholder=${field.hint && t(field.hint)} value=${text} onInput=${e => { setText(e.target.value); send(e.target.value); }} />`;
}

export const Pick = ({ name, value, choices, set }) => html`<div class="chips" role="radiogroup" aria-label=${name}>${Object.entries(choices).map(([key, label]) => html`<button key=${key} role="radio" aria-checked=${value === key} class=${value === key ? 'white' : ''} onClick=${() => set(key)}>${t(label)}</button>`)}</div>`;

const amountText = (f, value) => (f.tenths ? `${(value / 10).toFixed(1)} s` : f.times ? `${(value / 10).toFixed(1)}×` : f.unit === '%' ? `${value}%` : `${value}${f.unit}`);

// Each option in the definition is drawn with a matching control. sources: the list of items that can be hidden
export function Field({ field: f, value, set, sources }) {
  if (f.type === 'long') return null;
  if (f.type === 'bool') return html`<div class="opt"><span class="grow">${t(f.name)}</span><${Flip} on=${value} label=${t(f.name)} onClick=${() => set(!value)} /></div>`;
  if (f.type === 'int') return html`<div class="opt"><span class="grow">${t(f.name)}</span><${Slider} label=${t(f.name)} min=${f.min} max=${f.max} value=${value} onInput=${v => set(f.step ? Math.round(v / f.step) * f.step : v)} /><span class="num amount">${amountText(f, value)}</span></div>`;
  if (f.type === 'pick') return html`<div class="opt tall"><span>${t(f.name)}</span><${Pick} name=${t(f.name)} value=${value} choices=${f.choices} set=${set} /></div>`;
  if (f.type === 'text') return html`<div class="opt"><span class="grow">${t(f.name)}</span><${Words} field=${f} value=${value} set=${set} /></div>`;
  const items = sources?.[f.source] || [];
  if (!items.length) return null;
  return html`<div class="opt tall"><span>${t(f.name)}</span><div class="chips">${items.map(([id, name]) => {
    const shown = !value.includes(id);
    return html`<button key=${id} aria-pressed=${shown} class=${shown ? 'white' : ''} onClick=${() => set(shown ? [...value, id] : value.filter(v => v !== id))}>${name}</button>`;
  })}</div></div>`;
}
