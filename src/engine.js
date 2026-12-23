// Turns the words you own into ink. Pure functions, so the same code runs the
// game, the "what will this do" preview and the simulator.
import { readBoard } from './board.js';
import { letterPower, themed, fitting } from './lexicon.js';
import { PLACES, TIERS } from './worlds.js';

export const TUNING = {
  rate: 0.012, // ink per second per point of strength
  fits: 4, // a word that fits the place, and again if it fits the adjective
  clue: 3, // what solving a clue pays, on top of fitting
  again: 0.5, // spelling a word again pays this much, and adds this much strength
  cross: 0.25, // per crossing on the board, to both words
  stack: 0.1, // per level a word's letters are raised above the board: a small thanks, not a goal
  offBoard: 0.1, // what a word earns once it is not on the board, such as KING after it became WING
  crossFit: 0.5, // when both words fit the world
  memory: 0.5, // per level of Good memory
  craftBase: 80, craftPoint: 30, // ink for a missing letter: base + points x this
  craftHeat: 1.2, craftCool: 12, // each one raises the price, which cools again (seconds per step)
  craftSkill: 0.75, // per level of cheaper crafting
  hintFirst: 60, hintGrow: 1.3, hintMost: 300, // seconds before the next hint: after the first, times this each time, at most
  type: 1.3,
  pay: 1.4,
  short: 0.5, // words too short for a harder place
  star: 0.05, // all ink, per star in the book
  // Adjectives:
  chain: 2, // Echoing
  simmer: 0.5, simmerWords: 12, simmerMinutes: 5, // Warm: words to full heat, minutes to lose it all
  deep: 1.5, deepLetters: 6, deepRack: 2, // Deep
  ice: 0.35, thaw: 0.25, // Frozen: how much of the board, and what each thawed square adds to the pay
  giant: 2, giantLetters: 6, giantShort: 5, // Giant
  windSwap: 4, windCraft: 1.5, // Windy
  hauntFits: 2, fadeSeconds: 180, fadeTo: 0.3, // Haunted
  tiny: 2, tinyShort: 5, // Tiny
  tangle: 2, loose: 0.5, // Tangled: crossings, and words that cross nothing
  curse: 0.25, curseWords: 4, // Cursed
};

export const ROOTS = {
  ER: { label: '-ER', text: 'words ×2', test: (w) => /..ER$/.test(w), power: 2 },
  ING: { label: '-ING', text: 'words ×2.5', test: (w) => /..ING$/.test(w), power: 2.5 },
  S: { label: '-S', text: 'words ×1.5', test: (w) => /..S$/.test(w), power: 1.5 },
  RE: { label: 'RE-', text: 'words return their letters', test: (w) => /^RE./.test(w) },
  UN: { label: 'UN-', text: 'words ×3', test: (w) => /^UN./.test(w), power: 3 },
};
export const hasRoot = (state, id, w) => state.roots.includes(id) && ROOTS[id].test(w);
/** An adjective's rule applies on its own boards. A few can be earned for every board. */
export const hasRule = (state, adj) => state.adj === adj || state.mastered.includes(adj);
/** A word first spelled on an earlier board. */
export const isOldFriend = (state, w) => state.perm.memory > 0 && state.lexicon[w] < state.board;

export const tooShort = (state, w) => w.length < Math.max(TIERS[PLACES[state.place].tier].short, state.adj === 'giant' ? TUNING.giantShort : 0);
/** The letter that spoils words right now in a cursed world, or null. It moves on as you spell. */
export const cursedLetter = (state) => (state.adj === 'cursed' ? 'ETAISORNLD'[(state.board * 3 + Math.floor(state.spelt / TUNING.curseWords) * 7) % 10] : null);
/** In a haunted world, how much of its strength a word has left. */
const faded = (state, w) => Math.max(TUNING.fadeTo, 1 - (1 - TUNING.fadeTo) * (state.clock - (state.touched[w] || 0)) / TUNING.fadeSeconds);

/** A word's strength on its own, before crossings. */
export function strength(state, w, level = 1) {
  let p = letterPower(w) * (1 + TUNING.again * (level - 1) ** 0.7);
  const fit = fitting(state, w);
  p *= TUNING.fits ** fit.length;
  if (fit.length && state.adj === 'haunted') p *= TUNING.hauntFits;
  if (isOldFriend(state, w)) p *= 1 + TUNING.memory * state.perm.memory;
  if (w.length >= TUNING.deepLetters && hasRule(state, 'deep')) p *= TUNING.deep;
  if (tooShort(state, w)) p *= TUNING.short;
  if (state.adj === 'tiny' && w.length < TUNING.tinyShort) p *= TUNING.tiny;
  if (state.adj === 'giant' && w.length >= TUNING.giantLetters) p *= TUNING.giant;
  for (const r of state.roots) if (ROOTS[r].power && ROOTS[r].test(w)) p *= ROOTS[r].power;
  return p;
}
export const warmth = (state) => (hasRule(state, 'warm') ? 1 + TUNING.simmer * state.simmer : 1);

/** Everything the words produce. `words` maps each word to its level. */
export function evaluate(state, words = state.words, cells = state.cells) {
  const info = new Map();
  for (const w in words) info.set(w, { w, fits: !!themed(state, w), level: words[w], power: strength(state, w, words[w]), bonus: 0, crosses: [], stack: 0, onBoard: false });
  const board = readBoard(cells);
  const tangle = state.adj === 'tangled' ? TUNING.tangle : 1;
  for (const run of board.words) {
    const it = info.get(run.w);
    if (!it) continue;
    it.onBoard = true;
    it.stack += run.stack;
    it.crosses.push(...run.crosses);
    it.bonus += run.stack * TUNING.stack;
    for (const o of run.crosses) it.bonus += (it.fits && themed(state, o) ? TUNING.crossFit : TUNING.cross) * tangle;
  }
  const all = TUNING.type ** state.up.type * warmth(state) * (1 + TUNING.star * state.stars);
  let rate = 0;
  for (const it of info.values()) {
    it.power *= 1 + it.bonus;
    if (!it.onBoard) it.power *= TUNING.offBoard;
    if (state.adj === 'tangled' && !it.crosses.length) it.power *= TUNING.loose;
    if (state.adj === 'haunted') { it.fade = faded(state, it.w); it.power *= it.fade; }
    // Whole ink by the minute, and never nothing, so that what each word shows adds up to the total.
    it.rate = Math.max(1, Math.round(it.power * TUNING.rate * all * 60)) / 60;
    rate += it.rate;
  }
  return { info, board, rate, pay: all * TUNING.pay ** state.up.pay };
}
