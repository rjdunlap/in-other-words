// Game state and every action a player can take. No DOM in here.
import { buildGrid, allPlacements, countLetters, missingLetters } from './board.js';
import { evaluate, bottleneck, growWords, hasRoot, ROOTS } from './engine.js';
import { isWord, meaning, meaningfulWords } from './lexicon.js';

export const SAVE_VERSION = 1;
const FREQ = { A: 8, B: 2, C: 3, D: 4, E: 11, F: 2, G: 3, H: 3, I: 7, J: 1, K: 2, L: 5, M: 3, N: 6, O: 7, P: 3, Q: 0.3, R: 6, S: 4, T: 6, U: 3, V: 1.2, W: 2.5, X: 1, Y: 2, Z: 0.7 };
const VOWELS = 'AEIOU';

export const UPGRADES = {
  wood: { name: 'Sharper saws', text: 'Wood words ×1.3', cur: 'char', cost: 12, grow: 2.3, after: 3 },
  fire: { name: 'Bigger bellows', text: 'Fire words ×1.3', cur: 'ink', cost: 10, grow: 2.3, after: 3 },
  ink: { name: 'Finer press', text: 'Ink words ×1.3', cur: 'ink', cost: 10, grow: 2.3, after: 3 },
  post: { name: 'Faster post', text: 'Letters arrive 25% faster', cur: 'char', cost: 15, grow: 1.9, max: 8, after: 3 },
  rack: { name: 'Longer rack', text: 'Hold one more letter', cur: 'ink', cost: 20, grow: 2.4, max: 4, after: 4 },
  land: { name: 'More land', text: 'One more row and column on every side', cur: 'wood', cost: 60, grow: 3, max: 3, after: 4 },
};

const onBoard = (s, f, n = 1) => s.words.filter((w) => meaning(w.w).family === f).length >= n;
const linked = (g, f) => [...g.ev.info.values()].some((i) => i.family === f && i.links.length);
/** The unfolding. Each step reveals one idea; `family` steers the letters you are dealt. */
export const GOALS = [
  { text: 'Spell something that gives wood, like TREE', family: 'wood', done: (g) => onBoard(g.s, 'wood') },
  { text: 'Cross it with something hot, to make char', family: 'fire', done: (g) => onBoard(g.s, 'fire') },
  { text: 'Cross in a word about writing, to make ink', family: 'ink', done: (g) => onBoard(g.s, 'ink') },
  { text: 'Buy something in the workshop', done: (g) => Object.values(g.s.up).some((n) => n > 0) },
  { text: 'Cross a word with something fast or big', family: 'boost', done: (g) => linked(g, 'boost') },
  { text: 'Tap wood to hold it, then buy more land', done: (g) => g.s.up.land > 0 },
  { text: 'Water a word: cross it with rain or a river', family: 'water', done: (g) => linked(g, 'water') },
  { text: 'A word that shines brings letters faster', family: 'light', done: (g) => onBoard(g.s, 'light') },
  { text: 'Grow a word: LOG can become LOGS', done: (g) => g.s.words.some((w) => w.grown) },
  { text: 'Publish your first volume', done: (g) => g.canPublish() },
  { text: 'Publish, and choose a root to keep', done: (g) => g.s.volume > 1 },
];

export function newState() {
  return {
    v: SAVE_VERSION, words: [], nextId: 1, rack: [...'TAREXEO'],
    res: { wood: 0, char: 0, ink: 0 }, hold: { wood: false, char: false },
    up: { wood: 0, fire: 0, ink: 0, post: 0, rack: 0, land: 0 },
    lexicon: {}, roots: [], volume: 1, inkMade: 0, goal: 0, letterTimer: 0, redraws: 0, played: 0, t: 0,
  };
}

