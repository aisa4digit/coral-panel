'use strict';
// Debian için taşınabilir paket üretir: dist/coral-panel.tar.gz
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');

async function main() {
  const { packager } = await import('@electron/packager');
  fs.rmSync(dist, { recursive: true, force: true });
  const [out] = await packager({
    dir: root, out: dist, name: 'coral-panel', executableName: 'coral-panel', platform: 'linux', arch: 'x64', asar: false, prune: true, quiet: true,
    ignore: [/^\/(?:dist|test|scripts|linux|windows|\.claude)(?:\/|$)/, /^\/README\.md$/],
  });
  for (const file of fs.readdirSync(path.join(out, 'locales'))) if (!/^(?:tr|en-US)\.pak$/.test(file)) fs.rmSync(path.join(out, 'locales', file));
  const app = path.join(dist, 'coral-panel');
  fs.renameSync(out, app);
  fs.cpSync(path.join(root, 'linux'), path.join(app, 'linux'), { recursive: true });
  // Windows'ta çalıştırma izinleri tutulmaz, kurulum betiği doğru izinleri kendisi verir.
  execFileSync('tar', ['-czf', 'coral-panel.tar.gz', 'coral-panel'], { cwd: dist, stdio: 'inherit' });
  console.log(`${path.join(dist, 'coral-panel.tar.gz')} ${Math.round(fs.statSync(path.join(dist, 'coral-panel.tar.gz')).size / 1048576)} MB`);
}

main().catch(error => { console.error(error); process.exit(1); });
