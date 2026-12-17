// Card layout. When a card moves, cards in the way first slide to the nearest free spot and shrink if there is no room.
export const COLS = 12;
export const ROWS = 12;
const MIN = 2;

const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = c => c.x >= 0 && c.y >= 0 && c.x + c.w <= COLS && c.y + c.h <= ROWS;

export const fits = (card, cards) => inside(card) && !cards.some(c => c.id !== card.id && overlaps(c, card));

export function freeSpot(cards) {
  for (const [w, h] of [[4, 4], [3, 4], [4, 3], [3, 3], [2, 3], [2, 2]]) {
    for (let y = 0; y + h <= ROWS; y++) for (let x = 0; x + w <= COLS; x++) if (fits({ id: '', x, y, w, h }, cards)) return { x, y, w, h };
  }
  return null;
}

// Finds the free area closest to the card's original place and size.
function nearest(card, placed) {
  let best = null;
  let lowest = Infinity;
  for (let h = card.h; h >= MIN; h--) {
    for (let w = card.w; w >= MIN; w--) {
      // What matters is how much of the card is lost. Sliding away is better than shrinking.
      const shrink = 24 * (1 - (w * h) / (card.w * card.h));
      if (shrink >= lowest) continue;
      for (let y = 0; y + h <= ROWS; y++) {
        for (let x = 0; x + w <= COLS; x++) {
          // If the far edge of a shrunken card stays in place, this does not count as sliding.
          const dx = Math.min(Math.abs(x - card.x), Math.abs(x + w - card.x - card.w));
          const dy = Math.min(Math.abs(y - card.y), Math.abs(y + h - card.y - card.h));
          const cost = shrink + (dx + dy) * 0.8;
          if (cost >= lowest) continue;
          const spot = { ...card, x, y, w, h };
          if (placed.some(c => overlaps(c, spot))) continue;
          best = spot;
          lowest = cost;
        }
      }
    }
  }
  return best;
}

// cards: the layout before dragging started, moved: the new state of the moved card. Returns null if it does not fit.
export function arrange(cards, moved) {
  if (!inside(moved)) return null;
  const others = cards.filter(c => c.id !== moved.id);
  const pushed = others.filter(c => overlaps(c, moved)).sort((a, b) => b.w * b.h - a.w * a.h);
  const calm = others.filter(c => !overlaps(c, moved));
  const placed = [moved, ...calm];
  for (const card of pushed) {
    const spot = nearest(card, placed);
    if (!spot) return null;
    placed.push(spot);
  }
  return cards.map(c => placed.find(p => p.id === c.id));
}