export class Game {
  constructor(state, rng = Math.random) {
    this.s = state || newState();
    this.rng = rng;
    this.history = [];
    this.refresh();
  }
  get radius() { return 4 + this.s.up.land; }
  get rackSize() { return 7 + this.s.up.rack; }
  get letterSeconds() {
    if (this.s.words.length < 3) return 0.6; // opening a board should be quick
    return 6 / (1.25 ** this.s.up.post * (1 + this.ev.rate.light));
  }
  get publishAt() { return 2000 * 6 ** (this.s.volume - 1); }
  canPublish() { return this.s.inkMade >= this.publishAt; }

  refresh() {
    this.grid = buildGrid(this.s.words);
    this.ev = evaluate(this.s);
    this.options = null;
  }

  // ---- time ----
  tick(dt) {
    const { res, hold } = this.s;
    const { rate } = this.ev;
    res.wood += rate.wood * dt;
    if (!hold.wood) { const n = Math.min(res.wood, rate.fire * dt); res.wood -= n; res.char += n; }
    if (!hold.char) { const n = Math.min(res.char, rate.ink * dt); res.char -= n; res.ink += n; this.s.inkMade += n; }
    this.s.played += dt;
    if (growWords(this.ev, dt)) this.ev = evaluate(this.s);
    let dealt = false;
    if (this.s.rack.length < this.rackSize) {
      this.s.letterTimer += dt;
      while (this.s.letterTimer >= this.letterSeconds && this.s.rack.length < this.rackSize) {
        this.s.letterTimer -= this.letterSeconds;
        this.s.rack.push(this.pickLetter());
        dealt = true;
      }
    } else this.s.letterTimer = 0;
    return dealt;
  }
  /** Catch up after being away. Capped at eight hours. */
  away(seconds) {
    const total = Math.min(seconds, 8 * 3600);
    const before = { ...this.s.res };
    const steps = Math.min(2000, Math.ceil(total));
    for (let i = 0; i < steps; i++) this.tick(total / steps);
    this.advanceGoals();
    return Object.fromEntries(Object.keys(before).map((k) => [k, this.s.res[k] - before[k]]));
  }

