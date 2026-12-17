'use strict';
// Bilgisayar denetimi: ses, parlaklık, Wi-Fi, Bluetooth ve güç.
// Komutlar kabuk olmadan çalışır, arayüzden gelen her değer burada doğrulanır.
const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const device = require('./device');

const ENV = { ...process.env, LC_ALL: 'C' };
const MAC = /^(?:[0-9A-F]{2}:){5}[0-9A-F]{2}$/;
const PROFILES = ['power-saver', 'balanced', 'performance'];

function run(file, args, { timeout = 8000, input } = {}) {
  return new Promise((resolve, reject) => {
    const child = execFile(file, args, { timeout, env: ENV, maxBuffer: 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) reject(new Error((stderr || error.message).trim().split('\n')[0]));
      else resolve(stdout);
    });
    if (input !== undefined) {
      child.stdin.on('error', () => {});
      child.stdin.end(input);
    }
  });
}

const quiet = promise => promise.catch(() => null);
const percent = v => Math.min(100, Math.max(0, Math.round(Number(v)) || 0));

// nmcli -t çıktısında iki nokta ve ters bölü kaçışlıdır.
function splitTerse(line) {
  const out = [''];
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '\\' && i + 1 < line.length) out[out.length - 1] += line[++i];
    else if (line[i] === ':') out.push('');
    else out[out.length - 1] += line[i];
  }
  return out;
}

function parseVolume(output) {
  const match = /Volume:\s*([\d.]+)(.*)/.exec(output || '');
  return match ? { volume: percent(Number(match[1]) * 100), muted: match[2].includes('MUTED') } : { volume: null, muted: false };
}

function parseNetworks(output) {
  const best = new Map();
  for (const line of (output || '').split('\n')) {
    if (!line) continue;
    const [active, ssid, signal, security] = splitTerse(line);
    if (!ssid) continue;
    const item = { ssid, active: active === '*', signal: percent(signal), secure: Boolean(security && security !== '--') };
    const old = best.get(ssid);
    if (!old || item.active || (!old.active && item.signal > old.signal)) best.set(ssid, item);
  }
  return [...best.values()].sort((a, b) => b.active - a.active || b.signal - a.signal).slice(0, 12);
}

function parseDevices(output) {
  return (output || '').split('\n').map(l => /^Device ((?:[0-9A-F]{2}:){5}[0-9A-F]{2}) (.+)$/.exec(l.trim())).filter(Boolean).map(m => ({ mac: m[1], name: m[2] }));
}

// wlr-randr her ekranı satır başında adıyla listeler, ayrıntılar girintilidir.
const parseOutput = output => /^([\w-]+) "/m.exec(output || '')?.[1] || '';

class LinuxControl {
  constructor() {
    this.backlight = null;
    this.warm = null;
  }

  async findBacklight() {
    if (this.backlight) return this.backlight;
    const root = '/sys/class/backlight';
    const [name] = await fs.readdir(root);
    const max = Number(await fs.readFile(path.join(root, name, 'max_brightness'), 'utf8'));
    this.backlight = { name, max, file: path.join(root, name, 'brightness') };
    return this.backlight;
  }

  async brightness() {
    const light = await this.findBacklight();
    return percent((Number(await fs.readFile(light.file, 'utf8')) / light.max) * 100);
  }

  // logind, ekrandaki oturumun parlaklığı root yetkisi olmadan değiştirmesine izin verir.
  async setBrightness(value) {
    const light = await this.findBacklight();
    const raw = Math.max(1, Math.round((Math.max(1, percent(value)) / 100) * light.max));
    await run('busctl', ['call', 'org.freedesktop.login1', '/org/freedesktop/login1/session/auto', 'org.freedesktop.login1.Session', 'SetBrightness', 'ssu', 'backlight', light.name, String(raw)]);
  }

  async setVolume(value) {
    await run('wpctl', ['set-volume', '-l', '1.0', '@DEFAULT_AUDIO_SINK@', `${percent(value)}%`]);
    await run('wpctl', ['set-mute', '@DEFAULT_AUDIO_SINK@', '0']);
  }

  setMuted(on) {
    return run('wpctl', ['set-mute', '@DEFAULT_AUDIO_SINK@', on ? '1' : '0']);
  }

  info() {
    return device.info(run);
  }

  async setSink(id) {
    if (!device.parseSinks(await run('wpctl', ['status'])).some(s => s.id === id)) throw new Error('Ses çıkışı bulunamadı');
    await run('wpctl', ['set-default', String(id)]);
  }

  applyPointer(pointer) {
    return device.applyPointer(run, pointer);
  }

  async battery() {
    const root = '/sys/class/power_supply';
    for (const name of await fs.readdir(root)) {
      if (!name.startsWith('BAT')) continue;
      const read = f => quiet(fs.readFile(path.join(root, name, f), 'utf8'));
      const [capacity, status] = await Promise.all([read('capacity'), read('status')]);
      return { level: percent(capacity), plugged: (status || '').trim() !== 'Discharging' };
    }
    return null;
  }

