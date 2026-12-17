// Kartların ve kilit ekranının bütün seçenekleri. Ana süreç değerleri buradan denetler, ayar ekranı alanları buradan çizer.
const yes = (key, name, def = true, extra) => ({ key, name, type: 'bool', def, ...extra });
const amount = (key, name, def, min, max, unit = '', extra) => ({ key, name, type: 'int', def, min, max, unit, ...extra });
const pick = (key, name, def, choices, extra) => ({ key, name, type: 'pick', def, choices, ...extra });
const words = (key, name, max, hint = '', extra) => ({ key, name, type: 'text', def: '', max, hint, ...extra });
const hide = (key, name, source) => ({ key, name, type: 'hide', def: [], source });
const title = hint => words('title', 'Başlık', 30, hint);

export const CARD_OPTIONS = {
  clock: [yes('scene', 'Manzara'), yes('seconds', 'Saniye', false), yes('date', 'Tarih'), yes('now', 'Şu anki hava'), yes('hours', 'Saatlik tahmin')],
  spotify: [pick('theme', 'Görünüm', 'ambient', { ambient: 'Ambiyans', classic: 'Klasik' }), yes('drift', 'Yavaşça akan zemin'), yes('cover', 'Albüm kapağı'), yes('buttons', 'Önceki ve sonraki'), yes('seek', 'Şarkı çubuğu'), yes('devices', 'Cihaz seçimi'), yes('volume', 'Ses')],
  github: [title('GitHub'), yes('failed', 'Başarısız derlemeler'), yes('pr', 'Açık PR'), yes('issue', 'Issue'), yes('commit', 'Commit'), hide('repos', 'Depolar', 'repos')],
  system: [title('Sunucu'), yes('cpu', 'İşlemci'), yes('memory', 'Bellek'), yes('temp', 'Sıcaklık'), yes('disk', 'Disk'), yes('graph', 'İşlemci çizgisi')],
  site: [title('Site adı'), yes('site', 'Site yanıtı'), hide('services', 'Servisler', 'services')],
  chat: [title('Yayın sohbeti'), yes('big', 'Büyük yazı', false), yes('time', 'Yayın süresi'), amount('count', 'Mesaj sayısı', 24, 3, 40)],
  calendar: [title('Takvim'), amount('count', 'Etkinlik sayısı', 8, 1, 12), yes('hour', 'Saat'), yes('day', 'Gün')],
  notes: [title('Notlar'), yes('own', 'Bu karta özel not', false), { key: 'text', type: 'long', def: '', max: 4000 }],
};

export const LOCK_OPTIONS = [
  pick('clock', 'Saat biçimi', 'digital', { digital: 'Yan yana', stacked: 'Alt alta', analog: 'Kollu' }, { group: 'Saat' }),
  amount('size', 'Boyut', 100, 50, 150, '%', { group: 'Saat' }),
  amount('weight', 'Kalınlık', 500, 200, 800, '', { group: 'Saat', step: 100 }),
  pick('color', 'Renk', 'gray', { gray: 'Gri', white: 'Beyaz', warm: 'Sıcak', accent: 'Vurgu' }, { group: 'Saat' }),
  pick('place', 'Konum', 'center', { center: 'Orta', top: 'Üst', left: 'Sol', corner: 'Sol alt' }, { group: 'Saat' }),
  yes('seconds', 'Saniye', false, { group: 'Saat' }),
  yes('drift', 'Saat dakikada bir yer değiştirsin', false, { group: 'Saat' }),
  yes('date', 'Tarih', true, { group: 'İçerik' }),
  yes('weather', 'Hava durumu', false, { group: 'İçerik' }),
  yes('event', 'Sıradaki etkinlik', false, { group: 'İçerik' }),
  yes('status', 'Pil, Wi-Fi ve Bluetooth', true, { group: 'İçerik' }),
  words('note', 'Kısa yazı', 80, 'Boşsa görünmez', { group: 'İçerik' }),
  yes('song', 'Çalan şarkı', true, { group: 'Müzik' }),
  yes('cover', 'Albüm kapağı', true, { group: 'Müzik' }),
  yes('controls', 'Oynatma düğmeleri', true, { group: 'Müzik' }),
  pick('back', 'Arka plan', 'black', { black: 'Siyah', scene: 'Manzara', panel: 'Panel arka planı', cover: 'Albüm kapağı' }, { group: 'Arka plan' }),
  amount('dim', 'Karartma', 45, 0, 90, '%', { group: 'Arka plan' }),
  pick('open', 'Açılış animasyonu', 'lift', { lift: 'Yukarı kay', iris: 'Daire', curtain: 'Perde', blinds: 'Jaluzi', zoom: 'Yakınlaş', mist: 'Sis', fade: 'Soluk', none: 'Yok' }, { group: 'Açılış' }),
  amount('pace', 'Animasyon süresi', 7, 3, 15, '', { group: 'Açılış', tenths: true }),
];

function accept(field, value) {
  if (field.type === 'bool') return typeof value === 'boolean' ? value : field.def;
  if (field.type === 'int') return Number.isFinite(value) ? Math.min(field.max, Math.max(field.min, Math.round(value))) : field.def;
  if (field.type === 'pick') return Object.hasOwn(field.choices, value) ? value : field.def;
  if (field.type === 'hide') return Array.isArray(value) ? [...new Set(value.filter(v => typeof v === 'string' && /^[\w.-]{1,100}$/.test(v)))].slice(0, 16) : field.def;
  if (typeof value !== 'string') return field.def;
  return (field.type === 'long' ? value : value.trim()).slice(0, field.max);
}

// Eksik ve geçersiz değerlerin yerine varsayılanlar gelir.
export const readOptions = (spec, value) => Object.fromEntries(spec.map(f => [f.key, accept(f, value?.[f.key])]));

// Dosyada yalnızca varsayılandan farklı olanlar saklanır.
export function slimOptions(spec, value) {
  const full = readOptions(spec, value);
  return Object.fromEntries(spec.filter(f => JSON.stringify(full[f.key]) !== JSON.stringify(f.def)).map(f => [f.key, full[f.key]]));
}
