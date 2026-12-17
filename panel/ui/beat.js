// Ekran sürücüsü bir kareyi reddedince pencere yöneticisi sonsuza dek bekleyebiliyor: panel çalışır ama görüntü donar.
// Burada birkaç saniyede bir tek bir piksel değiştirilir. Kareler gelmiyorsa ana sürece haber verilir, o da ekranı canlandırır.
const EVERY = 4000;
const MISSES = 2; // art arda bu kadar yoklamada kare gelmezse görüntü donmuş sayılır

export function watchFrames(report) {
  const dot = document.createElement('i');
  dot.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;z-index:99;pointer-events:none;background:#000';
  document.body.append(dot);
  let waiting = false;
  let misses = 0;
  let bright = false;
  setInterval(() => {
    if (waiting) {
      misses++;
      if (misses >= MISSES) report(true);
      return;
    }
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      if (misses >= MISSES) report(false);
      misses = 0;
      bright = !bright;
      dot.style.background = bright ? '#020202' : '#000';
    });
  }, EVERY);
}
