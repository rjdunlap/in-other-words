import test from 'node:test';
import assert from 'node:assert/strict';
import dictionary from '../src/dictionary.js';
import { setDictionary, meaning, isWord } from '../src/lexicon.js';
import { VOCAB } from '../src/words.js';
import { allPlacements, buildGrid } from '../src/board.js';
import { evaluate } from '../src/engine.js';
import { Game, newState } from '../src/game.js';

setDictionary(dictionary);
const board = (...words) => words.map(([w, x, y, d, extra], i) => ({ id: i + 1, w, x, y, d, ...extra }));
const state = (words, extra = {}) => ({ ...newState(), words, nextId: words.length + 1, ...extra });

test('every hand-tuned word has one family and is spellable', () => {
  const all = Object.values(VOCAB).flat();
  assert.equal(new Set(all).size, all.length);
  for (const w of all) assert.ok(isWord(w.toUpperCase()), w);
});
test('inflections inherit, coincidences do not', () => {
  for (const [w, root] of [['TREES', 'TREE'], ['FIRED', 'FIRE'], ['LOGGER', 'LOG'], ['FERRIES', 'FERRY'], ['ASHES', 'ASH'], ['BAKING', 'BAKE'], ['RAINY', 'RAIN'], ['BIGGER', 'BIG']]) assert.equal(meaning(w).root, root, w);
  for (const w of ['STARED', 'FLOWER', 'CHARES', 'MISTER', 'QUIET']) assert.equal(meaning(w).family, 'plain', w);
});
test('words must cross and may not touch side by side', () => {
  const grid = buildGrid(board(['TREE', 0, 0, 0]));
  const ps = allPlacements(grid, 'EMBER', 4);
  assert.ok(ps.length && ps.every((p) => p.d === 1 && p.crosses.length === 1));
  const two = buildGrid(board(['TREE', 0, 0, 0], ['EMBER', 2, 0, 1]));
  assert.ok(!allPlacements(two, 'ELM', 4).some((p) => p.d === 1 && p.x === 3), 'would touch EMBER');
});
test('a longer word grows over a shorter one and keeps its crossings', () => {
  const g = new Game(state(board(['LOG', 0, 0, 0], ['GLOW', 2, 0, 1]), { rack: [...'SXXXXXX'] }));
  const before = g.ev.info.get(1).power;
  const { options } = g.findPlays('LOGS');
  assert.equal(options.length, 1);
  g.place(options[0]);
  assert.deepEqual(g.s.words.map((w) => w.w), ['GLOW', 'LOGS']);
  assert.equal(g.s.words[1].grown, 1);
  assert.ok(g.ev.info.get(3).power > before && g.ev.info.get(3).links.includes(2));
  assert.equal(g.s.rack.length, 6);
});
test('feeding links and boosts strengthen, repeats weaken', () => {
  const alone = evaluate(state(board(['TREE', 0, 0, 0]))).rate.wood;
  assert.ok(Math.abs(evaluate(state(board(['TREE', 0, 0, 0], ['EMBER', 2, 0, 1]))).rate.wood / alone - 1.5) < 1e-9);
  assert.ok(evaluate(state(board(['TREE', 0, 0, 0], ['TURBO', 0, 0, 1]))).rate.wood > alone);
  const ev = evaluate(state(board(['TREE', 0, 0, 0], ['TREES', 0, 3, 0])));
  assert.ok(ev.info.get(2).rate < ev.info.get(1).rate);
});
test('resources are conserved, and holding wood saves it', () => {
  const g = new Game(state(board(['AXE', 0, 0, 0], ['EMBER', 2, 0, 1], ['BOOK', 0, 2, 0])));
  for (let i = 0; i < 100; i++) g.tick(0.1);
  const total = g.s.res.wood + g.s.res.char + g.s.res.ink;
  assert.ok(Math.abs(total - g.ev.rate.wood * 10) < 1e-6);
  g.toggleHold('wood');
  const { char } = g.s.res;
  g.s.hold.char = true;
  g.tick(1);
  assert.equal(g.s.res.char, char);
});
test('the first rack can start the game, and a free redraw always can', () => {
  const g = new Game();
  assert.ok(g.spellable('wood').length);
  for (let i = 0; i < 20; i++) { g.redraw(); assert.ok(g.spellable('wood').length); }
});
test('publishing keeps the lexicon and the chosen root', () => {
  const g = new Game(state(board(['TREE', 0, 0, 0]), { inkMade: 1e6, goal: 10, lexicon: { TREE: 'wood' }, up: { wood: 3, fire: 0, ink: 0, post: 0, rack: 0, land: 1 } }));
  assert.ok(g.publish('ER'));
  assert.deepEqual([g.s.words.length, g.s.roots, g.s.lexicon.TREE, g.s.up.wood, g.s.volume], [0, ['ER'], 'wood', 0, 2]);
});
test('undo restores the board, letters and lexicon', () => {
  const g = new Game(state(board(['TREE', 0, 0, 0]), { rack: [...'MBERXXX'] }));
  const words = g.s.words;
  g.place(g.findPlays('EMBER').options[0]);
  g.remove(1);
  g.undo();
  g.undo();
  assert.deepEqual([g.s.words, [...g.s.rack].sort().join(''), g.s.lexicon], [words, 'BEMRXXX', {}]);
  assert.equal(g.undo(), null);
});
