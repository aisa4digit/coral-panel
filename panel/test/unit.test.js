'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Config, Secrets, clean, webUrl, DEFAULTS } = require('../main/config');
const { splitTerse, parseVolume, parseNetworks, parseDevices, parseOutput } = require('../main/control');

test('display name is parsed', () => {
  assert.equal(parseOutput('eDP-1 "AU Optronics 0x4999 (eDP-1)"\n  Make: AU\n  Enabled: yes\n'), 'eDP-1');
  assert.equal(parseOutput(null), '');
});
const { parseWeather, parseMeminfo, parseCalendar } = require('../main/sources/basic');
const { buildGithub, parseIrc, Spotify } = require('../main/sources/accounts');

const { applyEvent, parseLive, parseCredentials, slugOf } = require('../main/sources/kick');

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'panel-unit-'));

test('default settings pass validation unchanged', () => assert.deepEqual(clean(DEFAULTS), DEFAULTS));

test('broken settings fall back to safe values', () => {
  for (const value of [null, 5, [], { pages: 'x' }, { accent: 'red;}', cursorSeconds: NaN }]) assert.equal(clean(value).accent, '#ec2913');
  const c = clean({ pages: [{ id: 'a', type: 'web', url: 'javascript:alert(1)' }, { id: '__proto__', type: 'grid' }, { id: 's', type: 'settings', hidden: true }], brightness: 900, repos: ['a/b', '../x', 'a/b/c'] });
  assert.equal(c.pages.filter(p => p.type === 'web').length, 0);
  assert.equal(c.pages.find(p => p.type === 'settings').hidden, false);
  assert.ok(c.pages.some(p => p.type !== 'settings' && !p.hidden));
  assert.equal(c.brightness, 100);
  assert.deepEqual(c.repos, ['a/b']);
});

test('service unit cannot be written as an option', () => {
  const s = target => clean({ services: [{ id: 'a', name: 'A', kind: 'unit', target }] }).services.length;
  assert.equal(s('example-bot.service'), 1);
  assert.equal(s('--now'), 0);
  assert.equal(s('a b;reboot'), 0);
});

test('adresler', () => {
  assert.equal(webUrl('example.com'), 'https://example.com/');
  assert.equal(webUrl('file:///etc/passwd'), '');
  assert.equal(webUrl('webcal://sample.com/a.ics'), 'https://sample.com/a.ics');
});

test('backup is used when the settings file is broken', () => {
  const dir = temp();
  const config = new Config(dir);
  config.update({ accent: '#123456' });
  config.update({ accent: '#abcdef' });
  fs.writeFileSync(path.join(dir, 'config.json'), '{half');
  assert.equal(new Config(dir).data.accent, '#123456');
});

test('secrets are stored and deleted', () => {
  const dir = temp();
  const s = new Secrets(dir);
  s.set('githubToken', ' abc ');
  assert.equal(new Secrets(dir).get('githubToken'), 'abc');
  s.set('githubToken', '');
  assert.equal(new Secrets(dir).get('githubToken'), '');
  assert.throws(() => s.set('other', 'x'));
});

test('output of system commands', () => {
  assert.deepEqual(splitTerse('*:Home\\: 5G:70:WPA2'), ['*', 'Home: 5G', '70', 'WPA2']);
  assert.deepEqual(parseVolume('Volume: 0.45 [MUTED]\n'), { volume: 45, muted: true });
  assert.equal(parseVolume(null).volume, null);
  assert.deepEqual(parseNetworks(' :Home:40:WPA2\n*:Home:60:WPA2\n ::90:\n :Cafe:80:\n').map(n => [n.ssid, n.active, n.secure]), [['Home', true, true], ['Cafe', false, false]]);
  assert.deepEqual(parseDevices('Device AA:BB:CC:DD:EE:FF Headphones Pro\nbroken'), [{ mac: 'AA:BB:CC:DD:EE:FF', name: 'Headphones Pro' }]);
  assert.deepEqual(parseMeminfo('MemTotal:  100 kB\nMemAvailable:  40 kB\n'), { total: 102400, available: 40960 });
});

test('weather shows only future hours', () => {
  const time = Array.from({ length: 48 }, (_, i) => i * 3600);
  const w = parseWeather({ current: { temperature_2m: 10.6, apparent_temperature: 9.2, weather_code: 2 }, hourly: { time, temperature_2m: time.map((_, i) => i), weather_code: time.map(() => 61) }, daily: { sunrise: [1], sunset: [2] } }, 5.5 * 3600000);
  assert.equal(w.temp, 11);
  assert.equal(w.hours.length, 6);
  assert.deepEqual(w.hours.slice(0, 2).map(h => h.temp), [7, 9]);
  assert.equal(w.hours[0].sky, 'rain');
});

