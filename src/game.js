// Game state and every action a player can take. No DOM in here.
import { allPlacements, placementsUsing, lay, lift } from './board.js';
import { evaluate, strength, hasRoot, hasRule, ROOTS, TUNING } from './engine.js';
import { isWord, familiarWords, count, lacking, fits, isFamiliar, LETTER_POINTS } from './lexicon.js';
import { HINT_IDS } from './hints.js';
import { WORLDS, WORLD_IDS, WORLD_PRICES } from './worlds.js';

export const SAVE_VERSION = 3;
const FREQ = { A: 8, B: 2, C: 3, D: 4, E: 11, F: 2, G: 3, H: 3, I: 7, J: 0.7, K: 2, L: 5, M: 3, N: 6, O: 7, P: 3, Q: 0.2, R: 6, S: 5, T: 6, U: 3, V: 1, W: 2.5, X: 0.7, Y: 2, Z: 0.5 };
const VOWELS = 'AEIOU';

export const UPGRADES = {
  type: { name: 'All ink ×1.3', cost: 40, grow: 2.2 },
  pay: { name: 'Spelling pays ×1.4', cost: 60, grow: 2.4 },
  rack: { name: '+1 rack letter', cost: 80, grow: 2.6, max: 4 },
  post: { name: 'Letters and swaps 25% faster', cost: 50, grow: 2, max: 6 },
  help: { name: 'Respell words automatically', cost: 300, grow: 2.5, max: 6 },
  land: { name: 'Bigger board', cost: 150, grow: 4, max: 3 },
};
/** Bought with lead, kept for good. Each one changes how a board plays, not just its numbers. */
export const FOUNDRY = {
  rack: { name: '+1 rack letter', cost: 2, grow: 2, max: 3 },
  keep: { name: 'Bring 3 more words to each board', cost: 1, grow: 2, max: 5 },
  memory: { name: 'Words from past boards +50%', cost: 1, grow: 2, max: 4 },
  craft: { name: 'Crafting 25% cheaper', cost: 2, grow: 2, max: 4 },
  draws: { name: 'Swaps hide longer words', cost: 2, grow: 2.2, max: 3 },
  help: { name: 'Start with automatic respelling', cost: 4, grow: 2, max: 2 },
};
const ROOT_COST = 3;

/** What opens as you spell. Any words count. */
export const UNLOCKS = [
  { id: 'shop', at: 3, text: 'open the workshop' },
];

export const CLUES_SHOWN = 4;

export function newState() {
  return {
    v: SAVE_VERSION,
    // This board:
    words: {}, cells: {}, rack: [...'TAREXEOS'], ink: 0, made: 0, found: 0, solvedNow: 0, simmer: 0, last: null,
    up: { type: 0, pay: 0, rack: 0, post: 0, help: 0, land: 0 }, letterTimer: 0, swapWait: 0, helpTimer: 0,
    aim: null, prev: null, heat: 0, world: 'playground',
    // Kept from board to board:
    lexicon: {}, worlds: ['playground'], did: {}, solved: [], shown: {}, mastered: [], roots: [], lead: 0, board: 1,
    perm: { rack: 0, keep: 0, memory: 0, craft: 0, draws: 0, help: 0 }, played: 0, t: 0,
  };
}

export class Game {
  constructor(state, rng = Math.random) {
    const fresh = newState();
    this.s = state ? { ...fresh, ...state, up: { ...fresh.up, ...state.up }, perm: { ...fresh.perm, ...state.perm } } : fresh;
    if (state && !state.worlds) this.s.worlds = this.worldsBeforeLead();
    // Saves from before hints: someone this far in has used everything already.
    if (state && !state.did && Object.keys(this.s.lexicon).length > 20) this.s.did = Object.fromEntries(HINT_IDS.map((id) => [id, 1]));
    this.rng = rng;
    this.refresh();
    if (!Object.keys(this.s.cells).length) this.fillBoard();
  }
  get rackSize() { return 8 + this.s.up.rack + this.s.perm.rack + (hasRule(this.s, 'seaside') ? TUNING.deepRack : 0); }
  get radius() { return 4 + this.s.up.land; }
  get letterSeconds() { return 1.5 / 1.25 ** this.s.up.post; }
  get swapSeconds() { return 8 / 1.25 ** this.s.up.post; }
  get helpSeconds() { return 40 / this.s.up.help; }
  get wordCount() { return Object.keys(this.s.words).length; }
  unlocked(id) { return this.s.board > 1 || this.wordCount >= UNLOCKS.find((u) => u.id === id).at; }
  nextUnlock() { return UNLOCKS.find((u) => !this.unlocked(u.id)); }

