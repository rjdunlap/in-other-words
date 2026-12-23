import test from 'node:test';
import assert from 'node:assert/strict';
import dictionary from '../src/dictionary.js';
import expanded from '../src/expanded.js';
import { versionNow } from '../tools/version.mjs';
import { setDictionary, fits, isWord, letterPower } from '../src/lexicon.js';
import { COMMON } from '../src/words.js';
import { PLACES, PLACE_IDS, ADJ_IDS, themeWords } from '../src/worlds.js';
import { define } from '../src/definitions.js';
import { cursedLetter } from '../src/engine.js';
import { readThemes, problems } from '../tools/themes.mjs';
import { Hints, HINT_IDS } from '../src/hints.js';
import { Game, newState } from '../src/game.js';
import { Lesson } from '../src/lesson.js';

setDictionary(dictionary);
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const game = (extra = {}, seed = 1) => new Game({ ...newState(), ...extra }, rng(seed));
const across = (w) => Object.fromEntries([...w].map((c, i) => [`${i - 2},0`, { c, h: 1 }]));
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${a} vs ${b}`);

test('every listed word is spellable, and every clue fits an ordinary rack', () => {
  for (const w of COMMON) assert.ok(isWord(w.toUpperCase()), w);
  for (const id of [...PLACE_IDS, ...ADJ_IDS]) for (const w of themeWords(id)) assert.ok(isWord(w), w);
});
test('the theme files are sound, and built', () => {
  const themes = readThemes();
  assert.deepEqual(problems(themes, isWord, ADJ_IDS), []);
  assert.deepEqual(themes.map((t) => [t.id, t.words, t.clues]), PLACE_IDS.map((id) => [id, PLACES[id].fits, PLACES[id].clues]), 'run npm run build');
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
test('off-theme words always work, fitting ones count four times, for the place and for the adjective', () => {
  const g = game({ rack: [...'TABLESAND'] });
  assert.ok(g.check('TABLE').paid > 0 && !g.check('TABLE').fits);
  const other = game({ rack: [...'TABLESAND'], place: 'seaside' });
  assert.ok(other.check('SAND').fits);
  close(other.payout('SAND'), 4 * letterPower('SAND'));
  assert.ok(game({ place: 'seaside' }).payout('SAND') > game({ place: 'seaside' }).payout('TABLES'), 'a short theme word beats a longer one');
  close(game({ adj: 'frozen', place: 'ski-lodge' }).payout('SNOW'), 16 * letterPower('SNOW'));
});
test('solving clues shows more, pays pages and finally keeps the rule', () => {
  const g = game();
  for (let i = 0; i < 8; i++) {
    const c = g.openClues()[0];
    g.s.ink = 1e6;
    const r = g.spell(c.word);
    assert.deepEqual(r?.clues, [c.word]);
    if (i < 7) assert.equal(g.s.mastered.length, 0);
  }
  assert.ok(g.pagesNow() > 80);
  assert.deepEqual([g.s.mastered, g.openClues().length, g.s.here.length], [['echoing'], 0, 8]);
  g.startOver();
  g.s.prev = 'CAT';
  assert.ok(g.chains('TOP'), 'the echoing rule came along');
});
test('each world plays by its own rule', () => {
  const play = game({ rack: [...'TOPXXXXX'] });
  const plain = play.check('TOP').paid;
  play.s.prev = 'CAT';
  close(play.check('TOP').paid, 2 * plain);
  const cook = game({ adj: 'warm', words: { TABLE: 1 } });
  const cold = cook.ev.rate;
  cook.s.simmer = 1;
  cook.refresh();
  assert.ok(Math.abs(cook.ev.rate - 1.5 * cold) < 0.1);
  const sea = game({ adj: 'deep' });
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
  // Every place meets two racks and two adjectives.
  PLACE_IDS.forEach((place, n) => racks.filter((_, m) => (n + m) % 5 === 0).forEach((rack) => {
    const adj = ADJ_IDS[(n + rack.length + racks.indexOf(rack)) % ADJ_IDS.length];
    const g = game({ rack: [...rack], place, adj }, n + 1);
    let worst = 0;
    let since = 0;
    for (let words = 0; words < 12;) {
      const h = g.hint();
      if (h) { assert.ok(g.spell(h.w)); words++; worst = Math.max(worst, since); since = 0; continue; }
      if (g.swap()) assert.ok(g.spellable().some((f) => f.w.length >= 4), 'a swapped rack always has a word');
      g.tick(0.5);
      since += 0.5;
      assert.ok(since < 14, `stuck from ${rack} in ${adj} ${place}`);
    }
  }))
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
  const g = game({ rack: [...'SINGXXXX'], ink: 5000 });
  const r = g.check('SWING');
  assert.deepEqual(r.spot.missing, ['W']);
  assert.equal(r.cost, 200);
  g.spell('SWING');
  assert.equal(g.s.rack.join(''), 'XXXX');
  close(g.s.ink, 5000 - r.cost + r.paid);
  assert.ok(g.letterPrice('W') > 200 && g.letterPrice('E') < g.letterPrice('Q'));
  for (let i = 0; i < 40; i++) g.tick(1);
  close(g.letterPrice('W'), 200);
  assert.equal(game({ rack: [...'XXXXXXXX'], ink: 5000 }).check('CAT').cost, ['C', 'A', 'T'].reduce((n, l, i) => n + g.letterPrice(l, i), 0), 'the prices shown add up');
});
test('a word with nowhere to go still works', () => {
  const g = game({ rack: [...'QUIZXXXX'], up: { land: -3 }, words: { TREES: 1 }, cells: across('TREES') });
  const r = g.spell('QUIZ');
  assert.ok(r.paid > 0 && r.spot.loose && g.s.words.QUIZ === 1);
});
test('starting over always pays, and what you buy changes the next board', () => {
  const g = game({ rack: [...'CATTREEX'] });
  g.spell('CAT');
  const worth = g.pagesNow();
  assert.ok(worth > 0);
  g.startOver();
  close(g.s.pages, worth);
  assert.deepEqual([g.wordCount, g.s.ink, g.s.board, g.s.lexicon.CAT], [0, 0, 2, 1]);
  g.s.pages = 1000;
  const size = g.s.rack.length;
  for (const id of ['rack', 'keep', 'memory', 'ER']) assert.ok(g.buyLasting(id));
  assert.deepEqual(Object.keys(g.s.words), ['CAT'], 'words can be kept right after starting over');
  assert.equal(g.rackSize, size + 1);
  g.s.words = {};
  g.s.cells = {};
  g.refresh();
  Object.assign(g.s, { rack: [...'CATBAKERX'], place: 'playground', adj: 'echoing' });
  assert.ok(g.payout('CAT') > letterPower('CAT') * 1.49, 'an old friend is stronger');
  g.s.prev = null;
  close(g.payout('BAKER'), letterPower('BAKER') * 2);
  g.spell('CAT');
  g.startOver();
  assert.deepEqual(Object.keys(g.s.words), ['CAT'], 'and they come along again');
});
test('quitting early is never worth more per ink than carrying on a little', () => {
  const pages = (made) => game({ made }).pagesNow();
  close(pages(100), 2 * pages(50));
  assert.ok(pages(1000) > pages(100) && pages(100) > pages(20) && pages(1) > 0);
});
test('stacking: KING, WING, SWING', () => {
  const g = game({ rack: [...'WSXXXXXX'], words: { KING: 1 }, cells: across('KING') });
  const onLine = (r) => r.spots.findIndex((p) => p.replaces.length);
  let r = g.check('WING');
  let i = onLine(r);
  assert.deepEqual([r.spots[i].needs, r.spots[i].replaces, r.spots[i].stack], [['W'], ['KING'], 1]);
  const plain = g.payout('WING');
  g.spell('WING', [], i);
  close(g.ev.info.get('WING').bonus, 0.1);
  assert.ok(g.s.made > plain, 'a stack pays more');
  close(g.ev.info.get('KING').power, 0.1 * letterPower('KING'));
  r = g.check('SWING');
  i = onLine(r);
  assert.deepEqual(r.spots[i].needs, ['S']);
  r = g.spell('SWING', [], i);
  assert.deepEqual(r.clues, ['SWING']);
  assert.deepEqual(g.ev.board.words.map((b) => b.w), ['SWING']);
});
test('a singular solves a plural clue, and the other way round', () => {
  const solve = (place, clue, w) => { const g = game({ place, clues: [clue], here: [] }); return g.clueFor(w)?.word; };
  assert.equal(solve('candy-store', 'JAW', 'JAWS'), 'JAW');
  assert.equal(solve('circus', 'RINGS', 'RING'), 'RINGS');
  assert.equal(solve('camping', 'MATCHES', 'MATCH'), 'MATCHES');
  assert.equal(solve('autumn', 'LEAVES', 'LEAVE'), undefined);
  assert.equal(solve('castle', 'PRINCESS', 'PRINCES'), undefined);
});
test('a saved board whose clue was rewritten gets the new one', () => {
  const g = game();
  const old = { ...structuredClone(g.s), place: 'candy-store', clues: ['JAWS', 'GUM', 'GONE'], here: ['JAWS'] };
  const { clues, here } = new Game(old).s;
  assert.deepEqual([clues[0], clues[1], here], ['JAW', 'GUM', ['JAW']]);
  assert.ok(new Game(old).clues().every((c) => c.text));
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
test('each start over offers three different worlds, and pages opens harder ones', () => {
  for (let seed = 1; seed < 30; seed++) {
    const g = game({ rack: [...'CATXXXXX'], pages: 1000 }, seed);
    g.spell('CAT');
    g.startOver();
    const at = (k) => new Set(g.s.choices.map((c) => c[k])).size;
    assert.deepEqual([at('place'), at('adj')], [3, 3]);
    assert.ok(g.s.choices.every((c) => PLACES[c.place].tier === 1 && c.place !== 'playground'));
    assert.equal(g.goTo({ place: 'castle', adj: 'deep' }), false, 'not on offer');
    const { pages } = g.s;
    assert.ok(g.reroll());
    close(g.s.pages, pages - 10);
    assert.ok(g.openTier());
    assert.ok(g.s.choices.some((c) => PLACES[c.place].tier === 2));
    const pick = g.s.choices[1];
    assert.ok(g.goTo(pick));
    assert.deepEqual([g.s.place, g.s.adj, g.s.clues.length], [pick.place, pick.adj, 8]);
    g.s.ink = 1e6;
    g.spell(g.hint()?.w || 'CAT');
    assert.equal(g.goTo(pick), false, 'the board has begun');
  }
});
test('adjectives do what they say', () => {
  const cells = across('KING');
  const words = { KING: 1 };
  const base = game({ adj: 'tangled', rack: [...'WSXXXXXX'], words, cells });
  close(game({ adj: 'tiny' }).payout('TOP'), 2 * letterPower('TOP'));
  assert.equal(base.check('WING').spot.replaces[0], 'KING');
  // Frozen: iced squares are out of bounds until a word lands beside them.
  const cold = game({ adj: 'frozen', rack: [...'TOPXXXXX'], ice: { '0,1': 1, '3,3': 1 } });
  const warm = game({ rack: [...'TOPXXXXX'] });
  const across0 = cold.check('TOP').spots.findIndex((p) => !p.d);
  const r = cold.spell('TOP', [], across0);
  assert.ok(Math.abs(r.paid - warm.check('TOP').paid * 1.25) <= 1.2, 'paid in whole ink');
  assert.equal(r.paid % 1, 0);
  assert.deepEqual(cold.s.ice, { '3,3': 1 });
  // Giant and harder places: short words pay half, once.
  close(game({ adj: 'giant' }).payout('TABLES'), 2 * letterPower('TABLES'));
  close(game({ adj: 'giant', place: 'castle' }).payout('OAT'), 0.5 * letterPower('OAT'));
  // Haunted: words fade, and using them again brings them back.
  const h = game({ adj: 'haunted', words, cells, rack: [...'WSXXXXXX'] });
  const fresh = h.ev.rate;
  for (let i = 0; i < 400; i++) h.tick(1);
  assert.ok(Math.abs(h.ev.rate - 0.3 * fresh) < 0.05);
  // Cursed: the letter moves on.
  const c = game({ adj: 'cursed' });
  const l = cursedLetter(c.s);
  c.s.spelt = 4;
  assert.notEqual(cursedLetter(c.s), l);
  close(c.payout(cursedLetter(c.s) + 'ZZ'), letterPower(cursedLetter(c.s) + 'ZZ') / 4);
  assert.equal(game({ adj: 'windy' }).swapSeconds, 2);
});
test('saves from the three fixed worlds carry on', () => {
  const old = (extra) => {
    const st = { ...newState(), v: 3, world: 'playground', worlds: ['playground'], solvedNow: 0, ...extra };
    for (const k of ['place', 'adj', 'clues', 'here', 'cluePages', 'tier', 'book', 'stars', 'seen', 'choices', 'touched', 'clock', 'ice', 'spelt']) delete st[k];
    return new Game(JSON.parse(JSON.stringify(st))).s;
  };
  const a = old({ world: 'kitchen', worlds: ['playground', 'kitchen', 'seaside'], solved: ['OVEN', 'SWING'], solvedNow: 1, lead: 4.31, words: { OVEN: 2 }, ink: 50, made: 70, lexicon: { OVEN: 1, SWINGS: 1 }, mastered: ['playground'] });
  assert.deepEqual([a.place, a.adj, a.tier, a.pages, a.here, a.cluePages, a.ink, a.made, a.words.OVEN], ['kitchen', 'warm', 2, 87, ['OVEN'], 10, 500, 700, 2]);
  assert.deepEqual([a.mastered, a.solved, a.book.playground], [['echoing'], ['playground:SWING', 'kitchen:OVEN'], ['SWING']]);
  assert.equal(old({ worlds: ['playground', 'seaside'], lead: 1 }).pages, 80, 'one bought world is paid back');
  const between = old({ last: ['CAT'], words: {}, board: 2 });
  assert.equal(between.choices.length, 3);
  const oldest = { solved: ['SWING', 'TAG', 'SLIDE', 'LADDER'] };
  assert.equal(old({ ...oldest, worlds: undefined, world: 'kitchen' }).place, 'kitchen');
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

test('hints take longer to come back each time, until a new board', () => {
  const g = game({ rack: [...'TABLESAN'], ink: 1000 });
  const w = g.takeHint();
  assert.deepEqual([g.s.ink, g.s.hintWait, g.takeHint()], [1000, 60, w], 'free, and the same word stays');
  g.spell(w);
  assert.equal(g.takeHint(), null, 'still waiting');
  for (let i = 0; i < 60; i++) g.tick(1);
  g.s.swapWait = 0;
  g.swap();
  assert.ok(g.takeHint());
  close(g.s.hintWait, 78);
  g.spell('CAT');
  for (let i = 0; i < 3; i++) g.spell(g.hint()?.w || 'CAT');
  g.s.ink = 1000;
  assert.ok(g.buy('hint'));
  close(g.s.hintWait, 78 / 1.25);
  g.s.hints = 50;
  close(g.hintSeconds, 300 / 1.25);
  g.startOver();
  assert.deepEqual([g.s.hints, g.s.hintWait], [0, 0]);
});

test('new games start in different easy worlds, and restarts keep varying', () => {
  const starts = new Set();
  const offers = new Set();
  for (let seed = 1; seed <= 60; seed++) {
    const g = new Game(null, rng(seed * 7919));
    starts.add(g.s.place);
    assert.equal(g.s.adj, 'plain');
    assert.equal(PLACES[g.s.place].tier, 1);
    assert.ok(g.s.clues.every((c) => PLACES[g.s.place].clues.some(([w]) => w === c)));
    assert.ok(g.spellable().length && !g.s.swapWait);
    const before = g.s.place;
    g.startOver();
    assert.ok(g.s.choices.every((c) => c.place !== before && c.adj !== 'plain'));
    for (const c of g.s.choices) offers.add(`${c.adj} ${c.place}`);
  }
  assert.ok(starts.size > 15 && offers.size > 50, `${starts.size} starts, ${offers.size} offers`);
});

test('adjectives that ask for something pay when they get it', () => {
  const asked = (state, w) => game({ rack: [...'BALOONTREXSIGW'], ...state }).check(w).asked;
  for (const [adj, state, yes, no] of [
    ['growing', { prev: 'TREE' }, 'BALLOON', 'BOOT'],
    ['tidy', { prev: 'GOAT' }, 'TREE', 'BOAT'],
    ['doubled', {}, 'BALLOON', 'BOAT'],
    ['curious', { lexicon: { BOAT: 1 } }, 'GOAT', 'BOAT'],
    ['poetic', { prev: 'GOAT' }, 'BOAT', 'TREE'],
    ['fickle', { prev: 'TREE' }, 'LION', 'BOAT'],
    ['golden', { rack: [...'BOA'] }, 'BOAT', 'BOA'],
  ]) {
    assert.ok(asked({ adj, ...state }, yes) > 1, `${adj} ${yes}`);
    assert.equal(asked({ adj, ...state }, no), 1, `${adj} ${no}`);
  }
  assert.deepEqual([10, 60].map((clock) => asked({ adj: 'sleepy', prev: 'TREE', prevAt: 0, clock }, 'BOAT')), [1, 3]);
  assert.deepEqual([5, 60].map((clock) => asked({ adj: 'hasty', prev: 'TREE', prevAt: 0, clock }, 'BOAT')), [2, 1]);
});
test('warmth comes from spelling and goes when you stop', () => {
  const g = game({ adj: 'warm' });
  g.spell(g.hint().w);
  const warm = g.s.simmer;
  assert.ok(warm > 0);
  g.tick(30);
  assert.ok(g.s.simmer < warm);
});

test('the version has gone up with every change', () => {
  assert.ok(versionNow().fresh, 'run node tools/version.mjs');
});
test('shuffling keeps the same letters and says where each one went', () => {
  const g = game({ rack: [...'TAREXEOS'] });
  const before = [...g.s.rack];
  const to = g.shuffle();
  assert.notDeepEqual(g.s.rack, before);
  assert.deepEqual([...g.s.rack].sort(), [...before].sort());
  before.forEach((l, i) => assert.equal(g.s.rack[to[i]], l));
  assert.deepEqual(game({ rack: ['A'] }).shuffle(), [0]);
});

test('every theme word has a meaning, and forms point to the word they come from', async () => {
  for (const w of new Set(PLACE_IDS.flatMap((id) => [...PLACES[id].clues.map(([c]) => c), ...PLACES[id].fits]))) assert.ok((await define(w))?.meanings[0], w);
  assert.equal((await define('SWINGS')).root, 'SWING');
  assert.equal((await define('MICE')).root, 'MOUSE');
  assert.equal(await define('ZZZQX'), null);
});

test('ink is spent only when a word is set, at the price shown', () => {
  const g = game({ rack: [...'SINGXXXX'], ink: 5000 });
  const shown = g.check('SWING');
  assert.equal(g.s.ink, 5000);
  g.s.heat = 3; // prices move before the word is set
  g.spell('SWING', [], 0, shown);
  close(g.s.ink, 5000 - shown.cost + shown.paid);
});
test('what a word pays goes toward what its letters cost', () => {
  const short = (ink) => game({ rack: [...'XXXXXXXX'], ink });
  const { cost, paid } = short(0).check('CAT');
  assert.ok(cost > paid);
  assert.equal(short(cost - paid - 1).spell('CAT'), null);
  const g = short(cost - paid);
  assert.ok(g.spell('CAT'));
  close(g.s.ink, 0);
});

test('every word earns at least one ink a minute, and they add up to the total', () => {
  const words = Object.fromEntries(['KING', 'AA', 'QI', 'TREE', 'JACKET'].map((w) => [w, 1]));
  const g = game({ words, cells: across('KING') });
  const each = [...g.ev.info.values()].map((it) => it.rate * 60);
  for (const n of each) { assert.ok(n >= 1); close(n, Math.round(n)); }
  close(g.ev.rate * 60, each.reduce((a, b) => a + b));
});

test('the game can explain every word it accepts', async () => {
  for (const w of ['THE', 'WITH', 'BLOG', 'BAKERS', 'BACKSLASH']) assert.ok(isWord(w), w);
  for (const w of ['WISHA', 'PERJINK', 'ZZXQ']) assert.ok(!isWord(w), w);
  for (const w of dictionary.split(' ')) if (!(await define(w))?.meanings[0]) assert.fail(w);
});
test('a word the dictionary has dropped stays on a board in play', () => {
  const g = game({ words: { WISHA: 1 }, cells: across('WISHA'), rack: [...'TREEXXXX'] });
  assert.ok(g.ev.info.get('WISHA').onBoard);
  const p = g.spots('TREES').find((q) => q.crosses.includes('WISHA'));
  assert.ok(p, 'others can still cross it');
});

test('the expanded dictionary adds the rest, but no slurs', () => {
  setDictionary(`${dictionary} ${expanded}`);
  for (const w of ['THE', 'WISHA', 'PERJINK', 'SNARRED']) assert.ok(isWord(w), w);
  for (const w of ['ZZXQ', 'KAFFIR', 'YIDS', 'DAGOES', 'WOPS']) assert.ok(!isWord(w), w);
  setDictionary(dictionary);
  assert.ok(!isWord('WISHA'));
});

test('the first mission teaches every move in order', () => {
  const g = new Lesson(rng(1));
  const made = [];
  while (!g.over && made.length < 9) { made.push(g.target.w); assert.ok(g.pointer('') || g.step.puzzle); assert.ok(g.spell(g.target.w)); }
  assert.deepEqual(made, ['KING', 'TAG', 'WING', 'SWING', 'JUMP']);
  assert.deepEqual(Object.keys(g.done).sort(), ['clue', 'craft', 'reuse', 'spell', 'stack']);
  assert.ok(g.pointer('').turn);
});
test('the first mission never gets stuck on other words', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const r = rng(seed);
    const g = new Lesson(rng(seed));
    let turns = 0;
    while (!g.over) {
      assert.ok(turns++ < 60, `seed ${seed}: ${g.line}`);
      if (r() < 0.2) g.swap();
      const own = g.spellable().filter((f) => !(f.w in g.s.words));
      assert.ok(g.spell(r() < 0.7 && own.length ? own[Math.floor(r() * own.length)].w : g.target.w));
    }
  }
});
