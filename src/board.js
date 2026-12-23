// The letter board. `cells` maps "x,y" to { c: letter, h: height of the stack }.
// Words are not stored: they are whatever runs of two or more letters read across
// or down, and every run must be a real word. Coordinates are centred on 0,0 so
// the board can grow without moving anything.
export const MAX_HEIGHT = 5;
const key = (x, y) => `${x},${y}`;
export const cellAt = (cells, x, y) => cells[key(x, y)];

// Trying every spot for a word looks up cells thousands of times, so keep a flat copy.
const SPAN = 40; // wider than any board, so neighbours never wrap
const flatCache = new WeakMap();
function flat(cells) {
  let f = flatCache.get(cells);
  if (!f) {
    f = new Array(SPAN * SPAN).fill(undefined);
    for (const k in cells) { const [x, y] = k.split(',').map(Number); f[(y + SPAN / 2) * SPAN + x + SPAN / 2] = cells[k]; }
    flatCache.set(cells, f);
  }
  return f;
}

/** The run through a cell in direction d (0 across, 1 down), or null for a lone letter. */
function runAt(get, x, y, d) {
  const dx = d ? 0 : 1;
  const dy = d ? 1 : 0;
  while (get(x - dx, y - dy)) { x -= dx; y -= dy; }
  let w = '';
  for (let cx = x, cy = y, c; (c = get(cx, cy)); cx += dx, cy += dy) w += c;
  return w.length > 1 ? { w, x, y, d } : null;
}

/** Every word on the board, with its total stacked levels and the words it crosses. */
export function readBoard(cells) {
  const get = (x, y) => cells[key(x, y)]?.c;
  const words = [];
  const at = {}; // "x,y" -> [across word, down word]
  for (const k in cells) {
    const [x, y] = k.split(',').map(Number);
    for (let d = 0; d < 2; d++) {
      if (get(x - (d ? 0 : 1), y - (d ? 1 : 0))) continue;
      const run = runAt(get, x, y, d);
      if (!run) continue;
      run.stack = 0;
      run.crosses = [];
      words.push(run);
      for (let i = 0; i < run.w.length; i++) {
        const ck = key(x + (d ? 0 : i), y + (d ? i : 0));
        run.stack += cells[ck].h - 1;
        (at[ck] ||= [null, null])[d] = run;
      }
    }
  }
  for (const k in at) { const [a, b] = at[k]; if (a && b) { a.crosses.push(b.w); b.crosses.push(a.w); } }
  return { words, at };
}

/**
 * Try a word in one position. Matching letters are used as they are, other letters are
 * covered, and every word that results must be real. `ice` marks squares that cannot be used.
 * Returns null when it is not allowed.
 */
export function tryPlace(cells, w, x, y, d, radius, isWord, ice = {}) {
  const dx = d ? 0 : 1;
  const dy = d ? 1 : 0;
  const n = w.length;
  if (x < -radius || y < -radius || x + dx * (n - 1) > radius || y + dy * (n - 1) > radius) return null;
  const grid = flat(cells);
  const cell = (cx, cy) => grid[(cy + SPAN / 2) * SPAN + cx + SPAN / 2];
  const old = (cx, cy) => cell(cx, cy)?.c;
  if (old(x - dx, y - dy) || old(x + dx * n, y + dy * n)) return null;
  const needs = [];
  const kept = [];
  const changed = [];
  let covers = 0;
  let stack = 0;
  let joined = false;
  for (let i = 0; i < n; i++) {
    const cx = x + dx * i;
    const cy = y + dy * i;
    const c = cell(cx, cy);
    if (ice[key(cx, cy)]) return null;
    if (c || cell(cx + dy, cy + dx) || cell(cx - dy, cy - dx)) joined = true;
    if (c?.c === w[i]) { kept.push(i); stack += c.h - 1; continue; }
    if (c) { if (c.h >= MAX_HEIGHT) return null; covers++; stack += c.h; }
    needs.push(w[i]);
    changed.push(i);
  }
  if (!needs.length || (!joined && Object.keys(cells).length)) return null;
  // Words along the same line: replaced, but never covered whole in one go.
  const replaces = [];
  for (let i = 0; i < n; i++) {
    if (!old(x + dx * i, y + dy * i) || (i && old(x + dx * (i - 1), y + dy * (i - 1)))) continue;
    const run = runAt(old, x + dx * i, y + dy * i, d);
    if (!run) continue;
    if (!kept.some((k) => k >= i && k < i + run.w.length)) return null;
    replaces.push(run.w);
  }
  // Words across the line: new or changed by the letters just laid.
  const now = (cx, cy) => {
    const i = d ? (cx === x ? cy - y : -1) : (cy === y ? cx - x : -1);
    return i >= 0 && i < n ? w[i] : old(cx, cy);
  };
  const made = [];
  const crosses = [];
  for (let i = 0; i < n; i++) {
    const cx = x + dx * i;
    const cy = y + dy * i;
    const run = runAt(now, cx, cy, 1 - d);
    if (!run) continue;
    crosses.push(run.w);
    if (!changed.includes(i)) continue;
    if (!isWord(run.w)) return null;
    made.push({ from: old(cx, cy) ? runAt(old, cx, cy, 1 - d)?.w || null : null, to: run.w });
  }
  return { w, x, y, d, needs, kept, covers, stack, replaces, made, crosses };
}

