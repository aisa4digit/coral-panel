const { t } = require('./i18n');
'use strict';
// Sample data, used only with --demo.
const HOUR = 3600000;
const GB = 1024 ** 3;

// Drawn cover used in screenshots
const COVER = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640"><defs><linearGradient id="a" x2="0" y2="1"><stop stop-color="#f3a15a"/><stop offset=".55" stop-color="#c2402c"/><stop offset="1" stop-color="#2a1030"/></linearGradient></defs><path fill="url(#a)" d="M0 0h640v640H0z"/><circle cx="400" cy="300" r="120" fill="#ffe3b0"/><path fill="#1b1230" d="M0 430q160-60 320 0t320 0v210H0z"/><path fill="#36204a" d="M120 420h260l-40 60H160z"/></svg>')}`;

function sample(now = Date.now()) {
  const hour = new Date(now);
  hour.setMinutes(0, 0, 0);
  const days = [4, 9, 2, 7, 11, 3, 1];
  return {
    system: { cpu: 12, temp: 41, memTotal: 7.5 * GB, memUsed: 2.9 * GB, docker: 0.6 * GB, panel: 0.7 * GB, browser: 0, diskFree: 422 * GB, diskTotal: 460 * GB, uptime: 93600, host: 'Coral' },
    weather: {
      temp: 11, feels: 9, sky: 'partly cloudy', sunrise: hour.getTime() - 6 * HOUR, sunset: hour.getTime() + 4 * HOUR,
      hours: [12, 11, 9, 8, 8, 7].map((temp, i) => ({ at: hour.getTime() + (i + 1) * 2 * HOUR, temp, sky: ['cloudy', 'clear', 'clear', 'cloudy', 'rain', 'rain'][i] })),
    },
    services: {
      site: { name: 'example.com', up: true, status: 200, ms: 182 },
      list: [
        { id: 'nextcloud', name: 'Nextcloud', note: t('Files and photos'), state: 'running', canRestart: false },
        { id: 'bot-1', name: t('Community bot'), note: 'Discord', state: 'running', canRestart: true },
        { id: 'bot-2', name: t('Notification bot'), note: 'Discord', state: 'failed', canRestart: true },
      ],
    },
    github: {
      repos: [
        { name: 'example.com', last: t('Redesign the profile card'), run: 'ok', runName: 'test', branch: 'main', runAt: now - HOUR, prs: 2, issues: 7 },
        { name: 'example-bot', last: t('Shorten command replies'), run: 'failed', runName: 'test', branch: 'main', runAt: now - 840000, prs: 1, issues: 3 },
        { name: 'image-archive', last: t('Update cover images'), run: 'none', runName: '', branch: '', runAt: 0, prs: 0, issues: 0 },
      ],
      feed: [
        { kind: 'failed', title: 'test failed', repo: 'example-bot', at: now - 840000 },
        { kind: 'pr', title: t('Redesign the profile card'), repo: 'example.com', at: now - HOUR },
        { kind: 'commit', title: t('Update cover images'), repo: 'image-archive', at: now - 9 * HOUR },
        { kind: 'commit', title: t('Fix session timeout'), repo: 'example.com', at: now - 26 * HOUR },
        { kind: 'issue', title: t('Mobile menu does not close'), repo: 'example.com', at: now - 28 * HOUR },
        { kind: 'commit', title: t('Update dependencies'), repo: 'example-bot', at: now - 50 * HOUR },
      ],
      week: days.map((count, i) => ({ at: now - (6 - i) * 24 * HOUR, count })),
      missing: [],
    },
    spotify: {
      title: t('Night Ferry'), artist: t('Sample artist'), cover: 'sample', color: '#69261c', playing: true, position: 98000, duration: 214000, at: now, volume: 62, device: t('Main PC'),
      devices: [{ id: 'a', name: t('Main PC'), active: true }, { id: 'b', name: t('Phone'), active: false }, { id: 'c', name: t('Speaker'), active: false }],
    },
    art: { url: 'sample', image: COVER },
    calendar: { events: [{ title: t('Dentist appointment'), at: now + 9 * HOUR, allDay: false }, { title: 'example.com meeting', at: now + 33 * HOUR, allDay: false }, { title: t('Weekly stream'), at: now + 60 * HOUR, allDay: false }] },
    chat: [['deniz_k', 'hi, the sound is really clear today'], ['mertt', 'first time I see this map'], ['lodos', 'when is the next game update?'], ['pikselci', 'try that corner again'], ['nehir', 'have a great stream everyone'], ['tuna07', 'what is this song called?'], ['kuzey', 'that was so close']].map(([user, text], i) => ({ id: String(i), user, text })),
    live: { known: true, live: false },
  };
}

module.exports = { sample };
