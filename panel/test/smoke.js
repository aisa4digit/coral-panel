'use strict';
// Opens the panel with sample data in an off-screen window, tries the gestures and takes screenshots.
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
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` ${JSON.stringify(detail)}`}`); };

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
  // Sends small events in a row, like a real two-finger gesture.
  const swipe = async (selector, x, y = 0, parts = 10) => { for (let i = 0; i < parts; i++) { await wheel(selector, x / parts, y / parts); await wait(12); } await wait(1000); };
  const click = label => js(`(()=>{const b=[...document.querySelectorAll('section:not([inert]) button')].find(b=>b.textContent.trim()===${JSON.stringify(label)});if(!b)throw new Error('No such button: '+${JSON.stringify(label)});b.click()})()`);
  // Finds elements that overflow or stay empty on the visible page.
  const layout = () => js(`(()=>{const s=document.querySelector('section:not([inert])');const bad=[];for(const e of s.querySelectorAll('*')){if(e.closest('svg')||e.closest('.slide:not(.now)')||/INPUT|TEXTAREA/.test(e.tagName))continue;const c=getComputedStyle(e);if(c.display==='inline'||c.overflowY==='auto'||c.textOverflow==='ellipsis'||e.matches('.talk,.card,.fit,.time,.digits,.digits *,.spotify,.slot,.board,.board *,.sky,.mini,.mini *,.fill,.air'))continue;if(e.scrollWidth-e.clientWidth>2||e.scrollHeight-e.clientHeight>9)bad.push([e.className||e.tagName,e.scrollWidth-e.clientWidth,e.scrollHeight-e.clientHeight,e.textContent.slice(0,30)])}return {text:s.innerText.length,bad}})()`);
  await wait(900);

  check('start page', (await page()) === 'Home', await page());
  for (const name of ['Home', 'GitHub', 'Stream', 'Browser', 'Server', 'Settings']) {
    await go(name);
    await wait(400);
    const l = await layout();
    check(`${name} is filled and does not overflow`, l.text > 40 && !l.bad.length, l);
    await shot(`page-${name.replace(/\s/g, '-')}`);
  }
  await click('Appearance'); await wait(200); await shot('settings-appearance');
  await click('Mouse'); await wait(300);
  const light = "[...document.querySelectorAll('.opt')].find(s => s.textContent.includes('Light that follows')).querySelector('button')";
  const lit = () => js("Boolean(document.querySelector('.glow'))");
  const wasLit = await lit();
  await js(`${light}.click()`); await wait(300);
  check('pointer light turns off', wasLit && !(await lit()) && panel.state.config.pointerLight === false);
  await js(`${light}.click()`); await wait(300);
  check('pointer light turns back on', (await lit()) && panel.state.config.pointerLight === true);
  await click('White'); await wait(300);
  check('panel pointer changes', await js("(()=>{const v=document.documentElement.style.getPropertyValue('--cursor');return v.includes('svg')&&CSS.supports('cursor',v)})()"));
  for (const [tab, name] of [['Mouse', 'settings-mouse'], ['Network and sound', 'settings-network'], ['System', 'settings-system']]) {
    await click(tab); await wait(500);
    const l = await layout();
    check(`${tab} settings do not overflow`, !l.bad.length && l.text > 120, l);
    await shot(name);
  }
  await js("window.panel.call('saveConfig', { pointerStyle: 'system' })");
  await click('Display'); await wait(200); await shot('settings-display');
  await click('Connections'); await wait(200); await click('StreamNo channel'); await wait(200); await click('Kick'); await wait(300); await shot('settings-connections');
  check('Kick is selected', panel.state.config.streamPlatform === 'kick');

  await go('Home');
  await wheel('.screen', 60, 0); await wait(40);
  const follow = await js("document.querySelector('[data-page=home]').style.transform");
  check('page follows the finger', /translate3d\(-\d/.test(follow), follow);
  check('cursor and clicks pause while swiping', await js("document.querySelector('.screen').hasAttribute('data-moving') && getComputedStyle(document.querySelector('main')).pointerEvents === 'none'"));
  await wait(1000);
  check('unfinished swipe returns', (await page()) === 'Home' && !(await js("document.querySelector('.screen').hasAttribute('data-moving')")), await page());
  await swipe('.screen', 320);
  check('short swipe does not change the page', (await page()) === 'Home', await page());
  await swipe('.screen', 900);
  check('horizontal swipe moves one page', (await page()) === 'GitHub', await page());
  await swipe('.screen', -900);
  check('swipe back', (await page()) === 'Home', await page());
  await swipe('.screen', 12, 0, 1);
  check('small movement returns', (await page()) === 'Home', await page());
  await wheel('.screen', 120, 0); await wait(1000);
  check('wheel notch moves one page', (await page()) === 'GitHub', await page());
  await wheel('.screen', -120, 0); await wait(1000);
  const second = () => js("[...document.querySelectorAll('.card')].map(c=>[...c.querySelectorAll('.slide')].findIndex(s=>s.classList.contains('now')))");
  const center = "article.card:nth-child(3)";
  await swipe(center, 260);
  check('swiping right moves through the inner cards', (await second())[2] === 1 && (await page()) === 'Home', [await second(), await page()]);
  await swipe(center, 260);
  check('inner cards reach the end', (await second())[2] === 2 && (await page()) === 'Home', await second());
  await swipe(center, 900);
  check('page changes after the last inner card', (await second())[2] === 2 && (await page()) === 'GitHub', [await second(), await page()]);
  await swipe('.screen', -900); await swipe(center, -260); await swipe(center, -260);
  check('swiping left returns to the first inner card', (await second())[2] === 0 && (await page()) === 'Home', [await second(), await page()]);
  await swipe(center, 0, 260);
  check('vertical scroll changes the card', (await second())[2] === 1 && (await page()) === 'Home', await second());
  await shot('home-chat');
  await swipe(center, 0, -260);
  panel.publish({ live: { known: true, live: true, since: Date.now() - 754000, viewers: 12, title: 'Test', game: 'Game' } }); await wait(600);
  check('chat opens when the stream starts', (await second())[2] === 1, await second());
  panel.publish({ live: { known: true, live: false } }); await wait(300);
  check('returns when the stream ends', (await second())[2] === 0, await second());

  // A site that forbids embedding
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html', 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" });
    res.end(`<title>Test ${req.url}</title><body style="height:3000px;background:#bde"><h1>Real site ${req.url}</h1><a href="/two" target="_blank">new</a>`);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  await go('Browser');
  check('browser starts closed', !panel.state.browser.open && panel.views.memory() === 0);
  await js(`window.panel.call('browse', '${base}/one')`); await wait(1500);
  const view = () => panel.views.active()?.view;
  check('site opens in a real view', view()?.getVisible() && panel.state.browser.url === `${base}/one`, panel.state.browser);
  check('view fits its slot', view()?.getBounds().width > 1700 && view()?.getBounds().y > 150, view()?.getBounds());
  check('close button is visible', await js("Boolean(document.querySelector('[aria-label=\"Close the browser\"]'))"));
  check('memory is measured', panel.views.memory() > 1e6, panel.views.memory());
  await shot('browser-open');
  const site = view().webContents;
  check('site cannot see the panel bridge', await site.executeJavaScript('typeof window.panel === "undefined" && typeof require === "undefined"'));
  await site.executeJavaScript("document.querySelector('a').click()", true); await wait(1200);
  check('new window opens in a tab', panel.state.browser.tabs.length === 2, panel.state.browser.tabs);
  check('site cannot send unauthorized requests', await site.executeJavaScript("typeof process === 'undefined'"));
  // Real input: a touchpad gesture changes the page while it is over a site.
  view().webContents.sendInputEvent({ type: 'mouseMove', x: 400, y: 300 });
  for (let i = 0; i < 9; i++) { view().webContents.sendInputEvent({ type: 'mouseWheel', x: 400, y: 300, deltaX: -110, deltaY: 0, canScroll: true }); await wait(14); } await wait(1400);
  check('swiping over a site changes the page', (await page()) !== 'Browser', await page());
  check('site is hidden on another page', panel.views.all().every(i => !i.view.getVisible()));
  await go('Browser');
  for (let i = 0; i < 20 && !view()?.getVisible(); i++) await wait(150);
  check('site is visible again after returning', view()?.getVisible());

  // Quick menu
  await js("document.querySelector('.corner').dispatchEvent(new PointerEvent('pointerenter'))"); await wait(900);
  check('quick menu opens', panel.state.menuOpen && await js("document.querySelector('.menu').classList.contains('open')"));
  check('site is replaced by its snapshot while the menu is open', !view()?.getVisible() && await js("Boolean(document.querySelector('.still'))"));
  await shot('menu');
  const text = () => js("document.querySelector('.menu').innerText");
  const tap = label => js(`[...document.querySelectorAll('.menu button')].find(b=>b.textContent.startsWith(${JSON.stringify(label)})).click()`);
  await tap('Bluetooth'); await wait(400); await shot('menu-bluetooth');
  check('bluetooth devices', (await text()).includes('Living room'), await text());
  await js("document.querySelector('.menu [aria-label=\"Back\"]').click()"); await wait(200);
  await tap('Wi-Fi'); await wait(400); await tap('Turn off'); await wait(200);
  check('turning off Wi-Fi asks for confirmation', panel.state.control.wifi.on && (await text()).includes('Yes, turn off'));
  await js("document.querySelector('.corner').dispatchEvent(new PointerEvent('pointerleave'))"); await wait(800);
  check('menu closes', !panel.state.menuOpen && await js("getComputedStyle(document.querySelector('.menu')).visibility") === 'hidden');
  check('site returns when the menu closes', view()?.getVisible());

  await js("document.querySelector('[aria-label=\"Close the browser\"]').click()"); await wait(600);
  check('close button frees the memory', !panel.state.browser.open && panel.views.all().length === 0 && panel.views.memory() === 0);

  // Settings
  await js("window.panel.call('saveConfig', { accent: '#1e90ff' })"); await wait(200);
  check('accent color', await js("getComputedStyle(document.documentElement).getPropertyValue('--ac')") === '#1e90ff');
  await go('Settings'); await click('Pages'); await click('Add a card page'); await wait(400); await click('Calendar'); await wait(400);
  const added = panel.state.config.pages.find(p => p.name === 'New page');
  check('card is added to the new page', added?.cards[0]?.types[0] === 'calendar', added);
  await shot('settings-layout');
  // Dragging cards: the moved card pushes the others aside.
  await js("[...document.querySelectorAll('section:not([inert]) button')].find(b=>b.textContent==='Home').click()"); await wait(300);
  const before = structuredClone(panel.state.config.pages[0].cards);
  const spot = await js("(()=>{const r=document.querySelector('.board').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()");
  const z = panel.window.webContents.getZoomFactor();
  const point = (cx, cy) => ({ x: Math.round((spot.x + (spot.w * cx) / 12) * z), y: Math.round((spot.y + (spot.h * cy) / 12) * z) });
  ui.sendInputEvent({ type: 'mouseMove', ...point(9, 2) });
  ui.sendInputEvent({ type: 'mouseDown', ...point(9, 2), button: 'left', clickCount: 1 }); await wait(60);
  for (const cx of [8, 6, 4, 3, 2]) { ui.sendInputEvent({ type: 'mouseMove', ...point(cx, 2), button: 'left', modifiers: ['leftbuttondown'] }); await wait(60); }
  await wait(250); await shot('settings-dragging');
  ui.sendInputEvent({ type: 'mouseUp', ...point(2, 2), button: 'left', clickCount: 1 }); await wait(500);
  const after = panel.state.config.pages[0].cards;
  check('dragged card makes room', after.find(c => c.id === 'spotify').x === 0 && JSON.stringify(after) !== JSON.stringify(before), after);
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  check('cards do not overlap', after.length === before.length && !after.some((a, i) => after.some((b, j) => i < j && hit(a, b))), after);

  // Detailed card editing
  const editor = label => js(`(()=>{const b=[...document.querySelectorAll('.studio button')].find(b=>b.getAttribute('aria-label')===${JSON.stringify(label)});if(!b)throw new Error('No such button: '+${JSON.stringify(label)});b.click()})()`);
  const cardOf = id => panel.state.config.pages[0].cards.find(c => c.id === id);
  const pickBlock = async text => { await js(`(()=>{const b=[...document.querySelectorAll('.block>div')].find(b=>b.textContent.includes(${JSON.stringify(text)}));const r=b.getBoundingClientRect();for(const type of ['pointerdown','pointerup'])b.dispatchEvent(new PointerEvent(type,{bubbles:true,button:0,pointerId:1,clientX:r.x+9,clientY:r.y+9}))})()`).catch(() => {}); await wait(250); };
  ui.sendInputEvent({ type: 'mouseDown', ...point(1, 9.5), button: 'left', clickCount: 1 }); ui.sendInputEvent({ type: 'mouseUp', ...point(1, 9.5), button: 'left', clickCount: 1 }); await wait(400);
  check('clicking a card opens the editor', (await js("document.querySelector('.studio').innerText")).includes('Edit card'), await js("document.querySelector('.studio').innerText"));
  await shot('settings-card');
  const chosen = after.find(c => c.x <= 1 && c.x + c.w > 1 && c.y <= 9.5 && c.y + c.h > 9.5);
  await editor('Add inner card Notes'); await wait(350);
  check('inner card is added', cardOf(chosen.id).types.at(-1) === 'notes', cardOf(chosen.id));
  await editor('Separate note for this card'); await wait(350);
  check('inner card option is saved', cardOf(chosen.id).options?.notes?.own === true, cardOf(chosen.id));
  await js("(()=>{const i=[...document.querySelectorAll('.editor input')].find(i=>i.getAttribute('aria-label')==='Title');i.value='Shopping';i.dispatchEvent(new Event('input',{bubbles:true}))})()"); await wait(500);
  check('inner card title changes', cardOf(chosen.id).options.notes.title === 'Shopping', cardOf(chosen.id));
  await editor('Move Notes forward'); await wait(350);
  check('inner card order changes', cardOf(chosen.id).types.at(-2) === 'notes', cardOf(chosen.id));
  await shot('settings-inner-card');
  await editor('Remove Notes'); await wait(350);
  check('inner card is removed', !cardOf(chosen.id).types.includes('notes'), cardOf(chosen.id));
  const ghosts = () => js("[...document.querySelectorAll('section[inert]')].filter(s => getComputedStyle(s).visibility === 'hidden').flatMap(s => [...s.querySelectorAll('.slide')]).filter(s => getComputedStyle(s).visibility !== 'hidden').length");
  check('no trace of the page passed over', (await ghosts()) === 0, await ghosts());
  check('card with a single content is not empty', (await js("[...document.querySelectorAll('[data-page=home] .card')].filter(c => c.querySelectorAll('.slide').length === 1 && c.querySelector('.slide').style.visibility === 'hidden').length")) === 0);
  const width = cardOf(chosen.id).w;
  await editor('Decrease Width'); await wait(350);
  check('card size changes step by step', cardOf(chosen.id).w === width - 1, cardOf(chosen.id));
  for (const [tab, name] of [['Lock screen', 'settings-lock'], ['Motion', 'settings-motion']]) {
    await click(tab); await wait(400);
    const l = await layout();
    check(`${tab} settings do not overflow`, !l.bad.length, l);
    await shot(name);
  }
  await go('New page'); await wait(200);
  check('new page shows the card', (await js("document.querySelector('section:not([inert])').innerText")).includes('Dentist appointment'));
  const pages = panel.state.config.pages;
  await js(`window.panel.call('saveConfig', { pages: ${JSON.stringify([...pages, { id: 'w1', type: 'web', name: 'Site', url: `${base}/page` }])} })`); await wait(300);
  await go('Site'); await wait(1200);
  check('web page opens', view()?.getVisible() && view().webContents.getURL() === `${base}/page`);
  await js(`window.panel.call('saveConfig', { pages: ${JSON.stringify(pages)} })`); await wait(500);
  check('memory of the deleted page is freed', panel.views.all().length === 0);
  const denied = await js("window.panel.call('yokBoyleBirSey').then(r=>!r.ok)");
  check('unknown request is refused', denied);

  // Spotify device menu
  await js(`window.panel.call('saveConfig', { pages: ${JSON.stringify(pages.map(p => (p.id === 'home' ? { ...p, cards: before } : p)))} })`);
  await go('Home'); await wait(300);
  await js("document.querySelector('.spotify [aria-haspopup=menu]').click()"); await wait(500);
  check('device menu opens', (await js("document.querySelector('.devices').innerText")).includes('Speaker'));
  await shot('spotify-devices');
  await js("document.querySelector('.devices [aria-label=Close]').click()");
  for (const kind of ['silk', 'contour', 'stars', 'music', 'none']) { await js(`window.panel.call('saveConfig', { background: '${kind}', accent: '#ec2913' })`); await wait(900); await shot(`arka-${kind}`); }
  await js("window.panel.call('saveConfig', { background: 'aurora' })");

  // Spotify looks
  await go('Home'); await wait(600);
  check('ambient look shows the cover', await js("Boolean(document.querySelector('.spotify.ambient .air img') && document.querySelector('.spotify.ambient .haze.moving'))"));
  const classic = panel.state.config.pages.map(p => (p.id === 'home' ? { ...p, cards: p.cards.map(c => (c.types.includes('spotify') ? { ...c, options: { spotify: { theme: 'classic' } } } : c)) } : p));
  const tall = panel.state.config.pages.map(p => (p.id === 'home' ? { ...p, cards: [{ id: 'spotify', types: ['spotify'], x: 0, y: 0, w: 4, h: 12 }, { id: 'wide', types: ['notes'], x: 4, y: 0, w: 8, h: 12 }] } : p));
  const plain = panel.state.config.pages;
  await js(`window.panel.call('saveConfig', { pages: ${JSON.stringify(classic)} })`); await wait(700); await shot('spotify-classic');
  await js(`window.panel.call('saveConfig', { pages: ${JSON.stringify(tall)} })`); await wait(1200); await shot('spotify-tall');
  await js(`window.panel.call('saveConfig', { pages: ${JSON.stringify(plain)} })`); await wait(400);

  // Quick menu: the cursor does not end up outside the menu after moving to a shorter page
  await js("window.panel.call('bluetooth', false)"); await wait(200);
  const tileAt = async text => js(`(()=>{const r=[...document.querySelectorAll('.menu button')].find(b=>b.textContent.startsWith(${JSON.stringify(text)})).getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
  const corner = await js("(()=>{const r=document.querySelector('.corner .clock').getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()");
  ui.sendInputEvent({ type: 'mouseMove', x: 600, y: 400 }); await wait(60);
  ui.sendInputEvent({ type: 'mouseMove', ...corner }); await wait(700);
  const target = await tileAt('Bluetooth');
  ui.sendInputEvent({ type: 'mouseMove', ...target }); await wait(60);
  for (const type of ['mouseDown', 'mouseUp']) ui.sendInputEvent({ type, ...target, button: 'left', clickCount: 1 });
  await wait(200); ui.sendInputEvent({ type: 'mouseMove', x: target.x + 1, y: target.y }); await wait(900);
  check('Bluetooth menu stays open', await js("document.querySelector('.menu').classList.contains('open') && document.querySelector('.menu').innerText.includes('Bluetooth is off')"));
  await shot('menu-bluetooth');
  ui.sendInputEvent({ type: 'mouseMove', x: 600, y: 400 }); await wait(700);
  check('menu closes after moving away', !(await js("document.querySelector('.menu').classList.contains('open')")));
  await js("window.panel.call('bluetooth', true)");

  // OBS: connects to the test server
  const studio = await fakeObs('secret-test', panel.state.art.image);
  await go('Stream'); await shot('stream-offline');
  await js("window.panel.call('link', 'obs', ['secret-test'])");
  await js(`window.panel.call('saveConfig', { obsHost: '127.0.0.1', obsPort: ${studio.port} })`); await wait(1200);
  check('OBS connects', panel.state.obs.on && (await js("document.querySelectorAll('.scene').length")) === 5, panel.state.obs);
  await click('Chat'); await wait(400);
  check('scene changes', studio.s.scene === 'Chat');
  await click('Start stream'); await wait(150);
  check('stream does not start with a single press', !studio.s.stream);
  await click('Are you sure?'); await wait(500);
  check('stream starts after confirmation', studio.s.stream && await js("Boolean(document.querySelector('.output.live'))"));
  await click('Start recording'); await wait(500);
  check('recording starts', studio.s.record && (await js("document.querySelector('.output.tape').innerText")).includes('1:0'), await js("document.querySelector('.outputs').innerText"));
  check('no picture is requested while the preview is off', !studio.s.log.includes('GetSourceScreenshot'));
  await click('Smooth'); await wait(700);
  check('preview opens', await js("Boolean(document.querySelector('.watch img'))"));
  const studioLayout = await layout();
  check('stream page does not overflow', !studioLayout.bad.length, studioLayout);
  await shot('stream-live');
  const frames = async () => { const count = () => studio.s.log.filter(t => t === 'GetSourceScreenshot').length; const from = count(); await wait(2100); return count() - from; };
  const slow = await frames();
  check('smooth preview slows down while live', slow <= 2, slow);
  studio.s.stream = studio.s.record = false; studio.s.event('StreamStateChanged'); await wait(600);
  const fast = await frames();
  check('preview is smooth while not live', fast >= 14 && fast <= 23, fast);

  // Kick player while live
  panel.player.base = `${base}/`;
  await js("window.panel.call('saveConfig', { streamPlatform: 'kick', kickChannel: 'page' })");
  panel.publish({ live: { known: true, live: true, viewers: 12, game: 'Test', title: 'Stream', since: Date.now() } }); await wait(1400);
  const kickView = () => panel.views.pages.get('kick')?.item.view;
  check('Kick picture opens', kickView()?.getVisible() && kickView().webContents.getURL().startsWith(`${base}/page?`) && kickView().webContents.isAudioMuted(), kickView()?.webContents.getURL());
  const [real, hole] = [kickView().getBounds(), await js("(()=>{const r=document.querySelector('.watch').getBoundingClientRect();return{x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.width),height:Math.round(r.height)}})()")];
  check('Kick picture fits its slot', JSON.stringify(real) === JSON.stringify(hole), [real, hole]);
  check('no OBS picture is requested while Kick is open', (await frames()) === 0);
  await shot('stream-kick');
  await go('Home'); await wait(700);
  check('Kick closes when leaving the page', !kickView());
  await go('Stream'); await wait(900);
  check('Kick reopens when returning', Boolean(kickView()?.getVisible()));
  panel.publish({ live: { known: true, live: false } }); await wait(900);
  check('Kick closes when the stream ends', !kickView() && (await frames()) >= 14);
  await go('Home'); await wait(600); const asked = studio.s.log.filter(t => t === 'GetSourceScreenshot').length; await wait(2600);
  check('preview stops when leaving the page', studio.s.log.filter(t => t === 'GetSourceScreenshot').length === asked);
  check('OBS password does not reach the UI', !JSON.stringify(panel.state).includes('secret-test'));
  studio.stop(); await wait(400);
  check('closing OBS is noticed', panel.state.obs.on === false);
  await js("window.panel.call('saveConfig', { obsHost: '', obsPreview: 0 })");

  // Remote control
  const { port, token } = panel.remote;
  const url = `http://127.0.0.1:${port}`;
  const post = (body, headers = {}) => fetch(`${url}/api/call`, { method: 'POST', headers, body: JSON.stringify(body) });
  check('request without a key is refused', (await post(['init'])).status === 401 && (await fetch(`${url}/api/stream`)).status === 401);
  check('foreign domain name is refused', await new Promise(done => http.get({ port, host: '127.0.0.1', path: '/ui/index.html', headers: { host: 'kotu.example' } }, res => done(res.statusCode === 403))));
  check('files do not leak out', (await Promise.all(['/main/main.js', '/ui/..%2fmain/config.js', '/package.json', '/ui/%2e%2e/main/main.js'].map(p => fetch(url + p)))).every(res => res.status === 404));
  const auth = { authorization: `Bearer ${token}` };
  check('a setting changes remotely', (await (await post(['saveConfig', { notes: 'remote' }], auth)).json()).ok && panel.state.config.notes === 'remote');
  check('layout cannot be changed remotely', !(await (await post(['page', 'x', null], auth)).json()).ok);
  const far = new BrowserWindow({ width: 1280, height: 760, show: false, webPreferences: { sandbox: true, partition: 'uzak', backgroundThrottling: false } });
  const farJs = code => far.webContents.executeJavaScript(code);
  far.setPosition(panel.window.getPosition()[0], 0);
  far.showInactive();
  await far.loadURL(`${url}/ui/index.html#${token}`); await wait(2000);
  check('panel opens in another browser', await farJs("document.querySelector('[aria-current=page]')?.textContent") === 'Home');
  check('key does not stay in the address bar', !(await farJs('location.href')).includes(token));
  await shot('remote', far.webContents);
  await farJs("[...document.querySelectorAll('.nav button')].find(b=>b.textContent==='Browser').click()"); await wait(1200);
  await js(`window.panel.call('browse', '${base}/uzak')`); await wait(2000);
  check('remote site page opens on the Coral screen', (await page()) === 'Browser' && view()?.getVisible());
  check('site picture reaches the remote side', await farJs("Boolean(document.querySelector('.far img')?.naturalWidth > 300)"));
  await view().webContents.executeJavaScript("document.body.innerHTML='<input id=a style=\"position:fixed;inset:0;width:100%;height:100%\">'");
  const type = event => farJs(`window.panel.call('viewInput', ${JSON.stringify(event)})`);
  await type({ type: 'click', x: 0.5, y: 0.5 }); await wait(150); await type({ type: 'text', text: 'hello ğ@' }); await type({ type: 'key', key: 'Backspace' }); await wait(200);
  check('text is typed remotely', await view().webContents.executeJavaScript("document.querySelector('input').value") === 'hello ğ', await view().webContents.executeJavaScript("document.querySelector('input').value"));
  await shot('remote-browser', far.webContents);
  far.destroy();
  await js("window.panel.call('browserQuit')");
  await go('Home');

  await wait(3600);
  check('cursor hides after 3 seconds', panel.state.cursorHidden && await js("getComputedStyle(document.querySelector('.screen')).cursor") === 'none');
  await js("window.panel.call('activity')"); await wait(200);
  check('returns with movement', !panel.state.cursorHidden);
  // Lock screen
  const lock = patch => js(`window.panel.call('saveConfig', { lock: ${JSON.stringify(patch)} })`);
  const key = async (code, char) => { ui.sendInputEvent({ type: 'keyDown', keyCode: code }); if (char) ui.sendInputEvent({ type: 'char', keyCode: char }); ui.sendInputEvent({ type: 'keyUp', keyCode: code }); await wait(180); };
  const music = () => js("document.querySelector('.track')?.getAttribute('aria-label')");
  const gone = () => js("!document.querySelector('.night')");
  panel.window.focus(); ui.focus();
  await js("window.panel.call('sleep')"); await wait(1500); await shot('night');
  check('lock screen', await js("Boolean(document.querySelector('.night'))"));
  const cells = await js("[...document.querySelectorAll('.night .cells i')].map(i=>Math.round(i.getBoundingClientRect().width*10))");
  check('clock digits have equal width', cells.length === 5 && cells[0] === cells[1] && cells[1] === cells[3] && cells[3] === cells[4], cells);
  const middle = () => js("JSON.stringify(document.querySelector('.night .time').getBoundingClientRect())");
  const stood = await middle(); await js("(()=>{const i=document.querySelectorAll('.night .cells i');i[0].textContent='1';i[1].textContent='1';i[4].textContent='8'})()");
  check('clock stays in place when a digit changes', stood === await middle());
  await js("document.querySelector('.track').click()"); await wait(250);
  check('clicking the song pauses it without unlocking', (await music()) === 'Play music' && panel.state.night, await music());
  await key('Space', ' ');
  check('space key resumes the music', (await music()) === 'Pause music' && panel.state.night, await music());
  await key('Space', ' ');
  check('space key pauses again', (await music()) === 'Play music' && panel.state.night, await music());
  await js("document.querySelector('.night').click()"); await wait(120);
  check('a click unlocks with the animation', !panel.state.night && await js("document.querySelector('.night')?.className.includes('out-lift')"));
  await wait(1000);
  check('disappears after the animation', await gone());
  for (const open of ['iris', 'curtain', 'blinds', 'zoom', 'mist', 'fade']) {
    await lock({ open, pace: 12 }); panel.setNight(true); await wait(1000);
    await js("document.querySelector('.night').click()"); await wait(620); await shot(`unlock-${open}`); await wait(1000);
    check(`unlock ${open}`, await gone());
  }
  await lock({ open: 'none' }); panel.setNight(true); await wait(400); await js("document.querySelector('.night').click()"); await wait(200);
  check('unlock without animation', await gone());
  await lock({ clock: 'stacked', place: 'left', back: 'scene', weather: true, event: true, note: 'Drink water', color: 'white', seconds: true }); panel.setNight(true); await wait(1300); await shot('lock-scenery');
  await lock({ clock: 'analog', back: 'panel', seconds: true, color: 'warm' }); await wait(900); await shot('lock-analog');
  await lock({ place: 'corner', back: 'cover', size: 80, weight: 700 }); await wait(900); await shot('lock-corner');
  await lock({}); await key('A'); await wait(1100);
  check('any key unlocks', !panel.state.night && await gone());

  // Lock PIN
  const set = value => js(`window.panel.call('lockPin', '${value}').then(r => r.ok)`);
  check('short PIN is refused', !(await set('12')));
  check('PIN is saved', (await set('4825')) && panel.state.linked.lockPin === 4);
  check('PIN is not stored as plain text', !fs.readFileSync(path.join(app.getPath('userData'), 'secrets.json'), 'utf8').includes('4825'));
  panel.setNight(true); await wait(900); await js("document.querySelector('.night').click()"); await wait(400);
  check('a click asks for the PIN', panel.state.night && await js("Boolean(document.querySelector('.pad'))"));
  for (const n of ['1', '1', '1', '1']) await key(n, n);
  await wait(400); await shot('lock-pin');
  check('wrong PIN does not unlock', panel.state.night && (await js("document.querySelector('.pad').innerText")).includes('Wrong'));
  await js("[...document.querySelectorAll('.digits-pad button')].find(b=>b.textContent==='4').click()"); await wait(150);
  for (const n of ['8', '2', '5']) await key(n, n);
  await wait(1200);
  check('correct PIN unlocks', !panel.state.night && await gone());
  panel.setNight(true); await wait(300);
  check('opens from the PC without a PIN', (await (await post(['wake'], auth)).json()).ok && !panel.state.night);
  await set(''); await wait(100);
  check('PIN is removed', panel.state.linked.lockPin === 0);

  // Preview and power saver
  await go('Settings'); await click('Lock screen'); await wait(300); await click('Try full screen'); await wait(900);
  check('preview opens without locking', !panel.state.night && !(await gone()));
  await js("document.querySelector('.night').click()"); await wait(1000);
  check('preview closes', await gone());
  await go('Home');
  panel.publish({ control: { ...panel.state.control, profile: 'power-saver' } }); await wait(400);
  check('decorations stop in power saver', await js("document.body.classList.contains('calm') && !document.querySelector('.glow')"));
  await js("window.panel.call('saveConfig', { saverCalm: false })"); await wait(300);
  check('they continue in power saver if wanted', !(await js("document.body.classList.contains('calm')")));
  check('console is clean', !logs.length, logs);
  server.close();
}

main().catch(error => { failed++; console.error(error); }).finally(() => { console.log(failed ? `${failed} problems` : 'All passed'); console.log(out); app.exit(failed ? 1 : 0); });
