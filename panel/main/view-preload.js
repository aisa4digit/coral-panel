'use strict';
// Web sitelerinin içinde çalışır. Siteye hiçbir yetki açmaz, yalnızca iki şeyi panele bildirir:
// yatay kaydırma hareketi ve imlecin kıpırdaması.
const { ipcRenderer } = require('electron');

let mine = null;
let sum = { x: 0, y: 0 };
let timer;
let lastActivity = 0;

// Altındaki öğe yatay kaydırılabiliyorsa hareket siteye aittir.
function scrollsSideways(event) {
  for (const node of event.composedPath()) {
    if (!(node instanceof Element) || node.scrollWidth <= node.clientWidth + 1) continue;
    const root = node === document.scrollingElement;
    const overflow = getComputedStyle(node).overflowX;
    if (root ? overflow === 'hidden' || overflow === 'clip' : overflow !== 'auto' && overflow !== 'scroll') continue;
    const room = event.deltaX > 0 ? node.scrollWidth - node.clientWidth - node.scrollLeft : node.scrollLeft;
    if (room > 1) return true;
  }
  return false;
}

// Hareketin kime ait olduğu ilk birkaç pikselde belli olur, hareket bitene kadar değişmez.
window.addEventListener('wheel', event => {
  if (!event.isTrusted || event.ctrlKey) return;
  clearTimeout(timer);
  timer = setTimeout(() => { mine = null; sum = { x: 0, y: 0 }; }, 150);
  let delta = event.deltaX;
  if (mine === null) {
    sum.x += event.deltaX;
    sum.y += event.deltaY;
    if (Math.hypot(sum.x, sum.y) < 10) return;
    mine = Math.abs(sum.x) > Math.abs(sum.y) * 1.3 && !scrollsSideways(event);
    delta = sum.x;
  }
  if (mine) ipcRenderer.send('view:drag', delta);
}, { capture: true, passive: true });

function activity(event) {
  if (!event.isTrusted) return;
  const now = Date.now();
  if (now - lastActivity < 250) return;
  lastActivity = now;
  ipcRenderer.send('view:activity', event.type !== 'wheel' && event.type !== 'keydown');
}
for (const name of ['mousemove', 'mousedown', 'keydown', 'wheel']) window.addEventListener(name, activity, { capture: true, passive: true });