  async read() {
    const [volume, brightness, battery, wifi, active, bluetooth, connected, profile, near] = await Promise.all([
      quiet(run('wpctl', ['get-volume', '@DEFAULT_AUDIO_SINK@'])),
      quiet(this.brightness()),
      quiet(this.battery()),
      quiet(run('nmcli', ['radio', 'wifi'])),
      quiet(run('nmcli', ['-t', '-f', 'TYPE,STATE,CONNECTION', 'device'])),
      quiet(run('bluetoothctl', ['show'])),
      quiet(run('bluetoothctl', ['devices', 'Connected'])),
      quiet(run('powerprofilesctl', ['get'])),
      quiet(run('nmcli', ['-t', '-f', 'IN-USE,SSID,SIGNAL,SECURITY', 'device', 'wifi', 'list', '--rescan', 'no'])),
    ]);
    const link = (active || '').split('\n').map(splitTerse).find(f => f[0] === 'wifi' && f[1] === 'connected');
    return {
      ...parseVolume(volume), brightness, battery,
      wifi: { on: (wifi || '').trim() === 'enabled', name: link ? link[2] : '', signal: parseNetworks(near).find(n => n.active)?.signal ?? (link ? 100 : 0) },
      bluetooth: { on: /Powered: yes/.test(bluetooth || ''), name: parseDevices(connected).map(d => d.name).join(', ') },
      profile: PROFILES.includes((profile || '').trim()) ? profile.trim() : null,
      warm: Boolean(this.warm),
    };
  }

  setWifi(on) {
    return run('nmcli', ['radio', 'wifi', on ? 'on' : 'off']);
  }

  async networks() {
    const [list, saved] = await Promise.all([
      run('nmcli', ['-t', '-f', 'IN-USE,SSID,SIGNAL,SECURITY', 'device', 'wifi', 'list'], { timeout: 20000 }),
      quiet(run('nmcli', ['-t', '-f', 'NAME,TYPE', 'connection', 'show'])),
    ]);
    const known = new Set((saved || '').split('\n').map(splitTerse).filter(f => f[1] === '802-11-wireless').map(f => f[0]));
    return parseNetworks(list).map(n => ({ ...n, known: known.has(n.ssid) }));
  }

  // Parola komut satırında görünmesin diye standart girdiden verilir.
  async joinNetwork(ssid, password) {
    const found = (await this.networks()).find(n => n.ssid === ssid);
    if (!found) throw new Error('Ağ bulunamadı');
    if (found.known && !password) await run('nmcli', ['connection', 'up', 'id', ssid], { timeout: 40000 });
    else if (!found.secure) await run('nmcli', ['device', 'wifi', 'connect', ssid], { timeout: 40000 });
    else await run('nmcli', ['--ask', 'device', 'wifi', 'connect', ssid], { timeout: 40000, input: `${password}\n` });
  }

  setBluetooth(on) {
    return run('bluetoothctl', ['power', on ? 'on' : 'off']);
  }

  async devices(scan) {
    if (scan) await quiet(run('bluetoothctl', ['--timeout', '8', 'scan', 'on'], { timeout: 12000 }));
    const [all, paired, connected] = await Promise.all([
      run('bluetoothctl', ['devices']),
      quiet(run('bluetoothctl', ['devices', 'Paired'])),
      quiet(run('bluetoothctl', ['devices', 'Connected'])),
    ]);
    const isPaired = new Set(parseDevices(paired).map(d => d.mac));
    const isConnected = new Set(parseDevices(connected).map(d => d.mac));
    return parseDevices(all)
      .map(d => ({ ...d, paired: isPaired.has(d.mac), connected: isConnected.has(d.mac) }))
      // Adı olmayan cihazlar listede yalnızca adresleriyle görünür, işe yaramaz.
      .filter(d => d.paired || d.name.replace(/-/g, ':') !== d.mac)
      .sort((a, b) => b.connected - a.connected || b.paired - a.paired || a.name.localeCompare(b.name))
      .slice(0, 12);
  }

  async connectDevice(mac, on) {
    if (!MAC.test(mac)) throw new Error('Geçersiz cihaz');
    if (!on) return run('bluetoothctl', ['disconnect', mac], { timeout: 15000 });
    const known = parseDevices(await run('bluetoothctl', ['devices', 'Paired'])).some(d => d.mac === mac);
    if (!known) {
      await run('bluetoothctl', ['--agent', 'NoInputNoOutput', '--timeout', '25', 'pair', mac], { timeout: 30000 });
      await run('bluetoothctl', ['trust', mac]);
    }
    return run('bluetoothctl', ['connect', mac], { timeout: 25000 });
  }

  setProfile(profile) {
    if (!PROFILES.includes(profile)) throw new Error('Geçersiz güç modu');
    return run('powerprofilesctl', ['set', profile]);
  }

