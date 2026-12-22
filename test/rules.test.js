import test from 'node:test';
import assert from 'node:assert/strict';
import dictionary from '../src/dictionary.js';
import { setDictionary, fits, isWord, letterPower } from '../src/lexicon.js';
import { COMMON } from '../src/words.js';
import { WORLDS, WORLD_IDS } from '../src/worlds.js';
import { evaluate } from '../src/engine.js';
import { Hints, HINT_IDS } from '../src/hints.js';
import { Game, newState } from '../src/game.js';

setDictionary(dictionary);
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const game = (extra = {}, seed = 1) => new Game({ ...newState(), ...extra }, rng(seed));
const across = (w) => Object.fromEntries([...w].map((c, i) => [`${i - 2},0`, { c, h: 1 }]));
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${a} vs ${b}`);

test('every listed word is spellable, and every clue fits an ordinary rack', () => {
  for (const w of COMMON) assert.ok(isWord(w.toUpperCase()), w);
  for (const id of WORLD_IDS) {
    for (const w of WORLDS[id].fits) assert.ok(isWord(w), w);
    for (const [w] of WORLDS[id].clues) assert.ok(isWord(w) && w.length <= 8, w);
  }
});
test('forms of a themed word fit too, coincidences do not', () => {
  for (const w of ['SWINGS', 'SWINGING', 'HOPPED', 'SLIDING', 'SHOUTED']) assert.ok(fits('playground', w), w);
  for (const w of ['BUNNY', 'ARMY', 'HOPED', 'OVEN']) assert.equal(fits('playground', w), null, w);
  assert.ok(fits('kitchen', 'OVENS') && fits('seaside', 'WAVES'));
});
test('any real word pays and keeps earning, gibberish does not', () => {
  const g = game({ rack: [...'TABLEQZX'] });
  assert.ok(g.check('TABQ').error);
  assert.equal(g.spell('HOUSE'), null, 'no ink to craft with yet');
  const r = g.spell('TABLE');
  assert.ok(r.paid > 0 && g.s.ink === r.paid && g.ev.rate > 0);
  assert.equal(g.s.rack.join(''), 'QZX');
  assert.ok(letterPower('TABLES') > letterPower('TABLE'));
});
test('off-theme words always work, fitting ones count double', () => {
  const g = game({ rack: [...'TABLESAND'] });
  assert.ok(g.check('TABLE').paid > 0 && !g.check('TABLE').fits);
  const other = game({ rack: [...'TABLESAND'], world: 'seaside' });
  assert.ok(other.check('SAND').fits);
  close(other.payout('SAND'), 2 * letterPower('SAND'));
});
test('solving clues reveals more, pays lead and finally keeps the rule', () => {
  const g = game();
  for (let i = 0; i < 8; i++) {
    const c = g.openClues()[0];
    g.s.ink = 1e6;
    const r = g.spell(c.word);
    assert.deepEqual(r?.clues, [c.word]);
    if (i < 7) assert.equal(g.s.mastered.length, 0);
  }
  assert.ok(g.leadNow() > 4);
  assert.deepEqual([g.s.mastered, g.openClues().length, g.s.solvedNow], [['playground'], 0, 8]);
  g.startOver();
  assert.ok(g.buyWorld('kitchen'));
  g.s.prev = 'CAT';
  assert.ok(g.chains('TOP'), 'the playground rule came along');
});
test('each world plays by its own rule', () => {
  const play = game({ rack: [...'TOPXXXXX'] });
  const plain = play.check('TOP').paid;
  play.s.prev = 'CAT';
  close(play.check('TOP').paid, 2 * plain);
  const cook = game({ world: 'kitchen', words: { TABLE: 1 } });
  const cold = cook.ev.rate;
  for (let i = 0; i < 400; i++) cook.tick(1);
  close(cook.ev.rate, 3 * cold);
  const sea = game({ world: 'seaside' });
  assert.equal(sea.rackSize, 10);
});
test('the preview tells the truth', () => {
  const g = game({ rack: [...'SWINGTOW'], words: { TABLE: 1 } });
  const said = g.check('SWING');
  const before = g.s.ink;
  g.spell('SWING');
  close(g.s.ink - before, said.paid);
  close(g.ev.rate, said.after.rate);
});
test('bad racks never get stuck', () => {
  const racks = ['VVWJQXKZ', 'QQQQQQQQ', 'IIIIUUUU', 'BCDFGHJK', 'ZZZXXXVV', 'EEEEEEEE', 'JVQXZWKY', 'AAAAAAAA', ''];
  for (const world of WORLD_IDS) for (const rack of racks) {
    for (let seed = 1; seed <= 6; seed++) {
      const g = game({ rack: [...rack], world }, seed);
      let worst = 0;
      let since = 0;
      for (let words = 0; words < 12;) {
        const h = g.hint();
        if (h) { assert.ok(g.spell(h.w)); words++; worst = Math.max(worst, since); since = 0; continue; }
        if (g.swap()) assert.ok(g.spellable().some((f) => f.w.length >= 4), 'a swapped rack always has a word');
        g.tick(0.5);
        since += 0.5;
        assert.ok(since < 14, `stuck from ${rack}`);
      }
    }
  }
});
test('a rack that fills up by itself can always spell something', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const g = game({ rack: [] }, seed);
    while (g.s.rack.length < g.rackSize) g.tick(0.5);
    assert.ok(g.spellable().length, g.s.rack.join(''));
  }
});
test('letters on the board are free to use', () => {
  const g = game({ rack: [...'WINGXXXX'], words: { TREES: 1 }, cells: across('TREES') });
  const r = g.check('SWING');
  const i = r.spots.findIndex((p) => p.needs.join('') === 'WING' && p.crosses.join() === 'TREES');
  assert.ok(i >= 0);
  assert.equal(r.spots[i].cost, 0);
  const before = g.ev.info.get('TREES').rate;
  g.spell('SWING', [], i);
  assert.equal(g.s.rack.join(''), 'XXXX');
  assert.ok(g.ev.info.get('TREES').rate > before, 'crossing helps both');
  assert.equal(g.ev.board.words.length, 2);
  assert.ok(g.takeOff('SWING'));
  assert.deepEqual(g.s.cells, across('TREES'));
  assert.equal(g.s.words.SWING, 1, 'still working');
});
test('missing letters can be crafted, and the price rises and cools', () => {
  const g = game({ rack: [...'SINGXXXX'], ink: 500 });
  const r = g.check('SWING');
  assert.deepEqual(r.spot.missing, ['W']);
  assert.equal(r.cost, 20);
  g.spell('SWING');
  assert.equal(g.s.rack.join(''), 'XXXX');
  close(g.s.ink, 500 - r.cost + r.paid);
  assert.ok(g.letterPrice('W') > 20 && g.letterPrice('E') < g.letterPrice('Q'));
  for (let i = 0; i < 40; i++) g.tick(1);
  close(g.letterPrice('W'), 20);
});
test('a word with nowhere to go still works', () => {
  const g = game({ rack: [...'QUIZXXXX'], up: { land: -3 }, words: { TREES: 1 }, cells: across('TREES') });
  const r = g.spell('QUIZ');
  assert.ok(r.paid > 0 && r.spot.loose && g.s.words.QUIZ === 1);
});
test('starting over always pays, and what you buy changes the next board', () => {
  const g = game({ rack: [...'CATTREEX'] });
  g.spell('CAT');
  const worth = g.leadNow();
  assert.ok(worth > 0);
  g.startOver();
  close(g.s.lead, worth);
  assert.deepEqual([g.wordCount, g.s.ink, g.s.board, g.s.lexicon.CAT], [0, 0, 2, 1]);
  g.s.lead = 50;
  const size = g.s.rack.length;
  for (const id of ['rack', 'keep', 'memory', 'ER']) assert.ok(g.forge(id));
  assert.deepEqual(Object.keys(g.s.words), ['CAT'], 'words can be kept right after starting over');
  assert.equal(g.rackSize, size + 1);
  g.s.words = {};
  g.s.cells = {};
  g.refresh();
  g.s.rack = [...'CATBAKERX'];
  assert.ok(g.payout('CAT') > letterPower('CAT') * 1.49, 'an old friend is stronger');
  g.s.prev = null;
  close(g.payout('BAKER'), letterPower('BAKER') * 2);
  g.spell('CAT');
  g.startOver();
  assert.deepEqual(Object.keys(g.s.words), ['CAT'], 'and they come along again');
});
test('quitting early is never worth more per ink than carrying on a little', () => {
  const lead = (made) => game({ made }).leadNow();
  close(lead(100), 2 * lead(50));
  assert.ok(lead(1000) > lead(100) && lead(100) > lead(20) && lead(1) > 0);
});
test('stacking: KING, WING, SWING', () => {
  const g = game({ rack: [...'WSXXXXXX'], words: { KING: 1 }, cells: across('KING') });
  const onLine = (r) => r.spots.findIndex((p) => p.replaces.length);
  let r = g.check('WING');
  let i = onLine(r);
  assert.deepEqual([r.spots[i].needs, r.spots[i].replaces, r.spots[i].stack], [['W'], ['KING'], 1]);
  const plain = g.payout('WING');
  g.spell('WING', [], i);
  close(g.ev.info.get('WING').bonus, 0.2);
  assert.ok(g.s.made > plain, 'a stack pays more');
  assert.ok(g.s.words.KING, 'the old word keeps working');
  r = g.check('SWING');
  i = onLine(r);
  assert.deepEqual(r.spots[i].needs, ['S']);
  r = g.spell('SWING', [], i);
  assert.deepEqual(r.clues, ['SWING']);
  assert.deepEqual(g.ev.board.words.map((b) => b.w), ['SWING']);
});
test('stacking never covers a whole word, and crossing words must stay real', () => {
  const g = game({ rack: [...'BOATSXXX'], words: { KING: 1 }, cells: across('KING') });
  for (const p of g.spots('BOAT')) assert.ok(!p.replaces.length);
  // T I N down through the I of KING: covering the I must leave a real word both ways.
  const cells = { ...across('KING'), '-1,-1': { c: 'T', h: 1 }, '-1,1': { c: 'N', h: 1 } };
  const h = game({ rack: [...'OAEXXXXX'], words: { KING: 1, TIN: 1 }, cells });
  for (const p of h.spots('KONG')) assert.ok(!p.replaces.length || p.made.every((m) => m.to === 'TON'));
  const board = game({ rack: [...'SENDINGA'], words: { KING: 1 }, cells: across('KING') });
  for (let n = 0; n < 15; n++) {
    board.s.ink = 1e6;
    board.spell(board.hint()?.w || 'SEND');
    board.s.swapWait = 0;
    board.swap();
    for (const b of board.ev.board.words) assert.ok(isWord(b.w) && board.s.words[b.w], b.w);
  }
});
test('worlds are bought with lead, in any order', () => {
  const g = game({ rack: [...'CATXXXXX'], lead: 20 });
  g.spell('CAT');
  assert.ok(g.buyWorld('seaside'), 'can buy mid-board');
  assert.deepEqual([g.s.world, g.s.lead], ['playground', 17]);
  g.startOver();
  g.goTo('kitchen');
  assert.equal(g.s.world, 'playground', 'not bought yet');
  const { lead } = g.s;
  assert.ok(g.buyWorld('kitchen') && !g.buyWorld('kitchen'));
  assert.equal(g.s.world, 'kitchen', 'buying between boards goes there');
  close(g.s.lead, lead - 8);
  g.startOver();
  assert.deepEqual([g.s.worlds, g.s.world], [['playground', 'seaside', 'kitchen'], 'kitchen']);
  const poor = game({ lead: 2.9 });
  assert.equal(poor.buyWorld('kitchen'), false);
});
test('saves from before worlds cost lead keep the worlds they had', () => {
  const old = (extra) => { const st = { ...newState(), ...extra }; delete st.worlds; return new Game(st).s.worlds; };
  assert.deepEqual(old({ solved: ['SWING'] }), ['playground']);
  assert.deepEqual(old({ solved: ['SWING', 'TAG', 'SLIDE', 'LADDER'] }), ['playground', 'kitchen']);
  assert.deepEqual(old({ world: 'seaside', solved: ['SWING', 'TAG', 'SLIDE', 'LADDER', 'OVEN', 'SPOON', 'WHISK', 'APRON'] }), ['playground', 'kitchen', 'seaside']);
});

test('hints stop once a move has been used, and only offer stacks that work', () => {
  const game = new Game(null, () => 0.3);
  const hints = new Hints(game);
  assert.match(hints.tick(0), /Tap letters/);
  game.s.rack = [...'KINGTOP'];
  game.spell('KING');
  hints.refresh();
  assert.doesNotMatch(hints.tick(0.1), /Tap letters/);
  game.s.words.TOP = 1; game.s.words.AT = 1;
  game.refresh();
  game.s.rack = [...'WQQ'];
  const seen = new Set();
  for (let i = 0; i < 30; i++) seen.add(hints.tick(21));
  assert.ok(seen.has('Put W on KING to make WING'), [...seen].join(' | '));
  for (const id of HINT_IDS) game.s.did[id] = 1;
  hints.tick(21);
  assert.equal(hints.tick(21), '');
});
