'use strict';
// Kare sürelerini ölçer: boşta, sayfa kaydırırken ve menü açılırken.
global.PANEL_SMOKE = true;
process.argv.push('--demo');
const { app } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'coral-panel-test-')));
const panel = require('../main/main.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await panel.ready;
  await wait(3000);
  const js = code => panel.window.webContents.executeJavaScript(code);
  const features = app.getGPUFeatureStatus();
  console.log('ekran kartı', ['gpu_compositing', 'rasterization', 'webgl'].map(k => `${k}=${features[k]}`).join(' '), JSON.stringify(panel.window.getContentBounds()));
  console.log(await js("(()=>{const g=document.createElement('canvas').getContext('webgl2');const e=g?.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):'webgl yok'})()"));
  const measure = async (name, action, ms = 2500) => {
    const result = js(`new Promise(done=>{const f=[];let last=performance.now();const end=last+${ms};const step=t=>{const n=performance.now();f.push(n-last);last=n;n<end?requestAnimationFrame(step):done(f)};requestAnimationFrame(step)})`);
    await action?.();
    const frames = (await result).slice(3).sort((a, b) => a - b);
    const at = q => frames[Math.floor(frames.length * q)].toFixed(1);
    console.log(`${name}: ${(1000 * frames.length / frames.reduce((a, b) => a + b, 0)).toFixed(0)} kare/sn, ortanca ${at(0.5)} ms, %95 ${at(0.95)} ms, en uzun ${frames.at(-1).toFixed(1)} ms, 25 ms üstü ${frames.filter(v => v > 25).length}/${frames.length}`);
  };
  const swipe = async () => {
    for (const sign of [1, 1, -1, -1]) {
      for (let i = 0; i < 14; i++) { await js(`document.querySelector('.screen').dispatchEvent(new WheelEvent('wheel',{deltaX:${sign * (30 + i * 3)},bubbles:true}))`); await wait(8); }
      await wait(500);
    }
  };
  for (const kind of (process.env.KINDS || 'aurora,none').split(',')) {
    await js(`window.panel.call('saveConfig', { background: '${kind}' })`);
    await wait(1500);
    await js("window.dispatchEvent(new PointerEvent('pointermove',{clientX:900,clientY:500}))");
    await measure(`${kind}, hareketli`, null);
    await measure(`${kind}, kaydırma`, swipe, 3200);
  }
  // Kilit ekranının açılış animasyonları
  await js("window.panel.call('saveConfig', { background: 'aurora' })");
  for (const open of ['lift', 'iris', 'curtain', 'blinds', 'zoom', 'mist']) {
    await js(`window.panel.call('saveConfig', { lock: { open: '${open}', back: 'scene' } })`);
    panel.setNight(true); await wait(1300);
    await measure(`açılış ${open}`, () => js("document.querySelector('.night').click()"), 800);
    await wait(300);
  }
  panel.publish({ control: { ...panel.state.control, profile: 'power-saver' } });
  await wait(5000);
  const cpu = () => app.getAppMetrics().reduce((sum, m) => sum + m.cpu.percentCPUUsage, 0);
  cpu(); await wait(6000); const calm = cpu();
  panel.publish({ control: { ...panel.state.control, profile: 'balanced' } }); await wait(1500);
  cpu(); await wait(6000);
  console.log(`boşta işlemci kare/sn yükü: tasarruf %${calm.toFixed(1)}, normal %${cpu().toFixed(1)}`);
  app.exit();
})().catch(e => { console.error(e); app.exit(1); });