  refresh() {
    this.ev = evaluate(this.s);
  }
  earn(n) { this.s.ink += n; this.s.made += n; }

  // ---- time ----
  tick(dt) {
    const { s } = this;
    this.earn(this.ev.rate * dt);
    s.played += dt;
    s.swapWait = Math.max(0, s.swapWait - dt);
    s.heat = Math.max(0, s.heat - dt / TUNING.craftCool);
    if (s.simmer < 1 && hasRule(s, 'kitchen')) {
      s.simmer = Math.min(1, s.simmer + dt / 60 / TUNING.simmerMinutes);
      this.ev = evaluate(s);
    }
    const did = { dealt: false, helped: null };
    if (s.rack.length < this.rackSize) {
      s.letterTimer += dt;
      while (s.letterTimer >= this.letterSeconds && s.rack.length < this.rackSize) {
        s.letterTimer -= this.letterSeconds;
        s.rack.push(this.pickLetter());
        did.dealt = true;
      }
    } else s.letterTimer = 0;
    if (s.up.help && this.wordCount) {
      s.helpTimer += dt;
      while (s.helpTimer >= this.helpSeconds) {
        s.helpTimer -= this.helpSeconds;
        const known = Object.keys(s.words);
        const w = known[Math.floor(this.rng() * known.length)];
        did.helped = { w, paid: this.payout(w) };
        this.earn(did.helped.paid);
        s.words[w]++;
        this.refresh();
      }
    }
    return did;
  }
  /** Catch up after being away. Capped at eight hours. */
  away(seconds) {
    const total = Math.min(seconds, 8 * 3600);
    const before = this.s.made;
    const steps = Math.min(1000, Math.ceil(total));
    for (let i = 0; i < steps; i++) this.tick(total / steps);
    return this.s.made - before;
  }

  // ---- clues ----
  /** The clues on show: [{ word, text, solved }]. New ones appear as others are solved. */
  clues() {
    const all = WORLDS[this.s.world].clues.map(([word, text]) => ({ word, text, solved: this.s.solved.includes(word) }));
    return [...all.filter((c) => !c.solved).slice(0, CLUES_SHOWN), ...all.filter((c) => c.solved)];
  }
  openClues() { return this.clues().filter((c) => !c.solved); }
  solvedIn(world) { return WORLDS[world].clues.filter(([w]) => this.s.solved.includes(w)).length; }
  /** Saves from when four clues opened the next world keep every world they had. */
  worldsBeforeLead() {
    return WORLD_IDS.filter((id, i) => i === 0 || id === this.s.world || this.solvedIn(id) || this.solvedIn(WORLD_IDS[i - 1]) >= 4);
  }
  worldOpen(world) { return this.s.worlds.includes(world); }
  /** Worlds can be bought in any order. Each one costs more than the last. */
  worldPrice() { return WORLD_PRICES[Math.min(this.s.worlds.length, WORLD_PRICES.length) - 1]; }
  buyWorld(world) {
    const price = this.worldPrice();
    if (this.worldOpen(world) || this.s.lead < price) return false;
    this.s.lead -= price;
    this.s.worlds = [...this.s.worlds, world];
    this.goTo(world);
    return true;
  }
  /** The clue being worked on: letters lean toward it. */
  get aim() { const open = this.openClues(); return open.find((c) => c.word === this.s.aim) || open[0] || null; }
  aimAt(word) { this.s.aim = word; }
  /** Uncover one more letter of a clue, for ink. */
  revealCost(word) {
    const next = word[this.s.shown[word] || 0];
    return next ? Math.ceil(this.letterPrice(next, 0)) : 0;
  }
  reveal(word) {
    const cost = this.revealCost(word);
    if (!cost || this.s.ink < cost) return false;
    this.s.ink -= cost;
    this.s.shown[word] = (this.s.shown[word] || 0) + 1;
    return true;
  }

