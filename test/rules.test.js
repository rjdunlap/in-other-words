import test from 'node:test';
import assert from 'node:assert/strict';
import dictionary from '../src/dictionary.js';
import { setDictionary, fits, isWord, letterPower } from '../src/lexicon.js';
import { COMMON } from '../src/words.js';
import { WORLDS, WORLD_IDS } from '../src/worlds.js';
import { evaluate } from '../src/engine.js';
import { Game, newState } from '../src/game.js';

setDictionary(dictionary);
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const game = (extra = {}, seed = 1) => new Game({ ...newState(), ...extra }, rng(seed));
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
  assert.ok(g.check('TABQ').error && g.check('HOUSE').error);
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
test('solving clues reveals more, opens the next world and finally keeps the rule', () => {
  const g = game();
  const opened = [];
  for (let i = 0; i < 8; i++) {
    const c = g.openClues()[0];
    g.aimAt(c.word);
    g.s.swapWait = 0;
    g.swap();
    const r = g.spell(c.word);
    assert.equal(r?.clue?.word, c.word);
    if (r.opened) opened.push(i, r.opened);
    if (i < 7) assert.equal(g.s.mastered.length, 0);
  }
  assert.deepEqual(opened, [3, 'kitchen']);
  assert.deepEqual([g.s.mastered, g.openClues().length, g.s.solvedNow], [['playground'], 0, 8]);
  g.startOver('kitchen');
  assert.equal(g.s.world, 'kitchen');
  g.goTo('seaside');
  assert.equal(g.s.world, 'kitchen', 'still locked');
  g.s.prev = 'CAT';
  assert.ok(g.chains('TOP'), 'the playground rule came along');
});
test('each world plays by its own rule', () => {
  const play = game({ rack: [...'TOPXXXXX'] });
  const plain = play.payout('TOP');
  play.s.prev = 'CAT';
  close(play.payout('TOP'), 2 * plain);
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
    for (let seed = 1; seed <= 12; seed++) {
      const g = game({ rack: [...rack], world }, seed);
      let worst = 0;
      let since = 0;
      for (let words = 0; words < 25;) {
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
test('crossing words on the press helps, and takes no letters', () => {
  const g = game({ words: { TREE: 1, STREAM: 1, TABLE: 1 } });
  const before = g.ev.rate;
  g.fillPress();
  assert.ok(g.s.press.length >= 2 && g.ev.rate > before);
  assert.equal(g.s.rack.length, 8);
  for (const p of [...g.s.press]) g.takeOff(p.w);
  close(g.ev.rate, before);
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