test('calendar handles recurring, cancelled and moved events', () => {
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:x', 'BEGIN:VEVENT', 'UID:1', 'SUMMARY:Weekly', 'DTSTART:20261201T100000Z', 'DTEND:20261201T110000Z', 'RRULE:FREQ=WEEKLY', 'EXDATE:20261215T100000Z', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:1', 'SUMMARY:Moved', 'RECURRENCE-ID:20261222T100000Z', 'DTSTART:20261223T100000Z', 'DTEND:20261223T110000Z', 'END:VEVENT', 'BEGIN:VEVENT', 'UID:2', 'SUMMARY:Holiday', 'DTSTART;VALUE=DATE:20261214', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const list = parseCalendar(ics, new Date('2026-12-13T00:00:00Z'), 14);
  assert.deepEqual(list.map(e => e.title).sort(), ['Holiday', 'Moved']);
  assert.equal(list.find(e => e.title === 'Holiday').allDay, true);
});

test('GitHub summary', () => {
  const now = new Date('2026-12-13T12:00:00Z');
  const g = buildGithub([{ name: 'a', commits: [{ commit: { message: 'One\n\ndetails', author: { date: '2026-12-13T10:00:00Z' } } }], run: { status: 'completed', conclusion: 'failure', name: 'test', head_branch: 'main', updated_at: '2026-12-13T09:00:00Z' }, issues: [{ title: 'PR', pull_request: {}, created_at: '2026-12-12T09:00:00Z' }, { title: 'Error', created_at: '2026-12-11T09:00:00Z' }] }], now);
  assert.deepEqual([g.repos[0].run, g.repos[0].prs, g.repos[0].issues, g.repos[0].last], ['failed', 1, 1, 'One']);
  assert.equal(g.feed[0].kind, 'failed');
  assert.equal(g.week.at(-1).count, 1);
});

test('Twitch message is parsed and a server line is not a message', () => {
  const m = parseIrc('@display-name=Deniz;id=7 :deniz!deniz@deniz.tmi.twitch.tv PRIVMSG #channel :hello :) <b>');
  assert.deepEqual(m, { id: '7', login: 'deniz', user: 'Deniz', text: 'hello :) <b>' });
  assert.equal(parseIrc(':tmi.twitch.tv 001 justinfan1 :Welcome'), null);
});

test('Spotify login is accepted only with the right state value', async () => {
  const s = new Spotify({ get: k => (k === 'spotifyClientId' ? 'a'.repeat(32) : ''), set() {} }, async () => ({}));
  let done = false;
  const url = new URL(await s.login(() => { done = true; }));
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  const res = await fetch('http://127.0.0.1:43879/callback?code=x&state=wrong');
  assert.equal(res.status, 404);
  assert.equal(done, false);
  s.stopLogin();
});

test('Kick chat and live status', () => {
  const say = (id, content, user = 5) => ({ event: 'App\\Events\\ChatMessageEvent', data: JSON.stringify({ id, content, sender: { id: user, username: 'Deniz' } }) });
  let list = applyEvent([], say('a', 'hello [emote:37226:KEKW]'));
  assert.deepEqual(list, [{ id: 'a', login: '5', user: 'Deniz', text: 'hello KEKW' }]);
  list = applyEvent(applyEvent(list, say('b', 'two')), say('c', 'three', 6));
  assert.equal(applyEvent(list, { event: 'App\\Events\\MessageDeletedEvent', data: '{"message":{"id":"b"}}' }).length, 2);
  assert.deepEqual(applyEvent(list, { event: 'App\\Events\\UserBannedEvent', data: '{"user":{"id":5}}' }).map(m => m.id), ['c']);
  assert.equal(applyEvent(list, { event: 'x', data: '{broken' }), list);
  assert.deepEqual(parseLive({ livestream: null }), { known: true, live: false });
  const live = parseLive({ livestream: { is_live: true, start_time: '2026-12-12 21:02:14', session_title: 'T', viewer_count: 3, categories: [{ name: 'Game' }] } });
  assert.deepEqual(live, { known: true, live: true, title: 'T', game: 'Game', viewers: 3, since: Date.parse('2026-12-12T21:02:14Z') });
  assert.deepEqual(parseCredentials({ data: { connections: [{ provider: 'pusher', credentials: { app_key: 'abcdef123456', cluster: 'us2' } }] } }), { key: 'abcdef123456', cluster: 'us2' });
  assert.equal(parseCredentials({ data: { connections: [{ provider: 'pusher', credentials: { app_key: '../x', cluster: 'us2' } }] } }), null);
  assert.equal(slugOf('A_Channel'), 'a-channel');
});

