import { html, useEffect, useRef } from './lib.js';

// Albüm kapağından yumuşak bir zemin çizer. Bulanıklık küçük bir tuvalde bir kez hesaplanır,
// büyütme ve yavaş salınım ekran kartına kalır. Böylece her karede ağır bir süzgeç çalışmaz.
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
      // Kenarlar kararmasın diye resim tuvalden taşacak biçimde çizilir.
      g.drawImage(picture, -14, -14, SIZE + 28, SIZE + 28);
    };
    picture.src = image;
    return () => { alive = false; };
  }, [image]);
  return html`<canvas key=${image} ref=${canvas} class=${`haze ${moving ? 'moving' : ''}`} width=${SIZE} height=${SIZE} aria-hidden="true"></canvas>`;
}
