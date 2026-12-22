// Game state and every action a player can take. No DOM in here.
import { buildGrid, allPlacements } from './board.js';
import { evaluate, strength, hasRoot, hasRule, ROOTS, TUNING } from './engine.js';
import { isWord, familiarWords, count, lacking, fits } from './lexicon.js';
import { WORLDS, WORLD_IDS, TO_OPEN_NEXT } from './worlds.js';

export const SAVE_VERSION = 3;
const FREQ = { A: 8, B: 2, C: 3, D: 4, E: 11, F: 2, G: 3, H: 3, I: 7, J: 0.7, K: 2, L: 5, M: 3, N: 6, O: 7, P: 3, Q: 0.2, R: 6, S: 5, T: 6, U: 3, V: 1, W: 2.5, X: 0.7, Y: 2, Z: 0.5 };
const VOWELS = 'AEIOU';

export const UPGRADES = {
  type: { name: 'Finer type', text: 'All ink ×1.3', cost: 40, grow: 2.2 },
  pay: { name: 'Bold print', text: 'Spelling a word pays ×1.4', cost: 60, grow: 2.4 },
  rack: { name: 'Longer rack', text: 'Hold one more letter', cost: 80, grow: 2.6, max: 4 },
  post: { name: 'Faster post', text: 'Letters and swaps come back 25% faster', cost: 50, grow: 2, max: 6 },
  help: { name: 'Apprentice', text: 'Respells words you know, by itself', cost: 300, grow: 2.5, max: 6 },
  land: { name: 'Bigger press', text: 'One more row and column on every side', cost: 250, grow: 4, max: 3, needs: 'press' },
};
/** Bought with lead, kept for good. Each one changes how a board plays, not just its numbers. */
export const FOUNDRY = {
  rack: { name: 'Wider case', text: 'Every board starts with one more letter on the rack', cost: 2, grow: 2, max: 3 },
  keep: { name: 'Standing type', text: 'Three more of your strongest words come with you to each new board', cost: 1, grow: 2, max: 5 },
  memory: { name: 'Good memory', text: 'Words you spelled on earlier boards are 50% stronger', cost: 1, grow: 2, max: 4 },
  draws: { name: 'Choice sorts', text: 'A swapped rack always hides a longer word', cost: 2, grow: 2.2, max: 3 },
  help: { name: 'Old hand', text: 'Every board starts with an apprentice', cost: 4, grow: 2, max: 2 },
};
const ROOT_COST = 3;

/** What opens as you spell. Any words count. */
export const UNLOCKS = [
  { id: 'shop', at: 3, text: 'open the workshop' },
  { id: 'press', at: 12, text: 'open the press' },
];

export const CLUES_SHOWN = 4;

export function newState() {
  return {
    v: SAVE_VERSION,
    // This board:
    words: {}, press: [], rack: [...'TAREXEOS'], ink: 0, made: 0, found: 0, solvedNow: 0, simmer: 0, last: null,
    up: { type: 0, pay: 0, rack: 0, post: 0, help: 0, land: 0 }, letterTimer: 0, swapWait: 0, helpTimer: 0,
    aim: null, prev: null, world: 'playground',
    // Kept from board to board:
    lexicon: {}, solved: [], shown: {}, mastered: [], roots: [], lead: 0, board: 1,
    perm: { rack: 0, keep: 0, memory: 0, draws: 0, help: 0 }, played: 0, t: 0,
  };
}

export class Game {
  constructor(state, rng = Math.random) {
    this.s = state || newState();
    this.rng = rng;
    this.refresh();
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
    this.grid = buildGrid(this.s.press);
    this.ev = evaluate(this.s);
  }
  earn(n) { this.s.ink += n; this.s.made += n; }