test('cards push each other', async () => {
  const { arrange, COLS, ROWS } = await import(`data:text/javascript;base64,${fs.readFileSync(path.join(__dirname, '../ui/layout.js')).toString('base64')}`);
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const home = DEFAULTS.pages[0].cards;
  let moved = 0;
  for (const card of home) {
    for (let x = 0; x + card.w <= COLS; x++) for (let y = 0; y + card.h <= ROWS; y++) {
      const next = arrange(home, { ...card, x, y });
      if (!next) continue;
      moved++;
      assert.equal(next.length, home.length);
      assert.ok(next.every(c => c.x >= 0 && c.y >= 0 && c.w >= 2 && c.h >= 2 && c.x + c.w <= COLS && c.y + c.h <= ROWS));
      assert.ok(!next.some((a, i) => next.some((b, j) => i < j && hit(a, b))));
      assert.deepEqual([next.find(c => c.id === card.id).x, next.find(c => c.id === card.id).y], [x, y]);
    }
  }
  assert.ok(moved > 60, `only ${moved} positions are valid`);
  const two = [{ id: 'a', x: 0, y: 0, w: 4, h: 4 }, { id: 'b', x: 4, y: 0, w: 4, h: 4 }];
  assert.deepEqual(arrange(two, { ...two[0], x: 2 })[1], { id: 'b', x: 6, y: 0, w: 4, h: 4 });
  assert.deepEqual(arrange(two, { ...two[0], x: 8 })[1], two[1]);
});

test('card and lock options are validated', () => {
  const card = { id: 'k', types: ['notes', 'github'], x: 0, y: 0, w: 4, h: 4, look: 'invalid', scale: 900, rotate: 5, options: { notes: { own: true, text: ' a ', unknown: 1 }, clock: { scene: false }, github: { repos: ['example.com', '<b>'], pr: 'yes' } } };
  const [clean1] = clean({ pages: [{ id: 'a', type: 'grid', name: 'x', cards: [card] }] }).pages;
  assert.deepEqual(clean1.cards[0], { id: 'k', types: ['notes', 'github'], x: 0, y: 0, w: 4, h: 4, scale: 140, rotate: 5, options: { notes: { own: true, text: ' a ' }, github: { repos: ['example.com'] } } });
  const { lock } = clean({ lock: { size: 5, open: 'iris', clock: 'broken', note: 'x'.repeat(200) } });
  assert.deepEqual([lock.size, lock.open, lock.clock, lock.note.length], [50, 'iris', 'digital', 80]);
});

test('lock PIN', () => {
  const { Pin } = require('../main/pin');
  const data = {};
  const pin = new Pin({ get: k => data[k] || '', set: (k, v) => { data[k] = v; } });
  assert.equal(pin.check('').open, true);
  assert.throws(() => pin.set('12a4'));
  pin.set('1234');
  assert.equal(pin.length, 4);
  assert.ok(!data.lockPin.includes('1234:'));
  for (let i = 0; i < 4; i++) assert.deepEqual(pin.check('0000', 1000), { open: false });
  assert.deepEqual(pin.check('0000', 1000), { open: false, wait: 15 });
  assert.equal(pin.check('1234', 2000).open, false);
  assert.equal(pin.check('1234', 17000).open, true);
});

test('OBS authentication reply and volume curve', () => {
  const { answer, toPercent, toMul } = require('../main/sources/obs');
  // The sample values come from OBS's own protocol document.
  assert.equal(answer('supersecretpassword', { salt: 'lM1GncleQOaCu9lT1yeUZhFYnqhsLLP1G5lAGo3ixaI=', challenge: '+IxH4CnCiqpX1rM9scsNynZzbOe4KhDeYcTNS3PDaeY=' }), '1Ct943GAT+6YQUUX47Ia/ncufilbe6+oD6lY+5kaCu4=');
  for (const v of [0, 1, 37, 100]) assert.equal(toPercent(toMul(v)), v);
});

