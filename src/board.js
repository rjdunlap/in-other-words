// Crossword geometry. A word is { id, w, x, y, d } with d 0 = across, 1 = down.
// Coordinates are centred on 0,0 so the land can grow without moving anything.
const key = (x, y) => x * 1000 + y;

export function buildGrid(words) {
  const cells = new Map();
  for (const word of words) {
    for (let i = 0; i < word.w.length; i++) {
      const x = word.x + (word.d ? 0 : i);
      const y = word.y + (word.d ? i : 0);
      let c = cells.get(key(x, y));
      if (!c) cells.set(key(x, y), (c = { x, y, ch: word.w[i], ids: [null, null] }));
      c.ids[word.d] = word.id;
    }
  }
  return cells;
}
export const cellAt = (grid, x, y) => grid.get(key(x, y));

/** Pairs of words that cross, as [idA, idB]. */
export function findLinks(grid) {
  const out = [];
  for (const c of grid.values()) if (c.ids[0] !== null && c.ids[1] !== null) out.push([c.ids[0], c.ids[1]]);
  return out;
}

/**
 * Try one position. Words may only touch by crossing, or by growing over a
 * shorter word (LOG becomes LOGGER). Returns null when the position is illegal.
 */
export function checkPlacement(grid, w, x, y, d, radius) {
  const dx = d ? 0 : 1;
  const dy = d ? 1 : 0;
  const n = w.length;
  const ex = x + dx * (n - 1);
  const ey = y + dy * (n - 1);
  if (x < -radius || y < -radius || ex > radius || ey > radius) return null;
  if (cellAt(grid, x - dx, y - dy) || cellAt(grid, ex + dx, ey + dy)) return null;
  const needs = [];
  const crosses = [];
  const absorbs = new Set();
  for (let i = 0; i < n; i++) {
    const cx = x + dx * i;
    const cy = y + dy * i;
    const c = cellAt(grid, cx, cy);
    if (c) {
      if (c.ch !== w[i]) return null;
      if (c.ids[d] !== null) absorbs.add(c.ids[d]);
      if (c.ids[1 - d] !== null) crosses.push(c.ids[1 - d]);
    } else {
      if (cellAt(grid, cx + dy, cy + dx) || cellAt(grid, cx - dy, cy - dx)) return null;
      needs.push(w[i]);
    }
  }
  if (!needs.length) return null;
  return { w, x, y, d, needs, crosses, absorbs: [...absorbs] };
}

export function countLetters(letters) {
  const m = {};
  for (const l of letters) m[l] = (m[l] || 0) + 1;
  return m;
}
/** Letters in `needs` that `have` cannot supply. */
export function missingLetters(needs, have) {
  const left = { ...have };
  const out = [];
  for (const l of needs) { if (left[l] > 0) left[l]--; else out.push(l); }
  return out;
}

/** Every legal position for a word, ignoring whether the rack can supply it. */
export function allPlacements(grid, w, radius) {
  const out = [];
  if (!grid.size) {
    const start = -Math.floor((w.length - 1) / 2);
    for (const d of [0, 1]) {
      const p = checkPlacement(grid, w, d ? 0 : start, d ? start : 0, d, radius);
      if (p) out.push(p);
    }
    return out;
  }
  const seen = new Set();
  for (const c of grid.values()) {
    for (let i = w.indexOf(c.ch); i >= 0; i = w.indexOf(c.ch, i + 1)) {
      for (let d = 0; d < 2; d++) {
        const x = c.x - (d ? 0 : i);
        const y = c.y - (d ? i : 0);
        const k = key(x, y) * 2 + d;
        if (seen.has(k)) continue;
        seen.add(k);
        const p = checkPlacement(grid, w, x, y, d, radius);
        if (p) out.push(p);
      }
    }
  }
  return out;
}