  // gammastep açık kaldığı sürece ekranı sıcak tonda tutar, kapanınca eski hâline döner.
  async setWarm(on) {
    if (!on) {
      this.warm?.kill();
      this.warm = null;
      return;
    }
    if (this.warm) return;
    const child = spawn('gammastep', ['-m', 'wayland', '-P', '-O', '3800'], { stdio: 'ignore' });
    this.warm = child;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, 600);
      const fail = () => {
        clearTimeout(timer);
        // Kullanıcı bu sırada kapattıysa bu bir hata değildir.
        if (this.warm !== child) { resolve(); return; }
        this.warm = null;
        reject(new Error('Gece ışığı bu ekranda açılamadı'));
      };
      child.once('error', fail);
      child.once('exit', fail);
    });
  }

  power(action) {
    if (action !== 'reboot' && action !== 'poweroff') throw new Error('Geçersiz işlem');
    return run('systemctl', [action]);
  }

  async unitState(unit) {
    const out = await quiet(run('systemctl', ['--user', 'show', unit, '-p', 'LoadState,ActiveState,Result,NextElapseUSecRealtime']));
    const get = key => new RegExp(`^${key}=(.*)$`, 'm').exec(out || '')?.[1] || '';
    if (get('LoadState') !== 'loaded') return 'missing';
    if (get('ActiveState') === 'active' || get('ActiveState') === 'activating') return 'running';
    return get('ActiveState') === 'failed' ? 'failed' : 'stopped';
  }

  // Donan ekranı kapatıp açar. Kapatma reddedilse bile açma adımı ekranı yeniden kurar.
  async reviveDisplay() {
    const tools = ['wlr-randr', path.join(os.homedir(), '.local/share/coral-panel/bin/wlr-randr')];
    let tool;
    let name;
    for (tool of tools) {
      name = parseOutput(await quiet(run(tool, [], { timeout: 4000 })));
      if (name) break;
    }
    if (!name) throw new Error('wlr-randr ekranı bulamadı');
    await quiet(run(tool, ['--output', name, '--off'], { timeout: 4000 }));
    for (let i = 0; ; i++) {
      await new Promise(r => setTimeout(r, 400));
      try { await run(tool, ['--output', name, '--on'], { timeout: 4000 }); return name; } catch (error) { if (i === 4) throw error; }
    }
  }

  restartUnit(unit) {
    return run('systemctl', ['--user', 'restart', '--no-block', unit], { timeout: 20000 });
  }

  stop() {
    this.warm?.kill();
  }
}

// Linux dışında ve deneme modunda kullanılır, hiçbir gerçek ayara dokunmaz.
class FakeControl {
  constructor() {
    this.s = {
      volume: 45, muted: false, brightness: 70, battery: { level: 77, plugged: true },
      wifi: { on: true, name: 'Ev ağı', signal: 82 }, bluetooth: { on: true, name: 'Kulaklık' }, profile: 'balanced', warm: false,
    };
    this.list = [
      { mac: '00:00:00:00:00:01', name: 'Kulaklık', paired: true, connected: true },
      { mac: '00:00:00:00:00:02', name: 'Oturma odası hoparlörü', paired: true, connected: false },
    ];
  }

  async read() { return structuredClone(this.s); }
  async info() {
    this.sink ??= 60;
    return {
      os: 'Debian GNU/Linux 13 (trixie)', kernel: '6.12.0', model: 'Örnek dizüstü', cpu: 'Intel Core i5-1135G7', cores: 8, memory: 8 * 1024 ** 3, address: '192.168.1.20', host: 'Coral', updates: 3, reboot: false, pointer: true,
      sinks: [{ id: 60, name: 'Hoparlör' }, { id: 57, name: 'HDMI 1' }].map(s => ({ ...s, active: s.id === this.sink })),
    };
  }
  async setSink(id) { this.sink = id; }
  async applyPointer() { return true; }
  async setVolume(v) { this.s.volume = percent(v); this.s.muted = false; }
  async setMuted(on) { this.s.muted = on; }
  async setBrightness(v) { this.s.brightness = percent(v); }
  async setWifi(on) { this.s.wifi.on = on; }
  async networks() { return [{ ssid: 'Ev ağı', active: true, signal: 82, secure: true, known: true }, { ssid: 'Komşu', active: false, signal: 40, secure: true, known: false }]; }
  async joinNetwork(ssid) { this.s.wifi.name = ssid; }
  async setBluetooth(on) { this.s.bluetooth.on = on; }
  async devices() { return structuredClone(this.list); }
  async connectDevice(mac, on) {
    for (const d of this.list) if (d.mac === mac) d.connected = on;
    this.s.bluetooth.name = this.list.filter(d => d.connected).map(d => d.name).join(', ');
  }
  async setProfile(p) { if (PROFILES.includes(p)) this.s.profile = p; }
  async setWarm(on) { this.s.warm = on; }
  async power(action) { console.log(`[deneme] güç işlemi atlandı: ${action}`); }
  async unitState() { return 'running'; }
  async restartUnit() {}
  async reviveDisplay() { return 'deneme'; }
  stop() {}
}

module.exports = {
  createControl: demo => (process.platform === 'linux' && !demo ? new LinuxControl() : new FakeControl()),
  splitTerse, parseVolume, parseNetworks, parseDevices, parseOutput, PROFILES,
};