  // ---- letters ----
  wantedFamily() {
    const g = GOALS[this.s.goal];
    if (g?.family) return g.family;
    return bottleneck(this.ev.rate);
  }
  /** Meaningful words that fit the board, with the letters the rack still lacks. */
  playable() {
    if (this.options) return this.options;
    const out = [];
    const have = new Set(this.s.words.map((w) => w.w));
    const roots = new Set(this.s.words.map((w) => meaning(w.w).root));
    for (const { w, family, base } of meaningfulWords()) {
      if (have.has(w) || w.length > this.radius * 2 + 1) continue;
      const repeat = roots.has(meaning(w).root);
      for (const p of allPlacements(this.grid, w, this.radius)) out.push({ w, family, base, repeat, p });
    }
    return (this.options = out);
  }
  spellable(family) {
    const have = countLetters(this.s.rack);
    return this.playable().filter((o) => (!family || o.family === family) && !missingLetters(o.p.needs, have).length);
  }
  randomLetter() {
    const vowels = this.s.rack.filter((l) => VOWELS.includes(l)).length;
    const wantVowel = vowels < this.s.rack.length * 0.3;
    const noVowel = vowels > this.s.rack.length * 0.5;
    const pool = Object.keys(FREQ).filter((l) => (VOWELS.includes(l) ? !noVowel : !wantVowel));
    const weight = (l) => FREQ[l] / (1 + 1.5 * this.s.rack.filter((r) => r === l).length);
    let r = this.rng() * pool.reduce((a, l) => a + weight(l), 0);
    for (const l of pool) if ((r -= weight(l)) <= 0) return l;
    return 'E';
  }
  /** Quiet help: letters lean toward finishing a word you actually need. */
  pickLetter() {
    const room = this.rackSize - this.s.rack.length;
    if (room > 4 || this.rng() < 0.3) return this.randomLetter();
    const family = this.wantedFamily();
    if (this.spellable(family).length) return this.randomLetter();
    const have = countLetters(this.s.rack);
    const near = [];
    let best = room + 1;
    for (const o of this.playable()) {
      if (o.family !== family || o.repeat) continue;
      const miss = missingLetters(o.p.needs, have);
      if (miss.length < best) { best = miss.length; near.length = 0; }
      if (miss.length === best) near.push(miss);
    }
    if (!near.length) return this.randomLetter();
    const miss = near[Math.floor(this.rng() * near.length)];
    return miss[Math.floor(this.rng() * miss.length)];
  }
  isStuck() { return this.s.rack.length >= this.rackSize && !this.spellable().length; }
  redrawCost() { return this.s.words.length < 3 || this.isStuck() ? 0 : Math.round(4 * 1.15 ** this.s.redraws); }
  /** A fresh rack always holds at least one word you need. */
  redraw() {
    const cost = this.redrawCost();
    if (this.s.res.ink < cost) return false;
    this.s.res.ink -= cost;
    if (cost) this.s.redraws++;
    this.history = []; // the old letters are gone, so older steps cannot be taken back
    const size = this.s.rack.length;
    const family = this.wantedFamily();
    const fits = this.playable().filter((o) => o.base && !o.repeat && o.p.needs.length <= size);
    const wanted = fits.filter((o) => o.family === family);
    const pool = wanted.length ? wanted : fits;
    this.s.rack = pool.length ? [...pool[Math.floor(this.rng() * pool.length)].p.needs] : [];
    while (this.s.rack.length < size) this.s.rack.push(this.randomLetter());
    this.shuffle();
    return true;
  }
  shuffle() {
    const r = this.s.rack;
    for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  }
  /** One spellable word, leaning toward the current need and toward common words. */
  hint() {
    const family = this.wantedFamily();
    let pool = this.spellable();
    for (const better of [(o) => o.family === family, (o) => !o.repeat, (o) => o.base]) {
      const next = pool.filter(better);
      if (next.length) pool = next;
    }
    return pool.length ? pool[Math.floor(this.rng() * pool.length)] : null;
  }