/** Every allowed position for a word. */
export function allPlacements(cells, w, radius, isWord, ice) {
  const out = [];
  if (!Object.keys(cells).length) {
    const start = -Math.floor((w.length - 1) / 2);
    for (const d of [0, 1]) { const p = tryPlace(cells, w, d ? 0 : start, d ? start : 0, d, radius, isWord, ice); if (p) out.push(p); }
    return out;
  }
  for (let a = -radius; a <= radius; a++) {
    for (let b = -radius; b <= radius - w.length + 1; b++) {
      for (let d = 0; d < 2; d++) { const p = tryPlace(cells, w, d ? a : b, d ? b : a, d, radius, isWord, ice); if (p) out.push(p); }
    }
  }
  return out;
}

/** The allowed positions that use a given letter already on the board. Much quicker than trying them all. */
export function placementsUsing(cells, letter, w, radius, isWord, ice) {
  const out = [];
  for (const k in cells) {
    if (cells[k].c !== letter) continue;
    const [x, y] = k.split(',').map(Number);
    for (let i = w.indexOf(letter); i >= 0; i = w.indexOf(letter, i + 1)) {
      for (let d = 0; d < 2; d++) { const p = tryPlace(cells, w, x - (d ? 0 : i), y - (d ? i : 0), d, radius, isWord, ice); if (p) out.push(p); }
    }
  }
  return out;
}

/** The iced squares that touch a placement, and so would thaw. */
export function thawedBy(ice, p) {
  const out = new Set();
  for (let i = 0; i < p.w.length; i++) {
    const x = p.x + (p.d ? 0 : i);
    const y = p.y + (p.d ? i : 0);
    for (const k of [key(x + 1, y), key(x - 1, y), key(x, y + 1), key(x, y - 1)]) if (ice[k]) out.add(k);
  }
  return [...out];
}

/** The board after a placement. */
export function lay(cells, p) {
  const next = { ...cells };
  [...p.w].forEach((c, i) => {
    if (p.kept.includes(i)) return;
    const k = key(p.x + (p.d ? 0 : i), p.y + (p.d ? i : 0));
    next[k] = { c, h: (cells[k]?.h || 0) + 1 };
  });
  return next;
}

/** The board without one word, keeping letters that other words use. Null if the rest would not hold up. */
export function lift(cells, w, isWord) {
  const { words, at } = readBoard(cells);
  const run = words.find((r) => r.w === w);
  if (!run) return null;
  const next = { ...cells };
  for (let i = 0; i < w.length; i++) {
    const k = key(run.x + (run.d ? 0 : i), run.y + (run.d ? i : 0));
    if (!at[k][1 - run.d]) delete next[k];
  }
  const before = new Set(words.map((r) => r.w)); // these may stay, even if the dictionary has since dropped them
  return readBoard(next).words.every((r) => before.has(r.w) || isWord(r.w)) ? next : null;
}
