// All options of the cards and the lock screen. The main process validates values from here and the settings screen draws its fields from here.
const yes = (key, name, def = true, extra) => ({ key, name, type: 'bool', def, ...extra });
const amount = (key, name, def, min, max, unit = '', extra) => ({ key, name, type: 'int', def, min, max, unit, ...extra });
const pick = (key, name, def, choices, extra) => ({ key, name, type: 'pick', def, choices, ...extra });
const words = (key, name, max, hint = '', extra) => ({ key, name, type: 'text', def: '', max, hint, ...extra });
const hide = (key, name, source) => ({ key, name, type: 'hide', def: [], source });
const title = hint => words('title', 'Title', 30, hint);

export const CARD_OPTIONS = {
  clock: [yes('scene', 'Scenery'), yes('seconds', 'Seconds', false), yes('date', 'Date'), yes('now', 'Current weather'), yes('hours', 'Hourly forecast')],
  spotify: [pick('theme', 'Appearance', 'ambient', { ambient: 'Ambient', classic: 'Classic' }), yes('drift', 'Slowly drifting backdrop'), yes('cover', 'Album cover'), yes('buttons', 'Previous and next'), yes('seek', 'Song progress bar'), yes('devices', 'Device picker'), yes('volume', 'Volume')],
  github: [title('GitHub'), yes('failed', 'Failed builds'), yes('pr', 'Open PR'), yes('issue', 'Issue'), yes('commit', 'Commit'), hide('repos', 'Repositories', 'repos')],
  system: [title('Server'), yes('cpu', 'CPU'), yes('memory', 'Memory'), yes('temp', 'Temperature'), yes('disk', 'Disk'), yes('graph', 'CPU graph')],
  site: [title('Site name'), yes('site', 'Site response'), hide('services', 'Services', 'services')],
  chat: [title('Stream chat'), yes('big', 'Large text', false), yes('time', 'Stream time'), amount('count', 'Number of messages', 24, 3, 40)],
  calendar: [title('Calendar'), amount('count', 'Number of events', 8, 1, 12), yes('hour', 'Time'), yes('day', 'Day')],
  notes: [title('Notes'), yes('own', 'Separate note for this card', false), { key: 'text', type: 'long', def: '', max: 4000 }],
};

export const LOCK_OPTIONS = [
  pick('clock', 'Clock style', 'digital', { digital: 'Side by side', stacked: 'Stacked', analog: 'Analog' }, { group: 'Clock' }),
  amount('size', 'Size', 100, 50, 150, '%', { group: 'Clock' }),
  amount('weight', 'Weight', 500, 200, 800, '', { group: 'Clock', step: 100 }),
  pick('color', 'Color', 'gray', { gray: 'Gray', white: 'White', warm: 'Warm', accent: 'Accent' }, { group: 'Clock' }),
  pick('place', 'Position', 'center', { center: 'Center', top: 'Top', left: 'Left', corner: 'Bottom left' }, { group: 'Clock' }),
  yes('seconds', 'Seconds', false, { group: 'Clock' }),
  yes('drift', 'Move the clock every minute', false, { group: 'Clock' }),
  yes('date', 'Date', true, { group: 'Content' }),
  yes('weather', 'Weather', false, { group: 'Content' }),
  yes('event', 'Next event', false, { group: 'Content' }),
  yes('status', 'Battery, Wi-Fi and Bluetooth', true, { group: 'Content' }),
  words('note', 'Short text', 80, 'Hidden when empty', { group: 'Content' }),
  yes('song', 'Current song', true, { group: 'Music' }),
  yes('cover', 'Album cover', true, { group: 'Music' }),
  yes('controls', 'Playback buttons', true, { group: 'Music' }),
  pick('back', 'Background', 'black', { black: 'Black', scene: 'Scenery', panel: 'Panel background', cover: 'Album cover' }, { group: 'Background' }),
  amount('dim', 'Dimming', 45, 0, 90, '%', { group: 'Background' }),
  pick('open', 'Unlock animation', 'lift', { lift: 'Slide up', iris: 'Circle', curtain: 'Curtain', blinds: 'Blinds', zoom: 'Zoom', mist: 'Mist', fade: 'Fade', none: 'None' }, { group: 'Unlock' }),
  amount('pace', 'Animation length', 7, 3, 15, '', { group: 'Unlock', tenths: true }),
];

function accept(field, value) {
  if (field.type === 'bool') return typeof value === 'boolean' ? value : field.def;
  if (field.type === 'int') return Number.isFinite(value) ? Math.min(field.max, Math.max(field.min, Math.round(value))) : field.def;
  if (field.type === 'pick') return Object.hasOwn(field.choices, value) ? value : field.def;
  if (field.type === 'hide') return Array.isArray(value) ? [...new Set(value.filter(v => typeof v === 'string' && /^[\w.-]{1,100}$/.test(v)))].slice(0, 16) : field.def;
  if (typeof value !== 'string') return field.def;
  return (field.type === 'long' ? value : value.trim()).slice(0, field.max);
}

// Missing and invalid values are replaced with defaults.
export const readOptions = (spec, value) => Object.fromEntries(spec.map(f => [f.key, accept(f, value?.[f.key])]));

// Only values that differ from the defaults are stored in the file.
export function slimOptions(spec, value) {
  const full = readOptions(spec, value);
  return Object.fromEntries(spec.filter(f => JSON.stringify(full[f.key]) !== JSON.stringify(f.def)).map(f => [f.key, full[f.key]]));
}
