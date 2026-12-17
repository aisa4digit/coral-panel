const { t } = require('../i18n');
'use strict';
// Sources that need no key: system, weather, site check, calendar.
const fs = require('node:fs/promises');
const os = require('node:os');
const ICAL = require('ical.js');

async function getJson(url, options = {}) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15000), ...options });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// ---------- system ----------
let lastCpu = null;

function cpuPercent() {
  let idle = 0;
  let total = 0;
  for (const { times } of os.cpus()) {
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.irq + times.idle;
  }
  const previous = lastCpu;
  lastCpu = { idle, total };
  if (!previous || total === previous.total) return null;
  return Math.round(100 * (1 - (idle - previous.idle) / (total - previous.total)));
}

function parseMeminfo(textValue) {
  const read = key => Number(new RegExp(`^${key}:\\s+(\\d+)`, 'm').exec(textValue)?.[1] || 0) * 1024;
  return { total: read('MemTotal'), available: read('MemAvailable') };
}

async function memory() {
  if (process.platform !== 'linux') return { total: os.totalmem(), available: os.freemem() };
  return parseMeminfo(await fs.readFile('/proc/meminfo', 'utf8'));
}

async function temperature() {
  const root = '/sys/class/thermal';
  try {
    for (const zone of await fs.readdir(root)) {
      if (!zone.startsWith('thermal_zone')) continue;
      if ((await fs.readFile(`${root}/${zone}/type`, 'utf8')).trim() !== 'x86_pkg_temp') continue;
      return Math.round(Number(await fs.readFile(`${root}/${zone}/temp`, 'utf8')) / 1000);
    }
  } catch { /* no sensor */ }
  return null;
}

// Reads the total memory of the containers through cgroup, without needing access to Docker.
async function dockerMemory() {
  const root = '/sys/fs/cgroup/system.slice';
  let sum = 0;
  try {
    for (const name of await fs.readdir(root)) {
      if (!name.startsWith('docker-') || !name.endsWith('.scope')) continue;
      const stat = await fs.readFile(`${root}/${name}/memory.stat`, 'utf8').catch(() => '');
      sum += Number(/^anon (\d+)/m.exec(stat)?.[1] || 0);
    }
  } catch { /* not Linux */ }
  return sum;
}

async function system() {
  const [mem, temp, docker, disk] = await Promise.all([memory(), temperature(), dockerMemory(), fs.statfs(process.platform === 'win32' ? 'C:\\' : '/')]);
  return {
    cpu: cpuPercent(), temp, docker,
    memTotal: mem.total, memUsed: mem.total - mem.available,
    diskFree: disk.bavail * disk.bsize, diskTotal: disk.blocks * disk.bsize,
    uptime: os.uptime(), host: os.hostname(),
  };
}

// ---------- weather (Open-Meteo, CC BY 4.0) ----------
const SKY = [
  [[0, 1], 'clear'], [[2], 'partly cloudy'], [[3], 'cloudy'], [[45, 48], 'foggy'], [[51, 53, 55, 56, 57], 'drizzle'],
  [[61, 63, 65, 66, 67], 'rain'], [[71, 73, 75, 77], 'snow'], [[80, 81, 82], 'showers'], [[85, 86], 'snow showers'], [[95, 96, 99], 'thunderstorm'],
];
const sky = code => SKY.find(([codes]) => codes.includes(code))?.[1] || '';

function parseWeather(raw, now = Date.now()) {
  const hours = raw.hourly.time.map((t, i) => ({ at: t * 1000, temp: Math.round(raw.hourly.temperature_2m[i]), sky: sky(raw.hourly.weather_code[i]), rain: raw.hourly.precipitation_probability?.[i] ?? null }));
  return {
    temp: Math.round(raw.current.temperature_2m), feels: Math.round(raw.current.apparent_temperature), sky: sky(raw.current.weather_code),
    sunrise: raw.daily.sunrise[0] * 1000, sunset: raw.daily.sunset[0] * 1000,
    hours: hours.filter(h => h.at > now).filter((_, i) => i % 2 === 1).slice(0, 6),
  };
}

async function weather({ lat, lon }) {
  const q = new URLSearchParams({
    latitude: lat, longitude: lon, timezone: 'auto', timeformat: 'unixtime', forecast_days: '2',
    current: 'temperature_2m,apparent_temperature,weather_code', hourly: 'temperature_2m,weather_code,precipitation_probability', daily: 'sunrise,sunset',
  });
  return parseWeather(await getJson(`https://api.open-meteo.com/v1/forecast?${q}`));
}

async function findPlace(name) {
  const q = new URLSearchParams({ name: String(name).slice(0, 60), count: '5', language: 'en', format: 'json' });
  const raw = await getJson(`https://geocoding-api.open-meteo.com/v1/search?${q}`);
  return (raw.results || []).map(r => ({ name: r.name, detail: [r.admin1, r.country].filter(Boolean).join(', '), lat: r.latitude, lon: r.longitude }));
}

// ---------- site and services ----------
async function probe(url) {
  const start = performance.now();
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'follow', headers: { 'user-agent': 'home-panel' } });
    await res.body?.cancel();
    return { up: res.status < 500, status: res.status, ms: Math.round(performance.now() - start) };
  } catch {
    return { up: false, status: 0, ms: null };
  }
}

async function services(config, control) {
  const [site, ...list] = await Promise.all([
    probe(config.site.url),
    ...config.services.map(async s => {
      const state = s.kind === 'unit' ? await control.unitState(s.target) : (await probe(s.target)).up ? 'running' : 'failed';
      return { id: s.id, name: s.name, note: s.note, state, canRestart: s.kind === 'unit' && state !== 'missing' };
    }),
  ]);
  return { site: { name: config.site.name, ...site }, list };
}

// ---------- calendar (ICS) ----------
function parseCalendar(source, now = new Date(), days = 14) {
  const root = new ICAL.Component(ICAL.parse(source));
  for (const zone of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(zone);
  const end = new Date(now.getTime() + days * 86400000);
  const out = [];
  const add = (event, start, finish) => {
    if (finish > now && start < end) out.push({ title: String(event.summary || t('Untitled')).slice(0, 120), at: start.getTime(), allDay: event.startDate.isDate });
  };
  const events = root.getAllSubcomponents('vevent').map(c => new ICAL.Event(c));
  for (const event of events) {
    if (event.isRecurrenceException()) continue;
    if (!event.isRecurring()) {
      add(event, event.startDate.toJSDate(), event.endDate.toJSDate());
      continue;
    }
    for (const other of events) if (other.isRecurrenceException() && other.uid === event.uid) event.relateException(other);
    const each = event.iterator();
    // Upper limit that avoids an endless loop on very old recurring events.
    for (let next = each.next(), i = 0; next && i < 5000; next = each.next(), i++) {
      const o = event.getOccurrenceDetails(next);
      if (o.startDate.toJSDate() >= end) break;
      add(o.item, o.startDate.toJSDate(), o.endDate.toJSDate());
    }
  }
  return out;
}

async function calendar(urls) {
  const results = await Promise.allSettled(urls.map(async url => {
    const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseCalendar(await res.text());
  }));
  if (urls.length && results.every(r => r.status === 'rejected')) throw new Error(t('Could not read the calendar'));
  return results.flatMap(r => r.value || []).sort((a, b) => a.at - b.at).slice(0, 12);
}

module.exports = { getJson, system, weather, parseWeather, parseMeminfo, findPlace, services, calendar, parseCalendar, sky };