  // ---- letters ----
  /** Familiar words the rack can spell right now. */
  spellable() {
    const have = count(this.s.rack);
    return familiarWords().filter((f) => !lacking(f.letters, have).length);
  }
  randomLetter() {
    const { rack } = this.s;
    const vowels = rack.filter((l) => VOWELS.includes(l)).length;
    const low = vowels < (rack.length + 1) * 0.34;
    const high = vowels >= this.rackSize * 0.5;
    const pool = Object.keys(FREQ).filter((l) => (VOWELS.includes(l) ? !high : !low));
    const weight = (l) => FREQ[l] / (1 + 1.5 * rack.filter((r) => r === l).length);
    let r = this.rng() * pool.reduce((a, l) => a + weight(l), 0);
    for (const l of pool) if ((r -= weight(l)) <= 0) return l;
    return 'E';
  }
  /**
   * Mostly chance, with two quiet helps: the letter that fills the rack always leaves
   * something to spell, and letters lean toward the clue being worked on.
   */
  pickLetter() {
    const room = this.rackSize - this.s.rack.length;
    const have = count(this.s.rack);
    if (room === 1 && !this.spellable().length) {
      const near = familiarWords().map((f) => lacking(f.letters, have)).filter((m) => m.length === 1);
      if (near.length) return near[Math.floor(this.rng() * near.length)][0];
    }
    if (this.aim && this.rng() < 0.4) {
      const miss = lacking(count(this.aim.word), have);
      if (miss.length) return miss[Math.floor(this.rng() * miss.length)];
    }
    return this.randomLetter();
  }
  /** Free, always. A swapped rack is full and always hides a word of four letters or more. */
  swap() {
    if (this.s.swapWait > 0) return false;
    const from4 = 4 + this.s.perm.draws;
    const seeds = familiarWords().filter((f) => f.w.length >= from4 && f.w.length <= Math.min(from4 + 2, this.rackSize) && !(f.w in this.s.words));
    const themed = seeds.filter((f) => fits(this.s.world, f.w));
    const from = themed.length && this.rng() < 0.6 ? themed : seeds.length ? seeds : familiarWords();
    this.s.rack = [...from[Math.floor(this.rng() * from.length)].w];
    while (this.s.rack.length < this.rackSize) this.s.rack.push(this.pickLetter());
    this.shuffle();
    this.s.swapWait = this.swapSeconds;
    this.s.letterTimer = 0;
    return true;
  }
  /** What a letter costs to craft, after `already` others in the same word. */
  letterPrice(l, already = 0) {
    return (TUNING.craftBase + TUNING.craftPoint * LETTER_POINTS[l]) * this.ev.pay
      * TUNING.craftHeat ** (this.s.heat + already) * TUNING.craftSkill ** this.s.perm.craft;
  }
  priceOf(letters) { return Math.ceil(letters.reduce((sum, l, i) => sum + this.letterPrice(l, i), 0)); }
  shuffle() {
    const r = this.s.rack;
    for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  }
  /** The best familiar word that needs no crafting, preferring new ones. Never gives a clue away. */
  hint() {
    const have = count(this.s.rack);
    const reach = count([...this.s.rack, ...Object.values(this.s.cells).map((c) => c.c)]);
    const clues = new Set(this.openClues().map((c) => c.word));
    const score = (f) => strength(this.s, f.w) * (f.w in this.s.words ? 0.1 : 1) * (clues.has(f.w) ? 0.001 : 1);
    for (const f of familiarWords().filter((o) => !lacking(o.letters, reach).length).sort((a, b) => score(b) - score(a))) {
      const [missing] = lacking(f.letters, have);
      if (!missing) return f;
      if (!this.onBoard(f.w) && placementsUsing(this.s.cells, missing, f.w, this.radius, isWord).some((p) => !lacking(count(p.needs), have).length)) return f;
    }
    return null;
  }