  // ---- time ----
  tick(dt) {
    const { s } = this;
    this.earn(this.ev.rate * dt);
    s.played += dt;
    s.swapWait = Math.max(0, s.swapWait - dt);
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
  worldOpen(world) {
    const i = WORLD_IDS.indexOf(world);
    return i === 0 || this.solvedIn(WORLD_IDS[i - 1]) >= TO_OPEN_NEXT;
  }
  /** Work on one clue: swaps will always hold its letters, and new letters lean toward it. */
  aimAt(word) { this.s.aim = this.s.aim === word ? null : word; }
  /** Uncover one more letter of a clue. */
  reveal(word) { this.s.shown[word] = Math.min(word.length, (this.s.shown[word] || 0) + 1); }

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
   * something to spell, and letters lean toward the clues on show.
   */
  pickLetter() {
    const room = this.rackSize - this.s.rack.length;
    const have = count(this.s.rack);
    if (room === 1 && !this.spellable().length) {
      const near = familiarWords().map((f) => lacking(f.letters, have)).filter((m) => m.length === 1);
      if (near.length) return near[Math.floor(this.rng() * near.length)][0];
    }
    if (this.s.aim || (room <= 4 && this.rng() < 0.4)) {
      const targets = this.s.aim ? [this.s.aim] : this.openClues().map((c) => c.word);
      const near = targets.map((w) => lacking(count(w), have)).filter((m) => m.length && m.length <= room);
      const fewest = Math.min(...near.map((m) => m.length));
      const best = near.filter((m) => m.length === fewest);
      if (best.length) { const m = best[Math.floor(this.rng() * best.length)]; return m[Math.floor(this.rng() * m.length)]; }
    }
    return this.randomLetter();
  }
  /** Free, always. A swapped rack is full and always hides a word: the clue you aim at, or one of four letters or more. */
  swap() {
    if (this.s.swapWait > 0) return false;
    const from4 = 4 + this.s.perm.draws;
    const seeds = familiarWords().filter((f) => f.w.length >= from4 && f.w.length <= Math.min(from4 + 2, this.rackSize) && !(f.w in this.s.words));
    const themed = seeds.filter((f) => fits(this.s.world, f.w));
    const from = themed.length && this.rng() < 0.6 ? themed : seeds.length ? seeds : familiarWords();
    this.s.rack = [...(this.s.aim || from[Math.floor(this.rng() * from.length)].w)];
    while (this.s.rack.length < this.rackSize) this.s.rack.push(this.randomLetter());
    this.shuffle();
    this.s.swapWait = this.swapSeconds;
    this.s.letterTimer = 0;
    return true;
  }
  shuffle() {
    const r = this.s.rack;
    for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  }
  /** The best familiar word in the rack, preferring new ones. Never gives a clue away. */
  hint() {
    const clues = new Set(this.openClues().map((c) => c.word));
    const score = (f) => strength(this.s, f.w) * (f.w in this.s.words ? 0.1 : 1);
    const all = this.spellable();
    const pool = all.filter((f) => !clues.has(f.w));
    return (pool.length ? pool : all).sort((a, b) => score(b) - score(a))[0] || null;
  }

  // ---- words ----
  chains(w) { return hasRule(this.s, 'playground') && this.s.prev?.at(-1) === w[0]; }
  clueFor(w) {
    const root = fits(this.s.world, w);
    return this.openClues().find((c) => c.word === w || c.word === root) || null;
  }
  payout(w, clue = null) {
    return strength(this.s, w) * this.ev.pay * (w in this.s.words ? TUNING.again : 1)
      * (this.chains(w) ? TUNING.chain : 1) * (clue ? TUNING.clue : 1);
  }
  /** What spelling this would do, or why it cannot be spelled. */
  check(w) {
    if (w.length < 2) return { error: '' };
    if (lacking(count(w), count(this.s.rack)).length) return { error: 'Not enough letters' };
    if (!isWord(w)) return { error: 'Not in the dictionary' };
    const level = (this.s.words[w] || 0) + 1;
    const clue = this.clueFor(w);
    const after = evaluate(this.s, { ...this.s.words, [w]: level });
    return { w, level, clue, fits: !!fits(this.s.world, w), chain: this.chains(w), paid: this.payout(w, clue), after };
  }
  spell(w) {
    const r = this.check(w);
    if (!r.w) return null;
    const { s } = this;
    this.earn(r.paid);
    if (!hasRoot(s, 'RE', w)) for (const l of w) s.rack.splice(s.rack.indexOf(l), 1);
    s.words[w] = r.level;
    s.last = null; // the new board has begun
    s.prev = w;
    if (!(w in s.lexicon)) { s.lexicon[w] = s.board; s.found++; }
    if (r.clue) {
      s.solved.push(r.clue.word);
      s.solvedNow++;
      if (s.aim === r.clue.word) s.aim = null;
      const n = this.solvedIn(s.world);
      const next = WORLD_IDS[WORLD_IDS.indexOf(s.world) + 1];
      if (n === TO_OPEN_NEXT && next) r.opened = next;
      if (n === WORLDS[s.world].clues.length) { s.mastered.push(s.world); r.mastered = s.world; }
    }
    this.refresh();
    return r;
  }

  // ---- the press: an optional layout puzzle with words you already own ----
  spots(w) {
    if (this.s.press.some((p) => p.w === w)) return [];
    return allPlacements(this.grid, w, this.radius)
      .map((p) => ({ ...p, after: evaluate(this.s, this.s.words, [...this.s.press, { id: w, w, x: p.x, y: p.y, d: p.d }]) }))
      .sort((a, b) => b.after.rate - a.after.rate || b.crosses.length - a.crosses.length);
  }
  setOnPress(p) { this.s.press = [...this.s.press, { id: p.w, w: p.w, x: p.x, y: p.y, d: p.d }]; this.refresh(); }
  takeOff(w) { this.s.press = this.s.press.filter((p) => p.w !== w); this.refresh(); }
  /** A decent arrangement, for players who would rather not. A careful one beats it. */
  fillPress() {
    for (let pass = 0; pass < 2; pass++) {
      for (const it of [...this.ev.info.values()].sort((a, b) => b.power - a.power)) {
        if (this.s.press.some((p) => p.w === it.w)) continue;
        const spots = allPlacements(this.grid, it.w, this.radius);
        if (!spots.length) continue;
        this.setOnPress(spots.reduce((a, b) => (b.crosses.length > a.crosses.length ? b : a)));
      }
    }
  }

  // ---- progress ----
  upgradeOpen(id) { return this.unlocked(UPGRADES[id].needs || 'shop'); }
  upgradeCost(id) { return Math.round(UPGRADES[id].cost * UPGRADES[id].grow ** this.s.up[id]); }
  upgradeMaxed(id) { return UPGRADES[id].max !== undefined && this.s.up[id] >= UPGRADES[id].max; }
  canBuy(id) { return this.upgradeOpen(id) && !this.upgradeMaxed(id) && this.s.ink >= this.upgradeCost(id); }
  buy(id) {
    if (!this.canBuy(id)) return false;
    this.s.ink -= this.upgradeCost(id);
    this.s.up[id]++;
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
    const { lexicon, solved, shown, mastered, roots, perm, board, played } = this.s;
    const lead = this.s.lead + this.leadNow();
    const last = this.strongest().slice(0, 15); // so words can still be kept from the foundry afterwards
    const words = Object.fromEntries(this.keepsakes().map((w) => [w, 1]));
    this.s = { ...newState(), lexicon, solved, shown, mastered, roots, perm, lead, world, played, board: board + 1, words, last };
    this.s.up.help = perm.help;
    this.refresh();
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
    return true;
  }
}
