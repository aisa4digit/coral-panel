'use strict';
// Paneli ekran dışında bir pencerede örnek verilerle açar, hareketleri dener ve ekran görüntüsü alır.
global.PANEL_SMOKE = true;
process.argv.push('--demo');
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const out = process.env.PANEL_SHOTS || path.join(os.tmpdir(), 'coral-panel-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'coral-panel-test-')));
const panel = require('../main/main.js');
const { fakeObs } = require('./fake-obs');
const wait = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'HATA'} ${name}${ok ? '' : ` ${JSON.stringify(detail)}`}`); };

async function main() {
  const logs = [];
  app.on('web-contents-created', (_, wc) => wc.on('console-message', e => { if (e.level === 'error' || e.level === 'warning') /Electron Security Warning/.test(e.message) || logs.push(`${wc.getURL().split('/').pop()}: ${e.message}`); }));
  await panel.ready;
  const ui = panel.window.webContents;
  const js = code => ui.executeJavaScript(code);
  const shot = async (name, wc = ui) => fs.writeFileSync(path.join(out, `${name}.png`), (await wc.capturePage()).toPNG());
  const page = () => js('document.querySelector(\'[aria-current="page"]\')?.textContent');
  const go = async name => { await js(`[...document.querySelectorAll('.nav button')].find(b=>b.textContent===${JSON.stringify(name)}).click()`); await wait(900); };
  const wheel = (selector, x, y) => js(`document.querySelector(${JSON.stringify(selector)}).dispatchEvent(new WheelEvent('wheel',{deltaX:${x},deltaY:${y},bubbles:true}))`);
  // Gerçek bir iki parmak hareketi gibi art arda küçük olaylar gönderir.
  const swipe = async (selector, x, y = 0, parts = 10) => { for (let i = 0; i < parts; i++) { await wheel(selector, x / parts, y / parts); await wait(12); } await wait(1000); };
  const click = label => js(`(()=>{const b=[...document.querySelectorAll('section:not([inert]) button')].find(b=>b.textContent.trim()===${JSON.stringify(label)});if(!b)throw new Error('Düğme yok: '+${JSON.stringify(label)});b.click()})()`);
  // Görünür sayfada taşan ya da boş kalan öğeleri bulur.
  const layout = () => js(`(()=>{const s=document.querySelector('section:not([inert])');const bad=[];for(const e of s.querySelectorAll('*')){if(e.closest('svg')||e.closest('.slide:not(.now)')||/INPUT|TEXTAREA/.test(e.tagName))continue;const c=getComputedStyle(e);if(c.display==='inline'||c.overflowY==='auto'||c.textOverflow==='ellipsis'||e.matches('.talk,.card,.fit,.time,.digits,.digits *,.spotify,.slot,.board,.board *,.sky,.mini,.mini *,.fill,.air'))continue;if(e.scrollWidth-e.clientWidth>2||e.scrollHeight-e.clientHeight>9)bad.push([e.className||e.tagName,e.scrollWidth-e.clientWidth,e.scrollHeight-e.clientHeight,e.textContent.slice(0,30)])}return {text:s.innerText.length,bad}})()`);
  await wait(900);

  check('açılış sayfası', (await page()) === 'Ana sayfa', await page());
  for (const name of ['Ana sayfa', 'GitHub', 'Yayın', 'Tarayıcı', 'Sunucu', 'Ayarlar']) {
    await go(name);
    await wait(400);
    const l = await layout();
    check(`${name} dolu ve taşmıyor`, l.text > 40 && !l.bad.length, l);
    await shot(`sayfa-${name.replace(/\s/g, '-')}`);
  }
  await click('Görünüm'); await wait(200); await shot('ayar-gorunum');
  await click('Fare'); await wait(300);
  const light = "[...document.querySelectorAll('.opt')].find(s => s.textContent.includes('İmleci izleyen')).querySelector('button')";
  const lit = () => js("Boolean(document.querySelector('.glow'))");
  const wasLit = await lit();
  await js(`${light}.click()`); await wait(300);
  check('imleç ışığı kapanır', wasLit && !(await lit()) && panel.state.config.pointerLight === false);
  await js(`${light}.click()`); await wait(300);
  check('imleç ışığı geri açılır', (await lit()) && panel.state.config.pointerLight === true);
  await click('Beyaz'); await wait(300);
  check('panel imleci değişir', await js("(()=>{const v=document.documentElement.style.getPropertyValue('--cursor');return v.includes('svg')&&CSS.supports('cursor',v)})()"));
  for (const [tab, name] of [['Fare', 'ayar-fare'], ['Ağ ve ses', 'ayar-ag'], ['Sistem', 'ayar-sistem']]) {
    await click(tab); await wait(500);
    const l = await layout();
    check(`${tab} ayarları taşmıyor`, !l.bad.length && l.text > 120, l);
    await shot(name);
  }
  await js("window.panel.call('saveConfig', { pointerStyle: 'system' })");
  await click('Ekran'); await wait(200); await shot('ayar-ekran');
  await click('Bağlantılar'); await wait(200); await click('YayınKanal yok'); await wait(200); await click('Kick'); await wait(300); await shot('ayar-baglantilar');
  check('Kick seçilir', panel.state.config.streamPlatform === 'kick');

  await go('Ana sayfa');
  await wheel('.screen', 60, 0); await wait(40);
  const follow = await js("document.querySelector('[data-page=home]').style.transform");
  check('sayfa parmağı izler', /translate3d\(-\d/.test(follow), follow);
  check('kayarken imleç ve tıklamalar durur', await js("document.querySelector('.screen').hasAttribute('data-moving') && getComputedStyle(document.querySelector('main')).pointerEvents === 'none'"));
  await wait(1000);
  check('yarım bırakılan kaydırma geri döner', (await page()) === 'Ana sayfa' && !(await js("document.querySelector('.screen').hasAttribute('data-moving')")), await page());
  await swipe('.screen', 320);
  check('kısa kaydırma sayfa geçirmez', (await page()) === 'Ana sayfa', await page());
  await swipe('.screen', 900);
  check('yatay kaydırma tek sayfa geçer', (await page()) === 'GitHub', await page());
  await swipe('.screen', -900);
  check('geri kaydırma', (await page()) === 'Ana sayfa', await page());
  await swipe('.screen', 12, 0, 1);
  check('küçük kıpırtı geri döner', (await page()) === 'Ana sayfa', await page());
  await wheel('.screen', 120, 0); await wait(1000);
  check('tekerlek çentiği bir sayfa geçer', (await page()) === 'GitHub', await page());
  await wheel('.screen', -120, 0); await wait(1000);
  const second = () => js("[...document.querySelectorAll('.card')].map(c=>[...c.querySelectorAll('.slide')].findIndex(s=>s.classList.contains('now')))");
  const center = "article.card:nth-child(3)";
  await swipe(center, 260);
  check('sağa kaydırma iç kartı gezer', (await second())[2] === 1 && (await page()) === 'Ana sayfa', [await second(), await page()]);
  await swipe(center, 260);
  check('iç kartlar sona gelir', (await second())[2] === 2 && (await page()) === 'Ana sayfa', await second());
  await swipe(center, 900);
  check('son iç karttan sonra sayfa geçer', (await second())[2] === 2 && (await page()) === 'GitHub', [await second(), await page()]);
  await swipe('.screen', -900); await swipe(center, -260); await swipe(center, -260);
  check('sola kaydırma ilk iç karta döner', (await second())[2] === 0 && (await page()) === 'Ana sayfa', [await second(), await page()]);
  await swipe(center, 0, 260);
  check('dikey kaydırma kartı değiştirir', (await second())[2] === 1 && (await page()) === 'Ana sayfa', await second());
  await shot('ana-sohbet');
  await swipe(center, 0, -260);
  panel.publish({ live: { known: true, live: true, since: Date.now() - 754000, viewers: 12, title: 'Deneme', game: 'Oyun' } }); await wait(600);
  check('yayın başlayınca sohbet açılır', (await second())[2] === 1, await second());
  panel.publish({ live: { known: true, live: false } }); await wait(300);
  check('yayın bitince geri döner', (await second())[2] === 0, await second());

  // Gömülmeyi yasaklayan bir site
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html', 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" });
    res.end(`<title>Deneme ${req.url}</title><body style="height:3000px;background:#bde"><h1>Gerçek site ${req.url}</h1><a href="/iki" target="_blank">yeni</a>`);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  await go('Tarayıcı');
  check('tarayıcı kapalı başlar', !panel.state.browser.open && panel.views.memory() === 0);
  await js(`window.panel.call('browse', '${base}/bir')`); await wait(1500);
  const view = () => panel.views.active()?.view;
  check('site gerçek görünümde açılır', view()?.getVisible() && panel.state.browser.url === `${base}/bir`, panel.state.browser);
  check('görünüm yuvaya oturur', view()?.getBounds().width > 1700 && view()?.getBounds().y > 150, view()?.getBounds());
  check('çarpı görünür', await js("Boolean(document.querySelector('[aria-label=\"Tarayıcıyı kapat\"]'))"));
  check('bellek ölçülür', panel.views.memory() > 1e6, panel.views.memory());
  await shot('tarayici-acik');
  const site = view().webContents;
  check('site panel yetkisi görmez', await site.executeJavaScript('typeof window.panel === "undefined" && typeof require === "undefined"'));
  await site.executeJavaScript("document.querySelector('a').click()", true); await wait(1200);
  check('yeni pencere sekmede açılır', panel.state.browser.tabs.length === 2, panel.state.browser.tabs);
  check('site yetkisiz istek gönderemez', await site.executeJavaScript("typeof process === 'undefined'"));
  // Gerçek girdi: touchpad hareketi sitenin üstündeyken sayfayı değiştirir.
  view().webContents.sendInputEvent({ type: 'mouseMove', x: 400, y: 300 });
  for (let i = 0; i < 9; i++) { view().webContents.sendInputEvent({ type: 'mouseWheel', x: 400, y: 300, deltaX: -110, deltaY: 0, canScroll: true }); await wait(14); } await wait(1400);
  check('site üstünde kaydırma sayfa geçer', (await page()) !== 'Tarayıcı', await page());
  check('başka sayfada site gizlenir', panel.views.all().every(i => !i.view.getVisible()));
  await go('Tarayıcı');
  for (let i = 0; i < 20 && !view()?.getVisible(); i++) await wait(150);
  check('geri gelince site görünür', view()?.getVisible());

  // Hızlı menü
  await js("document.querySelector('.corner').dispatchEvent(new PointerEvent('pointerenter'))"); await wait(900);
  check('hızlı menü açılır', panel.state.menuOpen && await js("document.querySelector('.menu').classList.contains('open')"));
  check('menü açıkken site yerini görüntüsüne bırakır', !view()?.getVisible() && await js("Boolean(document.querySelector('.still'))"));
  await shot('menu');
  const text = () => js("document.querySelector('.menu').innerText");
  const tap = label => js(`[...document.querySelectorAll('.menu button')].find(b=>b.textContent.startsWith(${JSON.stringify(label)})).click()`);
  await tap('Bluetooth'); await wait(400); await shot('menu-bluetooth');
  check('bluetooth cihazları', (await text()).includes('Oturma odası'), await text());
  await js("document.querySelector('.menu [aria-label=\"Geri\"]').click()"); await wait(200);
  await tap('Wi-Fi'); await wait(400); await tap('Kapat'); await wait(200);
  check('Wi-Fi kapatma onay ister', panel.state.control.wifi.on && (await text()).includes('Evet, kapat'));
  await js("document.querySelector('.corner').dispatchEvent(new PointerEvent('pointerleave'))"); await wait(800);
  check('menü kapanır', !panel.state.menuOpen && await js("getComputedStyle(document.querySelector('.menu')).visibility") === 'hidden');
  check('menü kapanınca site geri gelir', view()?.getVisible());

  await js("document.querySelector('[aria-label=\"Tarayıcıyı kapat\"]').click()"); await wait(600);
  check('çarpı belleği bırakır', !panel.state.browser.open && panel.views.all().length === 0 && panel.views.memory() === 0);

  // Ayarlar
  await js("window.panel.call('saveConfig', { accent: '#1e90ff' })"); await wait(200);
  check('vurgu rengi', await js("getComputedStyle(document.documentElement).getPropertyValue('--ac')") === '#1e90ff');
  await go('Ayarlar'); await click('Sayfalar'); await click('Kart sayfası ekle'); await wait(400); await click('Takvim'); await wait(400);
  const added = panel.state.config.pages.find(p => p.name === 'Yeni sayfa');
  check('yeni sayfaya kart eklenir', added?.cards[0]?.types[0] === 'calendar', added);
  await shot('ayar-duzen');
  // Kart sürükleme: taşınan kart yolundakileri iter.
  await js("[...document.querySelectorAll('section:not([inert]) button')].find(b=>b.textContent==='Ana sayfa').click()"); await wait(300);
  const before = structuredClone(panel.state.config.pages[0].cards);
  const spot = await js("(()=>{const r=document.querySelector('.board').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()");
  const z = panel.window.webContents.getZoomFactor();
  const point = (cx, cy) => ({ x: Math.round((spot.x + (spot.w * cx) / 12) * z), y: Math.round((spot.y + (spot.h * cy) / 12) * z) });
  ui.sendInputEvent({ type: 'mouseMove', ...point(9, 2) });
  ui.sendInputEvent({ type: 'mouseDown', ...point(9, 2), button: 'left', clickCount: 1 }); await wait(60);
  for (const cx of [8, 6, 4, 3, 2]) { ui.sendInputEvent({ type: 'mouseMove', ...point(cx, 2), button: 'left', modifiers: ['leftbuttondown'] }); await wait(60); }
  await wait(250); await shot('ayar-surukleme');
  ui.sendInputEvent({ type: 'mouseUp', ...point(2, 2), button: 'left', clickCount: 1 }); await wait(500);
  const after = panel.state.config.pages[0].cards;
  check('sürüklenen kart yer açar', after.find(c => c.id === 'spotify').x === 0 && JSON.stringify(after) !== JSON.stringify(before), after);
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  check('kartlar üst üste binmez', after.length === before.length && !after.some((a, i) => after.some((b, j) => i < j && hit(a, b))), after);

  // Ayrıntılı kart düzenleme
  const editor = label => js(`(()=>{const b=[...document.querySelectorAll('.studio button')].find(b=>b.getAttribute('aria-label')===${JSON.stringify(label)});if(!b)throw new Error('Düğme yok: '+${JSON.stringify(label)});b.click()})()`);
  const cardOf = id => panel.state.config.pages[0].cards.find(c => c.id === id);
  const pickBlock = async text => { await js(`(()=>{const b=[...document.querySelectorAll('.block>div')].find(b=>b.textContent.includes(${JSON.stringify(text)}));const r=b.getBoundingClientRect();for(const type of ['pointerdown','pointerup'])b.dispatchEvent(new PointerEvent(type,{bubbles:true,button:0,pointerId:1,clientX:r.x+9,clientY:r.y+9}))})()`).catch(() => {}); await wait(250); };
  ui.sendInputEvent({ type: 'mouseDown', ...point(1, 9.5), button: 'left', clickCount: 1 }); ui.sendInputEvent({ type: 'mouseUp', ...point(1, 9.5), button: 'left', clickCount: 1 }); await wait(400);
  check('karta tıklamak düzenleyiciyi açar', (await js("document.querySelector('.studio').innerText")).includes('Kartı düzenle'), await js("document.querySelector('.studio').innerText"));
  await shot('ayar-kart');
  const chosen = after.find(c => c.x <= 1 && c.x + c.w > 1 && c.y <= 9.5 && c.y + c.h > 9.5);
  await editor('Notlar iç kartını ekle'); await wait(350);
  check('iç kart eklenir', cardOf(chosen.id).types.at(-1) === 'notes', cardOf(chosen.id));
  await editor('Bu karta özel not'); await wait(350);
  check('iç kart ayarı yazılır', cardOf(chosen.id).options?.notes?.own === true, cardOf(chosen.id));
  await js("(()=>{const i=[...document.querySelectorAll('.editor input')].find(i=>i.getAttribute('aria-label')==='Başlık');i.value='Alışveriş';i.dispatchEvent(new Event('input',{bubbles:true}))})()"); await wait(500);
  check('iç kart başlığı değişir', cardOf(chosen.id).options.notes.title === 'Alışveriş', cardOf(chosen.id));
  await editor('Notlar öne'); await wait(350);
  check('iç kart sırası değişir', cardOf(chosen.id).types.at(-2) === 'notes', cardOf(chosen.id));
  await shot('ayar-ic-kart');
  await editor('Notlar çıkar'); await wait(350);
  check('iç kart çıkarılır', !cardOf(chosen.id).types.includes('notes'), cardOf(chosen.id));
  const ghosts = () => js("[...document.querySelectorAll('section[inert]')].filter(s => getComputedStyle(s).visibility === 'hidden').flatMap(s => [...s.querySelectorAll('.slide')]).filter(s => getComputedStyle(s).visibility !== 'hidden').length");
  check('geçilen sayfadan iz kalmaz', (await ghosts()) === 0, await ghosts());
  check('tek içerikli kart boş kalmaz', (await js("[...document.querySelectorAll('[data-page=home] .card')].filter(c => c.querySelectorAll('.slide').length === 1 && c.querySelector('.slide').style.visibility === 'hidden').length")) === 0);
  const width = cardOf(chosen.id).w;
  await editor('Genişlik azalt'); await wait(350);
  check('kart boyutu adım adım değişir', cardOf(chosen.id).w === width - 1, cardOf(chosen.id));
  for (const [tab, name] of [['Kilit ekranı', 'ayar-kilit'], ['Hareket', 'ayar-hareket']]) {
    await click(tab); await wait(400);
    const l = await layout();
    check(`${tab} ayarları taşmıyor`, !l.bad.length, l);
    await shot(name);
  }
  await go('Yeni sayfa'); await wait(200);
  check('yeni sayfa kartı gösterir', (await js("document.querySelector('section:not([inert])').innerText")).includes('Diş randevusu'));
  const pages = panel.state.config.pages;
  await js(`window.panel.call('saveConfig', { pages: ${JSON.stringify([...pages, { id: 'w1', type: 'web', name: 'Site', url: `${base}/sayfa` }])} })`); await wait(300);
  await go('Site'); await wait(1200);
  check('web sayfası açılır', view()?.getVisible() && view().webContents.getURL() === `${base}/sayfa`);
  await js(`window.panel.call('saveConfig', { pages: ${JSON.stringify(pages)} })`); await wait(500);
  check('silinen sayfanın belleği bırakılır', panel.views.all().length === 0);
  const denied = await js("window.panel.call('yokBoyleBirSey').then(r=>!r.ok)");
  check('bilinmeyen istek reddedilir', denied);

  // Spotify cihaz menüsü
  await js(`window.panel.call('saveConfig', { pages: ${JSON.stringify(pages.map(p => (p.id === 'home' ? { ...p, cards: before } : p)))} })`);
  await go('Ana sayfa'); await wait(300);
  await js("document.querySelector('.spotify [aria-haspopup=menu]').click()"); await wait(500);
  check('cihaz menüsü açılır', (await js("document.querySelector('.devices').innerText")).includes('Hoparlör'));
  await shot('spotify-cihazlar');
  await js("document.querySelector('.devices [aria-label=Kapat]').click()");
  for (const kind of ['silk', 'contour', 'stars', 'music', 'none']) { await js(`window.panel.call('saveConfig', { background: '${kind}', accent: '#ec2913' })`); await wait(900); await shot(`arka-${kind}`); }
  await js("window.panel.call('saveConfig', { background: 'aurora' })");

  // Spotify görünümleri
  await go('Ana sayfa'); await wait(600);
  check('ambiyans kapağı gösterir', await js("Boolean(document.querySelector('.spotify.ambient .air img') && document.querySelector('.spotify.ambient .haze.moving'))"));
  const classic = panel.state.config.pages.map(p => (p.id === 'home' ? { ...p, cards: p.cards.map(c => (c.types.includes('spotify') ? { ...c, options: { spotify: { theme: 'classic' } } } : c)) } : p));
  const tall = panel.state.config.pages.map(p => (p.id === 'home' ? { ...p, cards: [{ id: 'spotify', types: ['spotify'], x: 0, y: 0, w: 4, h: 12 }, { id: 'wide', types: ['notes'], x: 4, y: 0, w: 8, h: 12 }] } : p));
  const plain = panel.state.config.pages;
  await js(`window.panel.call('saveConfig', { pages: ${JSON.stringify(classic)} })`); await wait(700); await shot('spotify-klasik');
  await js(`window.panel.call('saveConfig', { pages: ${JSON.stringify(tall)} })`); await wait(1200); await shot('spotify-dik');
  await js(`window.panel.call('saveConfig', { pages: ${JSON.stringify(plain)} })`); await wait(400);

  // Hızlı menü: kısa sayfaya geçince imleç menünün dışında kalmaz
  await js("window.panel.call('bluetooth', false)"); await wait(200);
  const tileAt = async text => js(`(()=>{const r=[...document.querySelectorAll('.menu button')].find(b=>b.textContent.startsWith(${JSON.stringify(text)})).getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
  const corner = await js("(()=>{const r=document.querySelector('.corner .clock').getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()");
  ui.sendInputEvent({ type: 'mouseMove', x: 600, y: 400 }); await wait(60);
  ui.sendInputEvent({ type: 'mouseMove', ...corner }); await wait(700);
  const target = await tileAt('Bluetooth');
  ui.sendInputEvent({ type: 'mouseMove', ...target }); await wait(60);
  for (const type of ['mouseDown', 'mouseUp']) ui.sendInputEvent({ type, ...target, button: 'left', clickCount: 1 });
  await wait(200); ui.sendInputEvent({ type: 'mouseMove', x: target.x + 1, y: target.y }); await wait(900);
  check('Bluetooth menüsü açık kalır', await js("document.querySelector('.menu').classList.contains('open') && document.querySelector('.menu').innerText.includes('Bluetooth kapalı')"));
  await shot('menu-bluetooth');
  ui.sendInputEvent({ type: 'mouseMove', x: 600, y: 400 }); await wait(700);
  check('uzaklaşınca menü kapanır', !(await js("document.querySelector('.menu').classList.contains('open')")));
  await js("window.panel.call('bluetooth', true)");

  // OBS: sınama sunucusuna bağlanır
  const studio = await fakeObs('sinama', panel.state.art.image);
  await go('Yayın'); await shot('yayin-bagsiz');
  await js("window.panel.call('link', 'obs', ['sinama'])");
  await js(`window.panel.call('saveConfig', { obsHost: '127.0.0.1', obsPort: ${studio.port} })`); await wait(1200);
  check('OBS bağlanır', panel.state.obs.on && (await js("document.querySelectorAll('.scene').length")) === 5, panel.state.obs);
  await click('Sohbet'); await wait(400);
  check('sahne değişir', studio.s.scene === 'Sohbet');
  await click('Yayını başlat'); await wait(150);
  check('yayın tek basışta başlamaz', !studio.s.stream);
  await click('Emin misin?'); await wait(500);
  check('yayın onayla başlar', studio.s.stream && await js("Boolean(document.querySelector('.output.live'))"));
  await click('Kaydı başlat'); await wait(500);
  check('kayıt başlar', studio.s.record && (await js("document.querySelector('.output.tape').innerText")).includes('1:0'), await js("document.querySelector('.outputs').innerText"));
  check('önizleme kapalıyken görüntü istenmez', !studio.s.log.includes('GetSourceScreenshot'));
  await click('Akıcı'); await wait(700);
  check('önizleme açılır', await js("Boolean(document.querySelector('.watch img'))"));
  const studioLayout = await layout();
  check('yayın sayfası taşmıyor', !studioLayout.bad.length, studioLayout);
  await shot('yayin-canli');
  const frames = async () => { const count = () => studio.s.log.filter(t => t === 'GetSourceScreenshot').length; const from = count(); await wait(2100); return count() - from; };
  const slow = await frames();
  check('yayında akıcı önizleme yavaşlar', slow <= 2, slow);
  studio.s.stream = studio.s.record = false; studio.s.event('StreamStateChanged'); await wait(600);
  const fast = await frames();
  check('yayın yokken önizleme akıcı', fast >= 14 && fast <= 23, fast);

  // Yayındayken Kick oynatıcısı
  panel.player.base = `${base}/`;
  await js("window.panel.call('saveConfig', { streamPlatform: 'kick', kickChannel: 'sayfa' })");
  panel.publish({ live: { known: true, live: true, viewers: 12, game: 'Deneme', title: 'Yayın', since: Date.now() } }); await wait(1400);
  const kickView = () => panel.views.pages.get('kick')?.item.view;
  check('Kick görüntüsü açılır', kickView()?.getVisible() && kickView().webContents.getURL().startsWith(`${base}/sayfa?`) && kickView().webContents.isAudioMuted(), kickView()?.webContents.getURL());
  const [real, hole] = [kickView().getBounds(), await js("(()=>{const r=document.querySelector('.watch').getBoundingClientRect();return{x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.width),height:Math.round(r.height)}})()")];
  check('Kick görüntüsü yerine oturur', JSON.stringify(real) === JSON.stringify(hole), [real, hole]);
  check('Kick açıkken OBS görüntüsü istenmez', (await frames()) === 0);
  await shot('yayin-kick');
  await go('Ana sayfa'); await wait(700);
  check('sayfadan çıkınca Kick kapanır', !kickView());
  await go('Yayın'); await wait(900);
  check('dönünce Kick yeniden açılır', Boolean(kickView()?.getVisible()));
  panel.publish({ live: { known: true, live: false } }); await wait(900);
  check('yayın bitince Kick kapanır', !kickView() && (await frames()) >= 14);
  await go('Ana sayfa'); await wait(600); const asked = studio.s.log.filter(t => t === 'GetSourceScreenshot').length; await wait(2600);
  check('sayfadan çıkınca önizleme durur', studio.s.log.filter(t => t === 'GetSourceScreenshot').length === asked);
  check('OBS parolası arayüze gitmez', !JSON.stringify(panel.state).includes('sinama'));
  studio.stop(); await wait(400);
  check('OBS kapanınca anlaşılır', panel.state.obs.on === false);
  await js("window.panel.call('saveConfig', { obsHost: '', obsPreview: 0 })");

  // Uzaktan yönetim
  const { port, token } = panel.remote;
  const url = `http://127.0.0.1:${port}`;
  const post = (body, headers = {}) => fetch(`${url}/api/call`, { method: 'POST', headers, body: JSON.stringify(body) });
  check('anahtarsız istek reddedilir', (await post(['init'])).status === 401 && (await fetch(`${url}/api/stream`)).status === 401);
  check('yabancı alan adı reddedilir', await new Promise(done => http.get({ port, host: '127.0.0.1', path: '/ui/index.html', headers: { host: 'kotu.example' } }, res => done(res.statusCode === 403))));
  check('dosyalar dışarı sızmaz', (await Promise.all(['/main/main.js', '/ui/..%2fmain/config.js', '/package.json', '/ui/%2e%2e/main/main.js'].map(p => fetch(url + p)))).every(res => res.status === 404));
  const auth = { authorization: `Bearer ${token}` };
  check('uzaktan ayar değişir', (await (await post(['saveConfig', { notes: 'uzaktan' }], auth)).json()).ok && panel.state.config.notes === 'uzaktan');
  check('uzaktan yerleşim değiştirilemez', !(await (await post(['page', 'x', null], auth)).json()).ok);
  const far = new BrowserWindow({ width: 1280, height: 760, show: false, webPreferences: { sandbox: true, partition: 'uzak', backgroundThrottling: false } });
  const farJs = code => far.webContents.executeJavaScript(code);
  far.setPosition(panel.window.getPosition()[0], 0);
  far.showInactive();
  await far.loadURL(`${url}/ui/index.html#${token}`); await wait(2000);
  check('panel başka tarayıcıda açılır', await farJs("document.querySelector('[aria-current=page]')?.textContent") === 'Ana sayfa');
  check('anahtar adres çubuğunda kalmaz', !(await farJs('location.href')).includes(token));
  await shot('uzaktan', far.webContents);
  await farJs("[...document.querySelectorAll('.nav button')].find(b=>b.textContent==='Tarayıcı').click()"); await wait(1200);
  await js(`window.panel.call('browse', '${base}/uzak')`); await wait(2000);
  check('uzaktaki site sayfası Coral ekranında açılır', (await page()) === 'Tarayıcı' && view()?.getVisible());
  check('site görüntüsü uzağa gelir', await farJs("Boolean(document.querySelector('.far img')?.naturalWidth > 300)"));
  await view().webContents.executeJavaScript("document.body.innerHTML='<input id=a style=\"position:fixed;inset:0;width:100%;height:100%\">'");
  const type = event => farJs(`window.panel.call('viewInput', ${JSON.stringify(event)})`);
  await type({ type: 'click', x: 0.5, y: 0.5 }); await wait(150); await type({ type: 'text', text: 'merhaba ğ@' }); await type({ type: 'key', key: 'Backspace' }); await wait(200);
  check('uzaktan yazı yazılır', await view().webContents.executeJavaScript("document.querySelector('input').value") === 'merhaba ğ', await view().webContents.executeJavaScript("document.querySelector('input').value"));
  await shot('uzaktan-tarayici', far.webContents);
  far.destroy();
  await js("window.panel.call('browserQuit')");
  await go('Ana sayfa');

  await wait(3600);
  check('imleç 3 saniyede gizlenir', panel.state.cursorHidden && await js("getComputedStyle(document.querySelector('.screen')).cursor") === 'none');
  await js("window.panel.call('activity')"); await wait(200);
  check('hareketle geri gelir', !panel.state.cursorHidden);
  // Kilit ekranı
  const lock = patch => js(`window.panel.call('saveConfig', { lock: ${JSON.stringify(patch)} })`);
  const key = async (code, char) => { ui.sendInputEvent({ type: 'keyDown', keyCode: code }); if (char) ui.sendInputEvent({ type: 'char', keyCode: char }); ui.sendInputEvent({ type: 'keyUp', keyCode: code }); await wait(180); };
  const music = () => js("document.querySelector('.track')?.getAttribute('aria-label')");
  const gone = () => js("!document.querySelector('.night')");
  panel.window.focus(); ui.focus();
  await js("window.panel.call('sleep')"); await wait(1500); await shot('gece');
  check('kilit ekranı', await js("Boolean(document.querySelector('.night'))"));
  const cells = await js("[...document.querySelectorAll('.night .cells i')].map(i=>Math.round(i.getBoundingClientRect().width*10))");
  check('saat rakamları aynı genişlikte', cells.length === 5 && cells[0] === cells[1] && cells[1] === cells[3] && cells[3] === cells[4], cells);
  const middle = () => js("JSON.stringify(document.querySelector('.night .time').getBoundingClientRect())");
  const stood = await middle(); await js("(()=>{const i=document.querySelectorAll('.night .cells i');i[0].textContent='1';i[1].textContent='1';i[4].textContent='8'})()");
  check('rakam değişince saat yerinde kalır', stood === await middle());
  await js("document.querySelector('.track').click()"); await wait(250);
  check('şarkıya tıklayınca durur, kilit açılmaz', (await music()) === 'Müziği çal' && panel.state.night, await music());
  await key('Space', ' ');
  check('boşluk tuşu müziği sürdürür', (await music()) === 'Müziği duraklat' && panel.state.night, await music());
  await key('Space', ' ');
  check('boşluk tuşu yeniden durdurur', (await music()) === 'Müziği çal' && panel.state.night, await music());
  await js("document.querySelector('.night').click()"); await wait(120);
  check('tıklayınca animasyonla açılır', !panel.state.night && await js("document.querySelector('.night')?.className.includes('out-lift')"));
  await wait(1000);
  check('animasyondan sonra kaybolur', await gone());
  for (const open of ['iris', 'curtain', 'blinds', 'zoom', 'mist', 'fade']) {
    await lock({ open, pace: 12 }); panel.setNight(true); await wait(1000);
    await js("document.querySelector('.night').click()"); await wait(620); await shot(`acilis-${open}`); await wait(1000);
    check(`açılış ${open}`, await gone());
  }
  await lock({ open: 'none' }); panel.setNight(true); await wait(400); await js("document.querySelector('.night').click()"); await wait(200);
  check('animasyonsuz açılış', await gone());
  await lock({ clock: 'stacked', place: 'left', back: 'scene', weather: true, event: true, note: 'Su iç', color: 'white', seconds: true }); panel.setNight(true); await wait(1300); await shot('kilit-manzara');
  await lock({ clock: 'analog', back: 'panel', seconds: true, color: 'warm' }); await wait(900); await shot('kilit-kollu');
  await lock({ place: 'corner', back: 'cover', size: 80, weight: 700 }); await wait(900); await shot('kilit-kose');
  await lock({}); await key('A'); await wait(1100);
  check('herhangi bir tuş açar', !panel.state.night && await gone());

  // Kilit şifresi
  const set = value => js(`window.panel.call('lockPin', '${value}').then(r => r.ok)`);
  check('kısa şifre reddedilir', !(await set('12')));
  check('şifre kaydedilir', (await set('4825')) && panel.state.linked.lockPin === 4);
  check('şifre düz metin saklanmaz', !fs.readFileSync(path.join(app.getPath('userData'), 'secrets.json'), 'utf8').includes('4825'));
  panel.setNight(true); await wait(900); await js("document.querySelector('.night').click()"); await wait(400);
  check('tıklayınca şifre sorulur', panel.state.night && await js("Boolean(document.querySelector('.pad'))"));
  for (const n of ['1', '1', '1', '1']) await key(n, n);
  await wait(400); await shot('kilit-sifre');
  check('yanlış şifre açmaz', panel.state.night && (await js("document.querySelector('.pad').innerText")).includes('Yanlış'));
  await js("[...document.querySelectorAll('.digits-pad button')].find(b=>b.textContent==='4').click()"); await wait(150);
  for (const n of ['8', '2', '5']) await key(n, n);
  await wait(1200);
  check('doğru şifre açar', !panel.state.night && await gone());
  panel.setNight(true); await wait(300);
  check('bilgisayardan şifresiz açılır', (await (await post(['wake'], auth)).json()).ok && !panel.state.night);
  await set(''); await wait(100);
  check('şifre kaldırılır', panel.state.linked.lockPin === 0);

  // Önizleme ve tasarruf modu
  await go('Ayarlar'); await click('Kilit ekranı'); await wait(300); await click('Tam ekran dene'); await wait(900);
  check('önizleme kilitlemeden açılır', !panel.state.night && !(await gone()));
  await js("document.querySelector('.night').click()"); await wait(1000);
  check('önizleme kapanır', await gone());
  await go('Ana sayfa');
  panel.publish({ control: { ...panel.state.control, profile: 'power-saver' } }); await wait(400);
  check('tasarrufta süsler durur', await js("document.body.classList.contains('calm') && !document.querySelector('.glow')"));
  await js("window.panel.call('saveConfig', { saverCalm: false })"); await wait(300);
  check('istenirse tasarrufta da sürer', !(await js("document.body.classList.contains('calm')")));
  check('konsol temiz', !logs.length, logs);
  server.close();
}

main().catch(error => { failed++; console.error(error); }).finally(() => { console.log(failed ? `${failed} sorun` : 'Tümü geçti'); console.log(out); app.exit(failed ? 1 : 0); });