test('OBS control', { timeout: 20000 }, async t => {
  const { Obs } = require('../main/sources/obs');
  const { fakeObs } = require('./fake-obs');
  const server = await fakeObs('password1', 'data:image/jpeg;base64,AAAA');
  const notices = [];
  const shots = [];
  const obs = new Obs({ publish: () => {}, notice: m => notices.push(m), shot: v => shots.push(v) });
  t.after(() => { obs.close(); server.stop(); });
  const until = async (name, test) => { for (let i = 0; i < 100; i++) { if (test()) return; await new Promise(r => setTimeout(r, 30)); } assert.fail(`${name}: ${JSON.stringify(obs.state)}`); };
  obs.connect({ host: '', port: 1, password: '' });
  assert.equal(obs.state.setup, true);
  obs.connect({ host: '127.0.0.1', port: server.port, password: 'wrong' });
  await until('wrong password', () => obs.state.error === 'Wrong OBS password');
  obs.connect({ host: '127.0.0.1', port: server.port, password: 'password1' });
  await until('connects', () => obs.state.on && obs.state.health);
  assert.deepEqual(obs.state.scenes[0], 'Starting');
  assert.deepEqual(obs.state.sounds.map(x => x.name).sort(), ['Desktop', 'Microphone', 'Music']);
  await obs.act('scene', 'Chat');
  await until('scene', () => obs.state.scene === 'Chat');
  await assert.rejects(obs.act('scene', 'None'));
  await obs.act('mute', 'Microphone', true);
  await until('sustur', () => obs.state.sounds.find(x => x.name === 'Microphone').muted);
  await obs.act('volume', 'Music', 50);
  await until('ses', () => obs.state.sounds.find(x => x.name === 'Music').volume === 50);
  await obs.act('item', 3, true);
  await until('kaynak', () => obs.state.items.find(x => x.id === 3).on);
  await obs.act('record', true);
  await until('recording', () => obs.state.record.on && obs.state.record.ms === 65000);
  await obs.act('pause', true);
  await until('duraklat', () => obs.state.record.paused);
  await obs.act('record', false);
  await until('recording ends', () => !obs.state.record.on && notices.includes('Recording finished: recording.mp4'));
  obs.preview(1);
  await until('preview', () => shots.at(-1)?.startsWith('data:image/'));
  obs.preview(0);
  assert.equal(shots.at(-1), '');
  server.stop();
  await until('kopar', () => obs.state.on === false);
  obs.close();
});

test('sound outputs and the pointer settings file', () => {
  const { parseSinks, pointerXml } = require('../main/device');
  const status = 'Audio\n ├─ Devices:\n │      48. X [alsa]\n │  \n ├─ Sinks:\n │      57. Tiger Lake-LP Smart Sound Technology Audio Controller HDMI / DisplayPort 3 Output [vol: 1.00]\n │  *   60. Tiger Lake-LP Smart Sound Technology Audio Controller Speaker [vol: 1.00]\n │  \n ├─ Sources:\n │  *   61. Mic [vol: 1.00]\nVideo\n ├─ Sinks:\n │  \n';
  assert.deepEqual(parseSinks(status), [{ id: 57, name: 'HDMI 3', active: false }, { id: 60, name: 'Speaker', active: true }]);
  const xml = fs.readFileSync(path.join(__dirname, '../linux/labwc/rc.xml'), 'utf8');
  const next = pointerXml(xml, { ...DEFAULTS.pointer, speed: -5, tap: false });
  assert.match(next, /<pointerSpeed>-0\.5<\/pointerSpeed>/);
  assert.match(next, /<tap>no<\/tap>/);
  assert.match(next, /C-A-BackSpace/);
  assert.equal(pointerXml(next, { ...DEFAULTS.pointer, speed: -5, tap: false }), next);
});

test('translations keep their placeholders and the language setting is checked', () => {
  const { TR, translate } = require('../ui/i18n.mjs');
  const slots = text => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join();
  for (const [en, tr] of Object.entries(TR)) assert.equal(slots(tr), slots(en), en);
  assert.equal(translate('tr', '{n} days', { n: 3 }), '3 gün');
  assert.equal(translate('en', '{n} days', { n: 3 }), '3 days');
  assert.equal(translate('tr', 'No such text'), 'No such text');
  assert.equal(clean({ language: 'tr' }).language, 'tr');
  assert.equal(clean({ language: 'fr' }).language, 'en');
  assert.equal(DEFAULTS.language, 'en');
});
