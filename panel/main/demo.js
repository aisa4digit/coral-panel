'use strict';
// Yalnızca --demo ile kullanılan örnek veriler.
const HOUR = 3600000;
const GB = 1024 ** 3;

// Ekran görüntülerinde kullanılan çizim kapak
const COVER = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640"><defs><linearGradient id="a" x2="0" y2="1"><stop stop-color="#f3a15a"/><stop offset=".55" stop-color="#c2402c"/><stop offset="1" stop-color="#2a1030"/></linearGradient></defs><path fill="url(#a)" d="M0 0h640v640H0z"/><circle cx="400" cy="300" r="120" fill="#ffe3b0"/><path fill="#1b1230" d="M0 430q160-60 320 0t320 0v210H0z"/><path fill="#36204a" d="M120 420h260l-40 60H160z"/></svg>')}`;

function sample(now = Date.now()) {
  const hour = new Date(now);
  hour.setMinutes(0, 0, 0);
  const days = [4, 9, 2, 7, 11, 3, 1];
  return {
    system: { cpu: 12, temp: 41, memTotal: 7.5 * GB, memUsed: 2.9 * GB, docker: 0.6 * GB, panel: 0.7 * GB, browser: 0, diskFree: 422 * GB, diskTotal: 460 * GB, uptime: 93600, host: 'Coral' },
    weather: {
      temp: 11, feels: 9, sky: 'parçalı bulutlu', sunrise: hour.getTime() - 6 * HOUR, sunset: hour.getTime() + 4 * HOUR,
      hours: [12, 11, 9, 8, 8, 7].map((temp, i) => ({ at: hour.getTime() + (i + 1) * 2 * HOUR, temp, sky: ['bulutlu', 'açık', 'açık', 'bulutlu', 'yağmur', 'yağmur'][i] })),
    },
    services: {
      site: { name: 'example.com', up: true, status: 200, ms: 182 },
      list: [
        { id: 'nextcloud', name: 'Nextcloud', note: 'Dosyalar ve fotoğraflar', state: 'running', canRestart: false },
        { id: 'bot-1', name: 'Topluluk botu', note: 'Discord', state: 'running', canRestart: true },
        { id: 'bot-2', name: 'Bildirim botu', note: 'Discord', state: 'failed', canRestart: true },
      ],
    },
    github: {
      repos: [
        { name: 'example.com', last: 'Profil kartı yeniden çizildi', run: 'ok', runName: 'test', branch: 'main', runAt: now - HOUR, prs: 2, issues: 7 },
        { name: 'example-bot', last: 'Komut yanıtları kısaltıldı', run: 'failed', runName: 'test', branch: 'main', runAt: now - 840000, prs: 1, issues: 3 },
        { name: 'gorsel-arsivi', last: 'Kapak görselleri güncellendi', run: 'none', runName: '', branch: '', runAt: 0, prs: 0, issues: 0 },
      ],
      feed: [
        { kind: 'failed', title: 'test başarısız oldu', repo: 'example-bot', at: now - 840000 },
        { kind: 'pr', title: 'Profil kartı yeniden çizildi', repo: 'example.com', at: now - HOUR },
        { kind: 'commit', title: 'Kapak görselleri güncellendi', repo: 'gorsel-arsivi', at: now - 9 * HOUR },
        { kind: 'commit', title: 'Oturum süresi düzeltildi', repo: 'example.com', at: now - 26 * HOUR },
        { kind: 'issue', title: 'Mobil menü kapanmıyor', repo: 'example.com', at: now - 28 * HOUR },
        { kind: 'commit', title: 'Bağımlılıklar güncellendi', repo: 'example-bot', at: now - 50 * HOUR },
      ],
      week: days.map((count, i) => ({ at: now - (6 - i) * 24 * HOUR, count })),
      missing: [],
    },
    spotify: {
      title: 'Gece vapuru', artist: 'Örnek sanatçı', cover: 'ornek', color: '#69261c', playing: true, position: 98000, duration: 214000, at: now, volume: 62, device: 'Ana bilgisayar',
      devices: [{ id: 'a', name: 'Ana bilgisayar', active: true }, { id: 'b', name: 'Telefon', active: false }, { id: 'c', name: 'Hoparlör', active: false }],
    },
    art: { url: 'ornek', image: COVER },
    calendar: { events: [{ title: 'Diş randevusu', at: now + 9 * HOUR, allDay: false }, { title: 'example.com toplantısı', at: now + 33 * HOUR, allDay: false }, { title: 'Haftalık yayın', at: now + 60 * HOUR, allDay: false }] },
    chat: [['deniz_k', 'selam, ses çok net bugün'], ['mertt', 'bu haritayı ilk defa görüyorum'], ['lodos', 'oyun güncellemesi ne zaman?'], ['pikselci', 'şu köşeyi tekrar dene'], ['nehir', 'iyi yayınlar herkese'], ['tuna07', 'şarkının adı ne?'], ['kuzey', 'az kalsın oluyordu']].map(([user, text], i) => ({ id: String(i), user, text })),
    live: { known: true, live: false },
  };
}

module.exports = { sample };
