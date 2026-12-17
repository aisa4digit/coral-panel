// If the display driver rejects a frame, the window manager may wait forever: the panel runs but the picture is frozen.
// A single pixel changes every few seconds here. If frames do not arrive, the main process is told and revives the screen.
const EVERY = 4000;
const MISSES = 2; // the picture counts as frozen after this many checks in a row without a frame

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
