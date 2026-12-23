// Game state and every action a player can take. No DOM in here.
import { allPlacements, placementsUsing, lay, lift, thawedBy } from './board.js';
import { evaluate, strength, hasRoot, hasRule, cursedLetter, ROOTS, TUNING } from './engine.js';
import { isWord, familiarWords, count, lacking, fits, isPlural, themed, isFamiliar, LETTER_POINTS } from './lexicon.js';
import { HINT_IDS } from './hints.js';
import { INK } from './labels.js';
import { bonusFor } from './adjectives.js';
import { PLACES, PLACE_IDS, ADJECTIVES, ADJ_IDS, TIERS, MAX_TIER, BOARD_CLUES, STARS, worldPages } from './worlds.js';

export const SAVE_VERSION = 5;
const FREQ = { A: 8, B: 2, C: 3, D: 4, E: 11, F: 2, G: 3, H: 3, I: 7, J: 0.7, K: 2, L: 5, M: 3, N: 6, O: 7, P: 3, Q: 0.2, R: 6, S: 5, T: 6, U: 3, V: 1, W: 2.5, X: 0.7, Y: 2, Z: 0.5 };
const VOWELS = 'AEIOU';

export const UPGRADES = {
  type: { name: `All ${INK} ×1.3`, cost: 400, grow: 2.6 },
  pay: { name: 'Spelling pays ×1.4', cost: 600, grow: 3 },
  rack: { name: '+1 rack letter', cost: 800, grow: 2.6, max: 4 },
  post: { name: 'Letters and redraws 25% faster', cost: 500, grow: 2, max: 6 },
  hint: { name: 'Hints 25% faster', cost: 600, grow: 2.2, max: 6 },
  help: { name: 'Respell words automatically', cost: 3000, grow: 2.5, max: 6 },
  land: { name: 'Bigger board', cost: 1500, grow: 4, max: 3 },
};
/** Bought with pages, kept for good. Each one changes how a board plays, not just its numbers. */
export const LASTING = {
  rack: { name: '+1 rack letter', cost: 40, grow: 2, max: 3 },
  keep: { name: 'Bring 3 more words to each board', cost: 20, grow: 2, max: 5 },
  memory: { name: 'Words from past boards +50%', cost: 20, grow: 2, max: 4 },
  craft: { name: 'Crafting 25% cheaper', cost: 40, grow: 2, max: 4 },
  draws: { name: 'Redraws hide longer words', cost: 40, grow: 2.2, max: 3 },
  help: { name: 'Start with automatic respelling', cost: 80, grow: 2, max: 2 },
};
const ROOT_COST = 60;
export const REROLL_COST = 10;

/** What opens as you spell. Any words count. */
export const UNLOCKS = [
  { id: 'shop', at: 3, text: 'open the workshop' },
];

export const CLUES_SHOWN = 4;
const CLUE_PAGES = 10; // half as much the second time
const CLEAR_PAGES = 20; // for solving every clue on a board

export function newState() {
  return {
    v: SAVE_VERSION,
    // This board:
    words: {}, cells: {}, rack: [...'TAREXEOS'], ink: 0, made: 0, found: 0, simmer: 0, last: null,
    place: 'playground', adj: 'echoing', clues: PLACES.playground.clues.slice(0, BOARD_CLUES).map((c) => c[0]), here: [], cluePages: 0,
    ice: {}, touched: {}, clock: 0, spelt: 0, choices: null, hinted: null, hints: 0, hintWait: 0, swapClicks: 0,
    up: { type: 0, pay: 0, rack: 0, post: 0, hint: 0, help: 0, land: 0 }, letterTimer: 0, swapWait: 0, helpTimer: 0,
    aim: null, prev: null, prevAt: 0, heat: 0,
    // Kept from board to board:
    lexicon: {}, tier: 1, book: {}, stars: 0, seen: {}, did: {}, solved: [], mastered: [], roots: [], pages: 0, board: 1,
    perm: { rack: 0, keep: 0, memory: 0, craft: 0, draws: 0, help: 0 }, played: 0, t: 0,
  };
}