  // ---- words ----
  chains(w) { return hasRule(this.s, 'playground') && this.s.prev?.at(-1) === w[0]; }
  clueFor(w) {
    const root = fits(this.s.world, w);
    return this.openClues().find((c) => c.word === w || c.word === root) || null;
  }
  payout(w, clue = null, bonus = 0) {
    return strength(this.s, w) * this.ev.pay * (1 + bonus) * (w in this.s.words ? TUNING.again : 1) * (clue ? TUNING.clue : 1);
  }
  onBoard(w) { return !!this.ev.info.get(w)?.onBoard; }
  /**
   * Everywhere this word could go, best first. Letters already on the board are free, so
   * each spot needs only the rest. `pins` are board letters the player tapped: [{ i, x, y }].
   * A word with no spot still works, off the board.
   */
  spots(w, pins = []) {
    const have = count(this.s.rack);
    let all = this.onBoard(w) ? [] : allPlacements(this.s.cells, w, this.radius, isWord);
    const pinned = all.filter((p) => pins.every((a) => a.x === p.x + (p.d ? 0 : a.i) && a.y === p.y + (p.d ? a.i : 0)));
    if (pinned.length) all = pinned;
    if (!all.length) all = [{ w, loose: true, needs: [...w], kept: [], made: [], crosses: [], replaces: [], stack: 0 }];
    const value = (p) => p.stack * TUNING.stack + p.crosses.length * TUNING.cross + p.made.reduce((n, m) => n + (isFamiliar(m.to) ? 0.1 : -1), 0);
    return all.map((p) => { const missing = lacking(count(p.needs), have); return { ...p, missing, cost: this.priceOf(missing) }; })
      .sort((a, b) => a.cost - b.cost || value(b) - value(a) || a.needs.length - b.needs.length || Math.abs(a.x) + Math.abs(a.y) - Math.abs(b.x) - Math.abs(b.y));
  }
  /** What spelling this would do, or why it cannot be spelled. */
  check(w, pins = [], pick = 0) {
    if (w.length < 2) return { error: '' };
    if (!isWord(w)) return { error: 'Not in the dictionary' };
    const spots = this.spots(w, pins);
    const spot = spots[pick % spots.length];
    const cells = spot.loose ? this.s.cells : lay(this.s.cells, spot);
    // The word itself, then every crossing word it creates or changes.
    const spelled = [...new Set([w, ...spot.made.map((m) => m.to)])];
    const words = { ...this.s.words };
    for (const o of spelled) words[o] = (words[o] || 0) + 1;
    const after = evaluate(this.s, words, cells);
    const chain = this.chains(w);
    const clues = [];
    let paid = 0;
    for (const o of spelled) {
      const clue = this.clueFor(o);
      const first = clue && !clues.includes(clue.word);
      if (first) clues.push(clue.word);
      paid += this.payout(o, first ? clue : null, after.info.get(o).bonus) * (o === w && chain ? TUNING.chain : 1);
    }
    return { w, level: words[w], clues, fits: !!fits(this.s.world, w), chain, paid, after, spots, spot, cells, words, spelled, cost: spot.cost, afford: this.s.ink >= spot.cost };
  }
  spell(w, pins, pick) {
    const r = this.check(w, pins, pick);
    if (!r.w || !r.afford) return null;
    const { s } = this;
    s.ink -= r.cost;
    s.heat += r.spot.missing.length;
    this.earn(r.paid);
    if (!hasRoot(s, 'RE', w)) {
      const crafted = count(r.spot.missing);
      for (const l of r.spot.needs) { if (crafted[l] > 0) crafted[l]--; else s.rack.splice(s.rack.indexOf(l), 1); }
    }
    s.words = r.words;
    s.cells = r.cells;
    s.last = null; // the new board has begun
    s.prev = w;
    const used = { spell: true, reuse: r.spot.kept.length, stack: r.spot.stack, craft: r.spot.missing.length, fits: r.fits, clue: r.clues.length, 'rule-playground': r.chain };
    for (const id in used) if (used[id]) s.did[id] = 1;
    for (const o of r.spelled) if (!(o in s.lexicon)) { s.lexicon[o] = s.board; s.found++; }
    for (const c of r.clues) {
      s.solved.push(c);
      s.solvedNow++;
      const n = this.solvedIn(s.world);
      if (n === WORLDS[s.world].clues.length) { s.mastered.push(s.world); r.mastered = s.world; }
    }
    this.refresh();
    return r;
  }
  /** Clear a word off the board to make room. It keeps working, without its bonuses. */
  takeOff(w) {
    const cells = lift(this.s.cells, w, isWord);
    if (!cells) return false;
    this.s.cells = cells;
    this.refresh();
    return true;
  }
  /** Lay out words that came along from the last board. */
  fillBoard() {
    for (const w of this.strongest()) {
      if (this.onBoard(w)) continue;
      const p = allPlacements(this.s.cells, w, this.radius, isWord).filter((q) => !q.covers && !q.made.length).sort((a, b) => b.crosses.length - a.crosses.length)[0];
      if (p) { this.s.cells = lay(this.s.cells, p); this.refresh(); }
    }
  }