  // ---- words ----
  /**
   * Where can this spelling go? `anchors` pins letters the player tapped on the board:
   * [{ i, x, y }]. Returns { error } or { options } sorted best first, each with a preview.
   */
  findPlays(w, anchors = []) {
    if (w.length < 2) return { error: '' };
    if (!isWord(w)) return { error: 'Not in the dictionary' };
    if (this.s.words.some((o) => o.w === w)) return { error: 'Already on your board' };
    const have = countLetters(this.s.rack);
    const all = allPlacements(this.grid, w, this.radius);
    let fits = all.filter((p) => !missingLetters(p.needs, have).length);
    if (!fits.length) return { error: all.length ? 'Not enough letters for any spot' : 'No room: words must cross, and may not touch side by side' };
    const pinned = fits.filter((p) => anchors.every((a) => a.x === p.x + (p.d ? 0 : a.i) && a.y === p.y + (p.d ? a.i : 0)));
    if (anchors.length && !pinned.length) return { error: 'It cannot cross there' };
    fits = pinned.map((p) => ({ ...p, preview: this.preview(p) }));
    fits.sort((a, b) => b.preview.score - a.preview.score);
    return { options: fits };
  }
  wordsAfter(p) {
    const grown = p.absorbs.reduce((n, id) => n + 1 + (this.s.words.find((w) => w.id === id).grown || 0), 0);
    const word = { id: this.s.nextId, w: p.w, x: p.x, y: p.y, d: p.d };
    if (grown) word.grown = grown;
    return { word, words: [...this.s.words.filter((w) => !p.absorbs.includes(w.id)), word] };
  }
  preview(p) {
    const { word, words } = this.wordsAfter(p);
    const after = evaluate(this.s, words);
    const it = after.info.get(word.id);
    const rel = (a, b) => (b - a) / (a + 0.3);
    const b = this.ev;
    const water = it.family === 'water' ? it.links.length * 0.3 : 0;
    const score = rel(b.rate.wood, after.rate.wood) + rel(b.rate.fire, after.rate.fire) + rel(b.rate.ink, after.rate.ink)
      + rel(b.rate.light, after.rate.light) * 0.5 + rel(b.capacity, after.capacity) + water;
    return { it, score, before: b, after, linkedTo: it.links.map((id) => after.info.get(id)) };
  }
  place(p) {
    const { word, words } = this.wordsAfter(p);
    const isNew = !(p.w in this.s.lexicon);
    const refunded = hasRoot(this.s, 'RE', p.w);
    this.history.push({ words: this.s.words, give: refunded ? [] : p.needs, take: [], forget: isNew ? p.w : null, what: p.w });
    for (const l of p.needs) this.s.rack.splice(this.s.rack.indexOf(l), 1);
    this.s.words = words;
    this.s.nextId++;
    if (isNew) this.s.lexicon[p.w] = meaning(p.w).family;
    if (refunded) this.s.rack.push(...p.needs);
    this.refresh();
    return { word, isNew };
  }
  remove(id) {
    const before = this.grid;
    const word = this.s.words.find((w) => w.id === id);
    const step = { words: this.s.words, give: [], take: [], forget: null, what: word.w };
    this.history.push(step);
    this.s.words = this.s.words.filter((w) => w.id !== id);
    this.refresh();
    for (const c of before.values()) {
      if (c.ids[word.d] === id && c.ids[1 - word.d] === null && this.s.rack.length < this.rackSize) { this.s.rack.push(c.ch); step.take.push(c.ch); }
    }
    return word;
  }
  /** Take back the last word placed or removed, so rearranging is never a gamble. */
  undo() {
    const h = this.history.pop();
    if (!h) return null;
    this.s.words = h.words;
    this.s.rack.push(...h.give);
    for (const l of h.take) this.s.rack.splice(this.s.rack.lastIndexOf(l), 1);
    if (h.forget) delete this.s.lexicon[h.forget];
    this.refresh();
    return h.what;
  }

  // ---- progress ----
  advanceGoals() {
    let moved = false;
    while (this.s.goal < GOALS.length && GOALS[this.s.goal].done(this)) { this.s.goal++; moved = true; }
    return moved;
  }
  upgradeCost(id) { const u = UPGRADES[id]; return Math.round(u.cost * u.grow ** this.s.up[id]); }
  upgradeMaxed(id) { return UPGRADES[id].max !== undefined && this.s.up[id] >= UPGRADES[id].max; }
  buy(id) {
    const { cur } = UPGRADES[id];
    const cost = this.upgradeCost(id);
    if (this.upgradeMaxed(id) || this.s.res[cur] < cost) return false;
    this.s.res[cur] -= cost;
    this.s.up[id]++;
    this.refresh();
    return true;
  }
  toggleHold(k) { this.s.hold[k] = !this.s.hold[k]; this.refresh(); }
  rootChoices() {
    const left = Object.keys(ROOTS).filter((r) => !this.s.roots.includes(r));
    const start = this.s.volume % Math.max(1, left.length);
    return [...left.slice(start), ...left.slice(0, start)].slice(0, 3);
  }
  /** Start a new volume. The board and stockpiles go; the lexicon and roots stay. */
  publish(root) {
    if (!this.canPublish()) return false;
    const { lexicon, roots, volume, goal, played } = this.s;
    this.s = { ...newState(), lexicon, roots: root ? [...roots, root] : roots, volume: volume + 1, goal: Math.max(goal, 10), played };
    this.s.rack = [];
    this.history = [];
    this.refresh();
    while (this.s.rack.length < this.rackSize) this.s.rack.push(this.randomLetter());
    this.redraw();
    this.advanceGoals();
    return true;
  }
}