/** Saves from when there were three fixed worlds, each with one rule of its own. */
const OLD_WORLDS = { playground: 'echoing', kitchen: 'warm', seaside: 'deep' };
function fromOldWorlds(old) {
  const { world, worlds, solvedNow = 0, solved = [], ...rest } = old;
  const first = (place) => PLACES[place].clues.slice(0, BOARD_CLUES).map((c) => c[0]);
  const ids = Object.keys(OLD_WORLDS);
  const solvedIn = (id) => first(id).filter((w) => solved.includes(w));
  // Before worlds were bought, four clues opened the next one.
  const had = worlds || ids.filter((id, i) => i === 0 || id === world || solvedIn(id).length || solvedIn(ids[i - 1]).length >= 4);
  const book = {};
  for (const id of ids) {
    const found = [...new Set(Object.keys(old.lexicon || {}).map((w) => fits(id, w)).filter(Boolean))];
    if (found.length) book[id] = found;
  }
  return {
    ...rest, place: world, adj: OLD_WORLDS[world], clues: first(world), here: solvedIn(world), clueLead: solvedNow / 2, book,
    // What was spent on worlds goes to harder ones: both extra worlds open tier 2, a single one is paid back.
    tier: had.length > 2 ? 2 : 1, lead: (old.lead || 0) + (worlds && had.length === 2 ? 3 : 0),
    seen: Object.fromEntries(had.map((id) => [id, 1])), solved: ids.flatMap((id) => solvedIn(id).map((w) => `${id}:${w}`)),
    mastered: (old.mastered || []).map((id) => OLD_WORLDS[id]),
  };
}

/** Pages were once called lead, and came in fractions of a twentieth. */
function fromLead({ lead = 0, clueLead = 0, ...rest }) {
  return { ...rest, v: 4, pages: whole(lead * 20), cluePages: clueLead * 20 };
}
/** All ink once came in tenths of what it does now. */
const fromSmallInk = (old) => ({ ...old, v: 5, ink: old.ink * 10, made: old.made * 10 });
/** Rounds up, but not for what only floating point left over. */
const whole = (n) => Math.max(0, Math.ceil(n - 1e-6));