  // ---- progress ----
  upgradeOpen(id) { return this.unlocked('shop'); }
  upgradeCost(id) { return Math.round(UPGRADES[id].cost * UPGRADES[id].grow ** this.s.up[id]); }
  upgradeMaxed(id) { return UPGRADES[id].max !== undefined && this.s.up[id] >= UPGRADES[id].max; }
  canBuy(id) { return this.upgradeOpen(id) && !this.upgradeMaxed(id) && this.s.ink >= this.upgradeCost(id); }
  buy(id) {
    if (!this.canBuy(id)) return false;
    this.s.ink -= this.upgradeCost(id);
    this.s.up[id]++;
    this.s.did.buy = 1;
    this.refresh();
    return true;
  }

  // ---- starting over ----
  /**
   * Lead this board is worth if you start over now. Fractions are kept, so even a
   * poor board pays. Straight-line at first, so quitting early is never a trick.
   */
  leadNow() {
    const { made, found, solvedNow } = this.s;
    return (made < 100 ? made / 100 : (made / 100) ** 0.27) + found / 20 + solvedNow / 2;
  }
  strongest() { return Object.keys(this.s.words).sort((a, b) => strength(this.s, b) - strength(this.s, a)); }
  keepsakes() { return this.strongest().slice(0, this.s.perm.keep * 3); }
  startOver(world = this.s.world) {
    const { did, lexicon, worlds, solved, shown, mastered, roots, perm, board, played } = this.s;
    const lead = this.s.lead + this.leadNow();
    const last = this.strongest().slice(0, 15); // so words can still be kept from the foundry afterwards
    const words = Object.fromEntries(this.keepsakes().map((w) => [w, 1]));
    this.s = { ...newState(), did: { ...did, over: 1 }, lexicon, worlds, solved, shown, mastered, roots, perm, lead, world, played, board: board + 1, words, last };
    this.s.up.help = perm.help;
    this.refresh();
    this.fillBoard();
    this.swap();
    this.s.swapWait = 0;
  }
  /** Pick where the board you are about to play is set. Only before its first word. */
  goTo(world) {
    if (!this.worldOpen(world) || !this.s.last) return;
    this.s.world = world;
    this.s.aim = null;
    this.s.rack = [];
    this.refresh();
    this.s.swapWait = 0;
    this.swap();
    this.s.swapWait = 0;
  }
  foundryCost(id) { return ROOTS[id] ? ROOT_COST + 2 * this.s.roots.length : Math.round(FOUNDRY[id].cost * FOUNDRY[id].grow ** this.s.perm[id]); }
  foundryMaxed(id) { return ROOTS[id] ? this.s.roots.includes(id) : this.s.perm[id] >= FOUNDRY[id].max; }
  forge(id) {
    const cost = this.foundryCost(id);
    if (this.foundryMaxed(id) || this.s.lead < cost) return false;
    this.s.lead -= cost;
    if (ROOTS[id]) this.s.roots.push(id); else this.s.perm[id]++;
    if (id === 'help') this.s.up.help++;
    if (id === 'keep') for (const w of (this.s.last || []).slice(0, this.s.perm.keep * 3)) this.s.words[w] ||= 1;
    this.refresh();
    if (id === 'keep') this.fillBoard();
    return true;
  }
}
