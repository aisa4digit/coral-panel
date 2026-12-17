import { html, useEffect, useRef } from './lib.js';

// Draws a soft backdrop from the album cover. The blur is computed once on a small canvas,
// while scaling and slow drifting are left to the GPU. No heavy filter runs on every frame.
const SIZE = 72;

export function Haze({ image, moving }) {
  const canvas = useRef(null);
  useEffect(() => {
    let alive = true;
    const picture = new Image();
    picture.onload = () => {
      const g = canvas.current?.getContext('2d');
      if (!alive || !g) return;
      g.filter = 'blur(7px) saturate(1.35)';
      // The image is drawn larger than the canvas so that the edges do not darken.
      g.drawImage(picture, -14, -14, SIZE + 28, SIZE + 28);
    };
    picture.src = image;
    return () => { alive = false; };
  }, [image]);
  return html`<canvas key=${image} ref=${canvas} class=${`haze ${moving ? 'moving' : ''}`} width=${SIZE} height=${SIZE} aria-hidden="true"></canvas>`;
}