export class Game {
  constructor(state, rng = Math.random) {
    const fresh = newState();
    if (state?.world) state = fromOldWorlds(state);
    if (state?.v < 4) state = fromLead(state);
    if (state?.v < 5) state = fromSmallInk(state);
    this.s = state ? { ...fresh, ...state, up: { ...fresh.up, ...state.up }, perm: { ...fresh.perm, ...state.perm } } : fresh;
    // Saves from before hints: someone this far in has used everything already.
    if (state && !state.did && Object.keys(this.s.lexicon).length > 20) this.s.did = Object.fromEntries(HINT_IDS.filter((id) => !/^rule|^tier/.test(id)).map((id) => [id, 1]));
    this.rng = rng;
    this.keepClues();
    this.s.stars = this.countStars();
    if (this.s.last && !this.s.choices) this.drawChoices();
    this.refresh();
    if (!state) this.firstWorld();
    if (!Object.keys(this.s.cells).length) this.fillBoard();
  }
  get rackSize() { return 8 + this.s.up.rack + this.s.perm.rack + (hasRule(this.s, 'deep') ? TUNING.deepRack : 0); }
  get radius() { return 4 + this.s.up.land - (this.s.adj === 'tiny' ? 1 : 0); }
  get letterSeconds() { return 1.5 / 1.25 ** this.s.up.post; }
  get swapSeconds() { return 8 / 1.25 ** this.s.up.post / (this.s.adj === 'windy' ? TUNING.windSwap : 1); }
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
    const second = Math.floor(s.clock);
    s.clock += dt;
    s.swapWait = Math.max(0, s.swapWait - dt);
    s.hintWait = Math.max(0, s.hintWait - dt);
    s.heat = Math.max(0, s.heat - dt / TUNING.craftCool);
    if (s.simmer > 0) s.simmer = Math.max(0, s.simmer - dt / 60 / TUNING.simmerMinutes);
    if ((s.adj === 'haunted' || hasRule(s, 'warm')) && Math.floor(s.clock) > second) this.refresh();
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
        const all = Object.keys(s.words);
        const laid = all.filter((o) => this.onBoard(o));
        const known = laid.length ? laid : all;
        const w = known[Math.floor(this.rng() * known.length)];
        did.helped = { w, paid: Math.max(1, Math.round(this.payout(w))) };
        this.earn(did.helped.paid);
        s.words[w]++;
        s.touched[w] = s.clock;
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
    const { place, clues, here } = this.s;
    const all = clues.map((word) => ({ word, text: PLACES[place].clues.find((c) => c[0] === word)?.[1] || '', solved: here.includes(word) }));
    return [...all.filter((c) => !c.solved).slice(0, CLUES_SHOWN), ...all.filter((c) => c.solved)];
  }
  /** Clues get rewritten, so a saved board may hold an answer that is gone: swap in its new form, or another clue. */
  keepClues() {
    const { place, clues, here } = this.s;
    const listed = PLACES[place].clues.map(([w]) => w);
    const spare = listed.filter((w) => !clues.includes(w));
    const now = new Map(clues.map((w) => [w, listed.includes(w) ? w : spare.splice(Math.max(0, spare.findIndex((o) => isPlural(o, w) || isPlural(w, o))), 1)[0]]));
    this.s.clues = clues.map((w) => now.get(w));
    this.s.here = here.map((w) => now.get(w) || w);
  }
  openClues() { return this.clues().filter((c) => !c.solved); }
  /** Eight clues for a new board: ones never solved come first. */
  drawClues() {
    const { place, solved } = this.s;
    const order = PLACES[place].clues.map(([w]) => ({ w, r: this.rng() + (solved.includes(`${place}:${w}`) ? 1 : 0) }));
    return order.sort((a, b) => a.r - b.r).slice(0, BOARD_CLUES).map((o) => o.w);
  }

  // ---- worlds ----
  /** Three worlds to choose from: different places, unseen ones first, and one as hard as you have opened. */
  drawChoices() {
    const { tier, seen, place } = this.s;
    const mix = (ids, weight) => ids.map((id) => ({ id, r: this.rng() + weight(id) })).sort((a, b) => a.r - b.r).map((o) => o.id);
    const places = mix(PLACE_IDS.filter((id) => PLACES[id].tier <= tier), (id) => (id === place ? 9 : 0) + Math.min(2, seen[id] || 0) * 0.6);
    const hard = places.findIndex((id) => PLACES[id].tier === tier);
    if (hard > 2) places.unshift(...places.splice(hard, 1));
    const adjs = mix(ADJ_IDS.filter((id) => ADJECTIVES[id].tier <= tier), (id) => (id === this.s.adj ? 1 : 0));
    this.s.choices = places.slice(0, 3).map((p, i) => ({ place: p, adj: adjs[i] })).sort((a, b) => worldPages(a) - worldPages(b));
  }
  reroll() {
    if (!this.s.last || this.s.pages < REROLL_COST) return false;
    this.s.pages -= REROLL_COST;
    this.drawChoices();
    this.goTo(this.s.choices[0]);
    return true;
  }
  /** What the next tier of worlds costs. Infinity once all are open. */
  tierPrice() { return this.s.tier < MAX_TIER ? TIERS[this.s.tier + 1].price : Infinity; }
  openTier() {
    if (this.s.pages < this.tierPrice()) return false;
    this.s.pages -= this.tierPrice();
    this.s.tier++;
    this.s.did.tier = 1;
    if (this.s.last) { this.drawChoices(); this.goTo(this.s.choices.at(-1)); }
    return true;
  }
  /** Stars earned in the book for a place, by how many of its words have been found there. */
  starsFor(place) { return STARS.filter((n) => (this.s.book[place]?.length || 0) >= n).length; }
  countStars() { return Object.keys(this.s.book).reduce((n, id) => n + this.starsFor(id), 0); }

  /** The clue being worked on: letters lean toward it. */
  get aim() { const open = this.openClues(); return open.find((c) => c.word === this.s.aim) || open[0] || null; }
  aimAt(word) { this.s.aim = word; }
  // ---- letters ----
  /** Familiar words the rack can spell right now. */
  spellable() {
    const have = count(this.s.rack);
    return familiarWords(this.s).filter((f) => !lacking(f.letters, have).length);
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
      const near = familiarWords(this.s).map((f) => lacking(f.letters, have)).filter((m) => m.length === 1);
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
    const least = Math.max(4, TIERS[PLACES[this.s.place].tier].short, this.s.adj === 'giant' ? TUNING.giantLetters : 0);
    const from4 = Math.min(this.rackSize - 1, least + this.s.perm.draws);
    const seeds = familiarWords(this.s).filter((f) => f.w.length >= from4 && f.w.length <= Math.min(from4 + 2, this.rackSize) && !(f.w in this.s.words));
    const fitting = seeds.filter((f) => themed(this.s, f.w));
    const from = fitting.length && this.rng() < 0.6 ? fitting : seeds.length ? seeds : familiarWords(this.s);
    this.s.rack = [...from[Math.floor(this.rng() * from.length)].w];
    while (this.s.rack.length < this.rackSize) this.s.rack.push(this.pickLetter());
    this.shuffle();
    this.s.hinted = null;
    this.s.swapWait = this.swapSeconds;
    this.s.letterTimer = 0;
    return true;
  }
  /** What a letter costs to craft, after `already` others in the same word. Nothing is paid until the word is set. */
  letterPrice(l, already = 0) {
    return Math.ceil((TUNING.craftBase + TUNING.craftPoint * LETTER_POINTS[l]) * this.ev.pay
      * TUNING.craftHeat ** (this.s.heat + already) * TUNING.craftSkill ** this.s.perm.craft
      * TIERS[PLACES[this.s.place].tier].craft * (this.s.adj === 'windy' ? TUNING.windCraft : 1) - 1e-6);
  }
  priceOf(letters) { return letters.reduce((sum, l, i) => sum + this.letterPrice(l, i), 0); }
  /** Rearranges the rack. Returns where each letter went, by its old position. */
  shuffle() {
    const old = this.s.rack;
    const order = old.map((_, i) => i);
    // A few tries, so that it looks different whenever it can.
    for (let tries = 0; tries < 5; tries++) {
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      if (order.some((from, to) => old[from] !== old[to])) break;
    }
    this.s.rack = order.map((from) => old[from]);
    return old.map((_, i) => order.indexOf(i));
  }
  /** The best familiar word that needs no crafting, preferring new ones. Never gives a clue away. */
  hint() {
    const have = count(this.s.rack);
    const reach = count([...this.s.rack, ...Object.values(this.s.cells).map((c) => c.c)]);
    const score = (f) => strength(this.s, f.w) * (f.w in this.s.words ? 0.1 : 1) * (solves.has(f.w) ? 0.001 : 1);
    const words = familiarWords(this.s).filter((o) => !lacking(o.letters, reach).length);
    const solves = new Set(words.filter((f) => this.clueFor(f.w)).map((f) => f.w));
    for (const f of words.sort((a, b) => score(b) - score(a))) {
      const [missing] = lacking(f.letters, have);
      if (!missing) return f;
      if (!this.onBoard(f.w) && placementsUsing(this.s.cells, missing, f.w, this.radius, isWord, this.s.ice).some((p) => !lacking(count(p.needs), have).length)) return f;
    }
    return null;
  }

  /** Hints are free, but each one on a board takes longer to come back than the last. */
  get hintSeconds() {
    return Math.min(TUNING.hintMost, TUNING.hintFirst * TUNING.hintGrow ** Math.max(0, this.s.hints - 1)) / 1.25 ** this.s.up.hint;
  }
  /** The last word hinted stays yours while the rack and board can still spell it. */
  hintHolds() {
    const w = this.s.hinted;
    return !!w && !(w in this.s.words) && !this.check(w).cost;
  }
  takeHint() {
    if (this.hintHolds()) return this.s.hinted;
    const h = this.s.hintWait <= 0 && this.hint();
    if (!h) return null;
    this.s.hints++;
    this.s.hintWait = this.hintSeconds;
    this.s.hinted = h.w;
    return h.w;
  }

  // ---- words ----
  chains(w) { return hasRule(this.s, 'echoing') && this.s.prev?.at(-1) === w[0]; }
  clueFor(w) {
    const root = fits(this.s.place, w);
    const open = this.openClues();
    return open.find((c) => c.word === w || c.word === root) || open.find((c) => isPlural(w, c.word)) || null;
  }
  payout(w, clue = null, bonus = 0) {
    const curse = w.includes(cursedLetter(this.s)) ? TUNING.curse : 1;
    return curse * strength(this.s, w) * this.ev.pay * (1 + bonus) * (w in this.s.words ? TUNING.again : 1) * (clue ? TUNING.clue : 1);
  }
  onBoard(w) { return !!this.ev.info.get(w)?.onBoard; }
  /**
   * Everywhere this word could go, best first. Letters already on the board are free, so
   * each spot needs only the rest. `pins` are board letters the player tapped: [{ i, x, y }].
   * A word with no spot still works, off the board.
   */
  spots(w, pins = []) {
    const have = count(this.s.rack);
    let all = this.onBoard(w) ? [] : allPlacements(this.s.cells, w, this.radius, isWord, this.s.ice);
    const pinned = all.filter((p) => pins.every((a) => a.x === p.x + (p.d ? 0 : a.i) && a.y === p.y + (p.d ? a.i : 0)));
    if (pinned.length) all = pinned;
    if (!all.length) all = [{ w, loose: true, needs: [...w], kept: [], made: [], crosses: [], replaces: [], stack: 0 }];
    if (Object.keys(this.s.ice).length) all = all.map((p) => (p.loose ? p : { ...p, thaws: thawedBy(this.s.ice, p) }));
    // What the board gains from each spot: the word itself, words it makes, and words it takes off the board.
    const own = strength(this.s, w);
    const lost = (o) => (o && this.ev.info.has(o) ? this.ev.info.get(o).power * (1 - TUNING.offBoard) : 0);
    const value = (p) => own * (1 + p.stack * TUNING.stack + p.crosses.length * TUNING.cross + (p.thaws?.length || 0) * TUNING.thaw)
      - p.replaces.reduce((n, o) => n + lost(o), 0)
      + p.made.reduce((n, m) => n + strength(this.s, m.to) - lost(m.from) - (isFamiliar(m.to) ? 0 : own), 0);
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
    // Spelling or crossing a word keeps it from fading in a haunted world.
    const touched = { ...this.s.touched };
    for (const o of [...spelled, ...spot.crosses]) touched[o] = this.s.clock;
    const after = evaluate({ ...this.s, touched }, words, cells);
    const thaw = 1 + TUNING.thaw * (spot.thaws?.length || 0);
    const loose = this.s.adj === 'tangled' && !after.info.get(w).crosses.length ? TUNING.loose : 1;
    const chain = this.chains(w);
    const asked = bonusFor(this.s, w, spot.missing.length);
    const clues = [];
    let paid = 0;
    for (const o of spelled) {
      const clue = this.clueFor(o);
      const first = clue && !clues.includes(clue.word);
      if (first) clues.push(clue.word);
      paid += this.payout(o, first ? clue : null, after.info.get(o).bonus) * (o === w ? (chain ? TUNING.chain : 1) * asked * thaw * loose : 1);
    }
    paid = Math.max(1, Math.round(paid));
    return { w, level: words[w], clues, fits: !!themed(this.s, w), chain, asked, touched, paid, after, spots, spot, cells, words, spelled, cost: spot.cost, afford: this.s.ink + paid >= spot.cost };
  }
  /** Set a word. Ink is only ever spent here: `shown` is the check the player saw, in case prices moved since. */
  spell(w, pins, pick, shown) {
    const r = this.check(w, pins, pick);
    const { s } = this;
    if (!r.w) return null;
    if (shown) { r.cost = shown.cost; r.paid = shown.paid; }
    if (s.ink + r.paid < r.cost) return null;
    s.ink -= r.cost;
    s.heat += r.spot.missing.length;
    this.earn(r.paid);
    if (!hasRoot(s, 'RE', w)) {
      const crafted = count(r.spot.missing);
      for (const l of r.spot.needs) { if (crafted[l] > 0) crafted[l]--; else s.rack.splice(s.rack.indexOf(l), 1); }
    }
    s.words = r.words;
    s.cells = r.cells;
    s.touched = r.touched;
    if (r.spot.thaws?.length) { s.ice = { ...s.ice }; for (const k of r.spot.thaws) delete s.ice[k]; }
    if (s.last) s.seen[s.place] = (s.seen[s.place] || 0) + 1;
    s.last = null; // the new board has begun
    s.choices = null;
    s.prev = w;
    s.prevAt = s.clock;
    if (hasRule(s, 'warm')) s.simmer = Math.min(1, s.simmer + 1 / TUNING.simmerWords);
    s.hinted = null;
    s.spelt++;
    const used = { spell: true, reuse: r.spot.kept.length, stack: r.spot.stack, craft: r.spot.missing.length, fits: r.fits, clue: r.clues.length, 'rule-echoing': r.chain };
    for (const id in used) if (used[id]) s.did[id] = 1;
    for (const o of r.spelled) if (!(o in s.lexicon)) { s.lexicon[o] = s.board; s.found++; }
    const stars = this.starsFor(s.place);
    for (const o of r.spelled) {
      const root = fits(s.place, o);
      if (root && !(s.book[s.place] ||= []).includes(root)) s.book[s.place].push(root);
    }
    if (this.starsFor(s.place) > stars) { r.star = this.starsFor(s.place); s.stars = this.countStars(); }
    r.pages = 0;
    for (const c of r.clues) {
      const id = `${s.place}:${c}`;
      r.pages += (s.solved.includes(id) ? CLUE_PAGES / 2 : CLUE_PAGES) * (s.adj === 'secret' ? 2 : 1);
      if (!s.solved.includes(id)) s.solved.push(id);
      s.here.push(c);
      if (s.here.length < s.clues.length) continue;
      r.cleared = true;
      r.pages += CLEAR_PAGES;
      if (ADJECTIVES[s.adj].keepsRule && !s.mastered.includes(s.adj)) { s.mastered.push(s.adj); r.mastered = s.adj; }
    }
    s.cluePages += r.pages;
    r.pages *= worldPages(s);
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
      const p = allPlacements(this.s.cells, w, this.radius, isWord, this.s.ice).filter((q) => !q.covers && !q.made.length).sort((a, b) => b.crosses.length - a.crosses.length)[0];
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
    if (id === 'hint') this.s.hintWait /= 1.25;
    this.s.up[id]++;
    this.s.did.buy = 1;
    this.refresh();
    return true;
  }

  // ---- starting over ----
  /**
   * Pages this board is worth if you start over now: some for ink made, one for each
   * word that is new to you, and more for clues. Straight-line at first, so quitting early is never a trick.
   */
  pagesNow() {
    const { made, found, cluePages } = this.s;
    return whole(((made < 1000 ? made / 1000 : (made / 1000) ** 0.27) * 20 + found + cluePages) * worldPages(this.s));
  }
  strongest() { return Object.keys(this.s.words).sort((a, b) => strength(this.s, b) - strength(this.s, a)); }
  keepsakes() { return this.strongest().slice(0, this.s.perm.keep * 3); }
  startOver() {
    const { did, lexicon, tier, book, stars, seen, solved, mastered, roots, perm, board, played, place, adj } = this.s;
    const pages = this.s.pages + this.pagesNow();
    const last = this.strongest().slice(0, 15); // so words can still be kept with an upgrade bought afterwards
    const words = Object.fromEntries(this.keepsakes().map((w) => [w, 1]));
    this.s = { ...newState(), did: { ...did, over: 1 }, lexicon, tier, book, stars, seen, solved, mastered, roots, perm, pages, played, place, adj, board: board + 1, words, last };
    this.s.up.help = perm.help;
    this.drawChoices();
    this.goTo(this.s.choices[0]);
  }
  /** A new game starts in any easy place, with no adjective yet. */
  firstWorld() {
    const any = (ids) => ids[Math.floor(this.rng() * ids.length)];
    this.s.place = any(PLACE_IDS.filter((id) => PLACES[id].tier === 1));
    this.s.adj = 'plain';
    this.s.clues = this.drawClues();
    this.refresh();
    this.swap();
    this.s.swapWait = 0;
  }
  /** Pick where the board you are about to play is set. Only before its first word. */
  goTo({ place, adj }) {
    if (!this.s.last || !this.s.choices.some((c) => c.place === place && c.adj === adj)) return false;
    Object.assign(this.s, { place, adj, aim: null, rack: [], cells: {}, ice: {} });
    this.s.clues = this.drawClues();
    this.refresh();
    this.fillBoard();
    this.freeze();
    this.s.swapWait = 0;
    this.swap();
    this.s.swapWait = 0;
    return true;
  }
  /** Ice over part of a frozen board. The middle lines stay clear, so there is always a place to start. */
  freeze() {
    if (this.s.adj !== 'frozen') return;
    for (let x = -this.radius; x <= this.radius; x++) {
      for (let y = -this.radius; y <= this.radius; y++) {
        if (x && y && !this.s.cells[`${x},${y}`] && this.rng() < TUNING.ice) this.s.ice[`${x},${y}`] = 1;
      }
    }
  }
  lastingCost(id) { return ROOTS[id] ? ROOT_COST + 40 * this.s.roots.length : Math.round(LASTING[id].cost * LASTING[id].grow ** this.s.perm[id] / 10) * 10; }
  lastingMaxed(id) { return ROOTS[id] ? this.s.roots.includes(id) : this.s.perm[id] >= LASTING[id].max; }
  buyLasting(id) {
    const cost = this.lastingCost(id);
    if (this.lastingMaxed(id) || this.s.pages < cost) return false;
    this.s.pages -= cost;
    if (ROOTS[id]) this.s.roots.push(id); else this.s.perm[id]++;
    if (id === 'help') this.s.up.help++;
    if (id === 'keep') for (const w of (this.s.last || []).slice(0, this.s.perm.keep * 3)) this.s.words[w] ||= 1;
    this.refresh();
    if (id === 'keep') this.fillBoard();
    return true;
  }
}
