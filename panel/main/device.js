const { t } = require('./i18n');
'use strict';
// System information, sound outputs and pointer settings. The window manager's settings file is written here.
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

// Shortens the long hardware names of sound outputs.
function sinkName(raw) {
  const name = raw.replace(/^.*Audio Controller\s+/, '').trim();
  const screen = /^HDMI \/ DisplayPort (\d+) Output$/.exec(name);
  if (screen) return `HDMI ${screen[1]}`;
  return /^Speaker\b/.test(name) ? t('Speaker') : /^Headphones?\b/.test(name) ? t('Headphones') : name;
}

// The first "Sinks" section of wpctl status holds sound outputs, the second one belongs to video.
function parseSinks(text) {
  const out = [];
  let inside = false;
  for (const line of String(text || '').split('\n')) {
    if (/Sinks:/.test(line)) { if (inside || out.length) break; inside = true; continue; }
    if (!inside) continue;
    const found = /^[\s│]*(\*)?\s*(\d+)\.\s+(.+?)\s*(?:\[vol:.*)?$/.exec(line);
    if (!found) break;
    out.push({ id: Number(found[2]), name: sinkName(found[3]), active: Boolean(found[1]) });
  }
  return out;
}

const yesNo = on => (on ? 'yes' : 'no');

// Only the <libinput> section of the file changes. Keys and other settings stay as they are.
function pointerXml(xml, p) {
  const speed = (p.speed / 10).toFixed(1);
  const common = `<pointerSpeed>${speed}</pointerSpeed><accelProfile>${p.accel ? 'adaptive' : 'flat'}</accelProfile><leftHanded>${yesNo(p.left)}</leftHanded><scrollFactor>${(p.scroll / 10).toFixed(1)}</scrollFactor>`;
  const block = `<libinput>
    <device category="non-touch">${common}<naturalScroll>${yesNo(p.mouseNatural)}</naturalScroll></device>
    <device category="touchpad">${common}<naturalScroll>${yesNo(p.natural)}</naturalScroll><tap>${yesNo(p.tap)}</tap><tapAndDrag>${yesNo(p.tap)}</tapAndDrag><disableWhileTyping>yes</disableWhileTyping><scrollMethod>twofinger</scrollMethod></device>
  </libinput>`;
  if (!/<libinput>[\s\S]*<\/libinput>/.test(xml)) return xml.replace('</labwc_config>', `  ${block}\n</labwc_config>`);
  return xml.replace(/<libinput>[\s\S]*<\/libinput>/, () => block);
}

const RC = path.join(path.dirname(process.execPath), 'linux', 'labwc', 'rc.xml');

// If the file belongs to the administrator, settings such as pointer speed cannot be written. The UI knows this and says so.
async function pointerReady() {
  if (process.platform !== 'linux') return false;
  try { await fs.access(RC, fs.constants.W_OK); return true; } catch { return false; }
}

async function applyPointer(run, pointer) {
  if (!(await pointerReady())) return false;
  const before = await fs.readFile(RC, 'utf8');
  const after = pointerXml(before, pointer);
  if (after !== before) await fs.writeFile(RC, after);
  else return true;
  await run('labwc', ['--reconfigure']);
  return true;
}

async function info(run) {
  const quiet = promise => promise.catch(() => '');
  const [release, upgradable, reboot, bios, sinks, pointer] = await Promise.all([
    quiet(fs.readFile('/etc/os-release', 'utf8')),
    quiet(run('apt', ['list', '--upgradable'], { timeout: 20000 })),
    fs.access('/run/reboot-required').then(() => true, () => false),
    quiet(fs.readFile('/sys/class/dmi/id/product_name', 'utf8')),
    quiet(run('wpctl', ['status'])),
    pointerReady(),
  ]);
  const address = Object.values(os.networkInterfaces()).flat().find(i => i && i.family === 'IPv4' && !i.internal && !/^172\.(1[6-9]|2\d|3[01])\./.test(i.address))?.address || '';
  return {
    os: /^PRETTY_NAME="?(.*?)"?$/m.exec(release)?.[1] || os.type(), kernel: os.release(), model: bios.trim(),
    cpu: (os.cpus()[0]?.model || '').replace(/\((R|TM)\)/g, '').replace(/^\d+th Gen /, '').replace(/ @.*$/, '').trim(), cores: os.cpus().length, memory: os.totalmem(),
    address, host: os.hostname(), updates: (upgradable.match(/\[upgradable from:/g) || []).length, reboot, sinks: parseSinks(sinks), pointer,
  };
}

module.exports = { info, parseSinks, pointerXml, applyPointer, pointerReady };
