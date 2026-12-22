// Turns the words you own into ink. Pure functions, so the same code runs the
// game, the "what will this do" preview and the simulator.
import { readBoard } from './board.js';
import { letterPower, fits } from './lexicon.js';

export const TUNING = {
  rate: 0.012, // ink per second per point of strength
  fits: 2, // a word that fits the world
  clue: 3, // what solving a clue pays, on top of fitting
  again: 0.5, // spelling a word again pays this much, and adds this much strength
  cross: 0.25, // per crossing on the board, to both words
  stack: 0.2, // per level a word's letters are raised above the board
  crossFit: 0.5, // when both words fit the world
  memory: 0.5, // per level of Good memory
  craftBase: 8, craftPoint: 3, // ink for a missing letter: base + points x this
  craftHeat: 1.2, craftCool: 12, // each one raises the price, which cools again (seconds per step)
  craftSkill: 0.75, // per level of Cheap sorts
  type: 1.3,
  pay: 1.4,
  chain: 2, // Playground
  simmer: 2, simmerMinutes: 5, // Kitchen
  deep: 2, deepLetters: 6, deepRack: 2, // Seaside
};

export const ROOTS = {
  ER: { label: '-ER', text: 'Words ending in ER are twice as strong.', test: (w) => /..ER$/.test(w), power: 2 },
  ING: { label: '-ING', text: 'Words ending in ING are two and a half times as strong.', test: (w) => /..ING$/.test(w), power: 2.5 },
  S: { label: '-S', text: 'Words ending in S are 50% stronger.', test: (w) => /..S$/.test(w), power: 1.5 },
  RE: { label: 'RE-', text: 'Words starting with RE give their letters back.', test: (w) => /^RE./.test(w) },
  UN: { label: 'UN-', text: 'Words starting with UN are three times as strong.', test: (w) => /^UN./.test(w), power: 3 },
};
export const hasRoot = (state, id, w) => state.roots.includes(id) && ROOTS[id].test(w);
/** A world's rule applies on its own boards, and everywhere once all its clues are solved. */
export const hasRule = (state, world) => state.world === world || state.mastered.includes(world);
/** A word first spelled on an earlier board. */
export const isOldFriend = (state, w) => state.perm.memory > 0 && state.lexicon[w] < state.board;

/** A word's strength on its own, before crossings. */
export function strength(state, w, level = 1) {
  let p = letterPower(w) * (1 + TUNING.again * (level - 1) ** 0.7);
  if (fits(state.world, w)) p *= TUNING.fits;
  if (isOldFriend(state, w)) p *= 1 + TUNING.memory * state.perm.memory;
  if (w.length >= TUNING.deepLetters && hasRule(state, 'seaside')) p *= TUNING.deep;
  for (const r of state.roots) if (ROOTS[r].power && ROOTS[r].test(w)) p *= ROOTS[r].power;
  return p;
}
export const warmth = (state) => (hasRule(state, 'kitchen') ? 1 + TUNING.simmer * state.simmer : 1);

/** Everything the words produce. `words` maps each word to its level. */
export function evaluate(state, words = state.words, cells = state.cells) {
  const info = new Map();
  for (const w in words) info.set(w, { w, fits: !!fits(state.world, w), level: words[w], power: strength(state, w, words[w]), bonus: 0, crosses: [], stack: 0, onBoard: false });
  const board = readBoard(cells);
  for (const run of board.words) {
    const it = info.get(run.w);
    if (!it) continue;
    it.onBoard = true;
    it.stack += run.stack;
    it.crosses.push(...run.crosses);
    it.bonus += run.stack * TUNING.stack;
    for (const o of run.crosses) it.bonus += it.fits && fits(state.world, o) ? TUNING.crossFit : TUNING.cross;
  }
  const all = TUNING.type ** state.up.type * warmth(state);
  let rate = 0;
  for (const it of info.values()) {
    it.power *= 1 + it.bonus;
    it.rate = it.power * TUNING.rate * all;
    rate += it.rate;
  }
  return { info, board, rate, pay: all * TUNING.pay ** state.up.pay };
}
