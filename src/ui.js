// Everything the player sees and touches. Rules live in game.js.
import dictionary from './dictionary.js';
import { setDictionary, LETTER_POINTS, fitting } from './lexicon.js';
import { bonusFor } from './adjectives.js';
import { PLACES, ADJECTIVES, TIERS, STARS, worldName, worldPages, look } from './worlds.js';
import { ROOTS, TUNING, isOldFriend, warmth, hasRule, cursedLetter, tooShort } from './engine.js';
import { HEADING, TAB, INK, PAGE, PAGES, START_OVER, cap } from './labels.js';
import { Hints } from './hints.js';
import { Lesson } from './lesson.js';
import { define } from './definitions.js';
import { VERSION } from './version.js';
import { findUpdate, fetchUpdate } from './update.js';
import { Game, UPGRADES, LASTING, REROLL_COST, SAVE_VERSION } from './game.js';

const $ = (id) => document.getElementById(id);
const SAVE_KEY = 'lampblack-save'; // the game's first name; changing it would lose everyone's save

// ---- save ----
let storageWorks = true;
let resetting = false;
let oldSave = false;
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (s?.v >= 3 && s.v <= SAVE_VERSION) return s;
    oldSave = !!s;
  } catch { /* no storage, or an unreadable save: start fresh */ }
  return null;
}
function save() {
  if (resetting || asking || lesson) return;
  game.s.t = Date.now();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(game.s)); } catch { storageWorks = false; }
}
const saved = load();
let game = new Game(saved);
const s = () => game.s;
let hints = new Hints(game);
let asking = false; // a new player is choosing whether to learn first
let lesson = null; // the first mission, while it stands in for the game: { real, began, first }
hints.tick(0);

// ---- small helpers ----
const fmt = (n) => (n < 10000 ? Math.floor(n).toLocaleString('en') : n < 1e6 ? (n / 1000).toFixed(1) + 'k' : n < 1e9 ? (n / 1e6).toFixed(2) + 'M' : (n / 1e9).toFixed(2) + 'B');
/** By the minute, so that even a first word earns whole numbers. */
const perMinute = (n) => { const m = Math.round(n * 60); return `${m < 0 ? '−' : '+'}${fmt(Math.abs(m))}/min`; };
const pages = (n) => `${fmt(n)} ${n === 1 ? PAGE : PAGES}`;
const pct = (n) => `+${Math.round(n * 100)}%`;
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'style') for (const [p, val] of Object.entries(v)) e.style.setProperty(p, val);
    else e[k] = v;
  }
  e.append(...kids.filter((k) => k !== null && k !== undefined));
  return e;
};
const PLAIN = '#c3cfca';
const color = (isFit) => (isFit ? PLACES[s().place].color : PLAIN);
const setting = (k) => { try { return !!localStorage.getItem(`lampblack-${k}`); } catch { return false; } };
const setSetting = (k, on) => { try { localStorage.setItem(`lampblack-${k}`, on ? 1 : ''); } catch { /* not remembered */ } };
let muted = setting('muted');
setDictionary(dictionary);
let expanded = false;
/** The expanded list is large, so it is loaded the first time it is wanted. Words already made stay made. */
async function chooseDictionary(big) {
  try {
    setDictionary(big ? `${dictionary} ${(await import('./expanded.js')).default}` : dictionary);
    expanded = big;
    setSetting('expanded', big);
  } catch { toast('That needs a connection'); }
  result = typed.length ? game.check(word(), pins(), pick) : null;
  draw();
}
function dress() {
  for (const [k, v] of Object.entries(look(s().place))) document.documentElement.style.setProperty(`--${k}`, v);
  document.documentElement.style.setProperty('--world', PLACES[s().place].color);
}

// ---- what the player is doing ----
let tab = 'board';
let typed = []; // letters in spelling order: { ch }, plus rack: position, or x and y for a board letter
let pick = 0; // which spot
let result = null; // what game.check says about the word so far
let crafting = false; // the letter picker is open
let lookedUp = null; // the finished word being read about
let lastWord = null;
let lastCells = null; // for dropping in only the new letters
const word = () => typed.map((t) => t.ch).join('');
const pins = () => typed.flatMap((t, i) => (t.x === undefined ? [] : [{ i, x: t.x, y: t.y }]));
const desktop = matchMedia('(min-width: 900px)');

function respell(keep) {
  if (!keep) pick = 0;
  result = typed.length ? game.check(word(), pins(), pick) : null;
  drawMaker();
  if (tab === 'board') drawView();
}
/** Any letter can be typed. Ones you do not have come from the board, or get crafted. */
function typeLetter(ch) {
  const i = s().rack.findIndex((l, j) => l === ch && !typed.some((t) => t.rack === j));
  add(i >= 0 ? { ch, rack: i } : { ch });
}
function add(t) { hideToast(); typed.push(t); click(300 + typed.length * 40); respell(); }
function removeAt(i) { typed.splice(i, 1); respell(); }
function clearTyped() { typed = []; respell(); }

function spell() {
  if (!result?.w) return;
  if (!result.afford) return toast(`Needs ${fmt(result.cost - result.paid)} ${INK}`);
  lastCells = s().cells;
  const r = game.spell(result.w, pins(), pick, result);
  if (!r) return;
  typed = [];
 
  crafting = false;
  lastWord = r.w;
  rackSeen = Math.min(rackSeen, s().rack.length);
  chord(r.clues.length ? 'clue' : r.fits ? 'fit' : 'plain', r.w.length);
  payFloat(r.paid, r.fits);
  if (lesson) rackSeen = 0;
  hints.refresh();
  if (r.clues.length) {
    const lines = r.clues.flatMap((c) => [el('i', { textContent: PLACES[s().place].clues.find(([a]) => a === c)[1] }), el('div', {}, 'In other words, ', el('b', { textContent: c }))]);
    const all = r.cleared ? ', all solved' : '';
    const kept = r.mastered ? `. ${ADJECTIVES[r.mastered].name} now works everywhere` : '';
    toast(lesson ? lines : [...lines, el('small', { textContent: `+${pages(Math.round(r.pages))}${all}${kept}` })], r.cleared ? 6000 : 4000);
  }
  else if (r.star) toast(`★ ${PLACES[s().place].name}: all ${INK} +${TUNING.star * 100}%`);
  respell();
  draw();
  lastCells = null;
  save();
}

// ---- drawing ----
function drawTop() {
  $('total').textContent = fmt(s().ink);
  $('rate').textContent = game.wordCount ? perMinute(game.ev.rate) : '';
  const worth = game.pagesNow();
  const over = $('over-btn');
  over.style.visibility = (lesson ? game.over : game.unlocked('shop')) ? '' : 'hidden';
  const text = lesson ? START_OVER : `${START_OVER}: +${fmt(worth)}`;
  if (over.textContent !== text) over.textContent = text;
  over.classList.toggle('good', worth >= 60);
  // Arrives with the first star.
  $('stars-btn').hidden = !s().stars || !!lesson;
  $('menu-btn').textContent = lesson ? 'Skip' : 'Menu';
  if ($('stars-btn').textContent !== `★ ${s().stars}`) $('stars-btn').textContent = `★ ${s().stars}`;
  const name = lesson ? LEARN : worldName(s());
  const curse = cursedLetter(s());
  const goal = lesson ? `${game.at}/${game.count}` : `${s().here.length}/${s().clues.length} solved${curse ? ` · ${curse} words ×¼` : ''}`;
  if ($('goal').textContent !== `${name}  ${goal}`) $('goal').replaceChildren(el('b', { textContent: name }), `  ${goal}`);
}

function drawTabs() {
  // A wide screen always shows the clues at the side, so there the tab is only for finished words.
  const open = [['board', 'Board']];
  if (!lesson && (!desktop.matches || game.wordCount)) open.push(['clues', TAB]);
  if (game.unlocked('shop')) open.push(['shop', 'Workshop']);
  $('tabs').replaceChildren(...(lesson ? [] : open).map(([id, name]) => el('button', { textContent: name, className: (tab === id ? 'on' : ''), id: `tab-${id}`, onclick: () => { tab = id; lookedUp = null; draw(); $('view').scrollTop = 0; } })));
}
function drawView() {
  const v = $('view');
  v.className = tab;
  if (tab === 'shop') v.replaceChildren(...shop());
  else if (tab === 'clues') v.replaceChildren(...(desktop.matches ? [] : clueList()), ...wall());
  else v.replaceChildren(board());
  if (lesson) point();
}

/** What each adjective asks for right now, in as few words as will do. The full rule is shown where worlds are chosen. */
const NOW = {
  echoing: () => (s().prev ? `Start with ${s().prev.at(-1)} for ×${TUNING.chain}` : ''),
  warm: () => `Keep spelling for up to ×${1 + TUNING.simmer}, now ×${warmth(s()).toFixed(1)}`,
  deep: () => `${TUNING.deepLetters}+ letters for ×${TUNING.deep}`,
  frozen: () => (Object.keys(s().ice).length ? `Spell beside ice for extra ${INK}` : ''),
  giant: () => `${TUNING.giantLetters}+ letters for ×${TUNING.giant}`,
  windy: () => 'Fast redraws, dear crafting',
  haunted: () => 'Words fade until used again',
  tiny: () => `Under ${TUNING.tinyShort} letters for ×${TUNING.tiny}`,
  tangled: () => `Crossings ×${TUNING.tangle}, words without one ×½`,
  cursed: () => '', // the letter is by the world's name
  secret: () => `Solve for double ${PAGES}`,
};
/** What an adjective asks of the next word. It changes from word to word, or by the second. */
function askNow() {
  const { name, ask, times } = ADJECTIVES[s().adj];
  const asked = ask?.(s());
  return asked ? `${name}: ${asked} for ×${times}` : '';
}
function ruleNow() {
  const short = Math.max(TIERS[PLACES[s().place].tier].short, s().adj === 'giant' ? TUNING.giantShort : 0);
  return [askNow(), ...Object.keys(NOW).filter((id) => hasRule(s(), id)).map((id) => NOW[id]() && `${ADJECTIVES[id].name}: ${NOW[id]()}`), short ? `Under ${short} letters ×½` : ''].filter(Boolean).join('\n');
}
const tierRule = (place) => { const { short } = TIERS[PLACES[place].tier]; return short ? `Under ${short} letters ×½` : ''; };
/** Clue text, or nothing in a secret world. */
const clueText = (c) => (s().adj === 'secret' && !c.solved ? '' : c.text);
/** Letters given away: only the first, and only in a secret world. */
const known = () => (s().adj === 'secret' ? 1 : 0);
function clueRow(c) {
  const blanks = [...c.word].map((l, i) => el('span', { textContent: c.solved || i < known() ? l : '' }));
  const row = el('button', { className: 'clue' + (c.solved ? ' done' : '') + (game.aim?.word === c.word ? ' on' : ''), disabled: c.solved,
    ariaLabel: c.solved ? `${c.word}, solved` : `${clueText(c)}, ${c.word.length} letters`, onclick: () => aim(c.word) },
  el('span', { className: 'text', textContent: clueText(c) }), el('span', { className: 'blanks' }, ...blanks));
  return row;
}
function clueList() {
  const clues = game.clues();
  const kids = [el('h3', { textContent: HEADING })];
  kids.push(...clues.filter((c) => !c.solved).map(clueRow));
  kids.push(el('p', { className: 'rule', textContent: ruleNow() }));
  return kids;
}
/** Every word at work, on the board or not. */
function wall() {
  const list = [...game.ev.info.values()].sort((a, b) => b.onBoard - a.onBoard || b.rate - a.rate);
  if (!list.length) return [];
  return [el('h3', { textContent: `${list.length} word${list.length > 1 ? 's' : ''}` }), el('div', { className: 'wall' }, ...list.map((it) => {
    const c = el('button', { className: it.onBoard ? 'chip' : 'chip off', onclick: () => showWord(it.w) }, it.w, it.level > 1 ? el('small', { textContent: `×${it.level}` }) : null);
    c.style.setProperty('--c', color(it.fits));
    return c;
  }))];
}
/** Pick the clue to work on. New letters lean toward it. */
function aim(w) { game.aimAt(w); click(400); draw(); save(); }
function drawClueBar() {
  const c = game.aim;
  if (!c) return $('clue-bar').replaceChildren(el('span', { className: 'text soft', textContent: lesson ? '' : 'All solved' }));
  $('clue-bar').replaceChildren(
    el('span', { className: 'text', textContent: clueText(c) }),
    el('span', { className: 'blanks' }, ...[...c.word].map((l, i) => el('span', { textContent: i < known() ? l : '' }))));
}
/** Why a word fits: `Kitchen ×4`, `Frozen ×4`. */
const fitLabels = (w) => {
  const names = fitting(s(), w).map((id) => `${(PLACES[id] || ADJECTIVES[id]).name} ×${TUNING.fits}`);
  return names.length && s().adj === 'haunted' ? [...names, `haunted ×${TUNING.hauntFits}`] : names;
};
function describe(w) {
  const it = game.ev.info.get(w);
  const why = [];
  why.push(...fitLabels(w));
  if (it.level > 1) why.push(`spelled ${it.level} times`);
  if (isOldFriend(s(), w)) why.push('past board');
  if (it.crosses.length) why.push(`crosses ${it.crosses.join(', ')}`);
  if (it.stack) why.push(`stack ${it.stack}`);
  if (it.bonus) why.push(`board ${pct(it.bonus)}`);
  return [el('b', { textContent: w }), ` ${perMinute(it.rate)}`, el('div', { className: 'soft', textContent: why.join(' · ') })];
}
const meanings = new Map(); // looked up so far
/** What a word means, filled in once its file has loaded. */
function meaning(w) {
  const box = el('div', { className: 'meaning' });
  const fill = (d) => { if (d) box.replaceChildren(...d.meanings.map((m, i) => el('p', {}, d.root && !i ? el('b', { textContent: `${d.root}: ` }) : null, m))); };
  if (meanings.has(w)) fill(meanings.get(w));
  else define(w).then((d) => { if (d) meanings.set(w, d); fill(d); });
  return box;
}
function showWord(w) { lookedUp = w; if (typed.length) clearTyped(); else drawMaker(); }

function shop() {
  const kids = Object.keys(UPGRADES).filter((id) => game.upgradeOpen(id)).map((id) => {
    const u = UPGRADES[id];
    const max = game.upgradeMaxed(id);
    const b = el('button', { className: 'item', disabled: !game.canBuy(id), onclick: () => { if (game.buy(id)) { chord('fit', 3); draw(); save(); } } },
      el('b', { textContent: u.name }), s().up[id] ? el('small', { textContent: `Level ${s().up[id]}` }) : null,
      el('span', { className: 'price', textContent: max ? 'Done' : `${fmt(game.upgradeCost(id)).replace('.0', '')} ${INK}` }));
    b.dataset.up = id;
    return b;
  });
  if (s().board > 1) kids.push(el('button', { className: 'item', onclick: openPages }, el('b', { textContent: `Spend ${PAGES}` }), el('span', { className: 'price', textContent: pages(s().pages) })));
  return kids;
}

function board() {
  const r = game.radius;
  const size = r * 2 + 1;
  const { cells } = s();
  const { at } = game.ev.board;
  const spot = result?.w && !result.spot.loose ? result.spot : null;
  const ghost = {};
  if (spot) [...spot.w].forEach((ch, i) => { ghost[`${spot.x + (spot.d ? 0 : i)},${spot.y + (spot.d ? i : 0)}`] = { ch, kept: spot.kept.includes(i), i }; });
  const tint = color(result?.fits);
  const out = [];
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      const k = `${x},${y}`;
      const c = cells[k];
      const g = ghost[k];
      let e;
      if (c && (!g || g.kept)) {
        const runs = (at[k] || []).filter(Boolean);
        const colors = runs.map((q) => color(game.ev.info.get(q.w)?.fits));
        e = el('button', { textContent: c.c, tabIndex: -1, ariaLabel: `${c.c}, in ${runs.map((q) => q.w).join(' and ')}`, className: g || typed.some((t) => t.x === x && t.y === y) ? 'on' : '' });
        e.style.background = colors.length > 1 && colors[0] !== colors[1] ? `linear-gradient(135deg, ${colors[0]} 50%, ${colors[1]} 50%)` : colors[0] || PLAIN;
        if (s().adj === 'haunted') e.style.opacity = Math.max(...runs.map((q) => game.ev.info.get(q.w)?.fade || 0), 0.3);
        if (c.h > 1) e.append(el('small', { textContent: c.h }));
        if (lastCells && lastCells[k] !== c) { e.classList.add('drop'); e.style.animationDelay = `${(x + y + 2 * r) % 9 * 35}ms`; }
      } else if (g) {
        e = el('i', { textContent: g.ch, className: c ? 'ghost over' : 'ghost', style: { '--c': tint } });
        if (c) e.append(el('small', { textContent: c.h + 1 }));
      } else e = el('i', { className: s().ice[k] ? 'ice' : '' });
      e.dataset.x = x;
      e.dataset.y = y;
      out.push(e);
    }
  }
  const b = el('div', { id: 'board', role: 'group', ariaLabel: 'Letter board', onclick: tapBoard }, ...out);
  b.style.gridTemplate = `repeat(${size}, 1fr) / repeat(${size}, 1fr)`;
  b.style.setProperty('--fs', `min(${(56 / size).toFixed(1)}cqw, ${(56 / size).toFixed(1)}cqh)`);
  return b;
}
function tapBoard(e) {
  const t = e.target.closest('[data-x]');
  if (!t) return;
  const x = Number(t.dataset.x);
  const y = Number(t.dataset.y);
  const spots = result?.w ? result.spots.filter((p) => !p.loose) : [];
  const covers = (p) => (p.d ? x === p.x && y >= p.y && y < p.y + p.w.length : y === p.y && x >= p.x && x < p.x + p.w.length);
  const wanted = lesson && game.pointer(word());
  if (wanted?.x === x && wanted.y === y) return add({ ch: s().cells[`${x},${y}`].c, x, y });
  // A finished word: tap where you want it. Tapping the same place again tries the next way it fits there.
  if (spots.length > 1 && spots.some(covers)) {
    for (let n = 1; n <= result.spots.length; n++) {
      const i = (pick + n) % result.spots.length;
      if (!result.spots[i].loose && covers(result.spots[i])) { pick = i; s().did.move = 1; click(450); return respell(true); }
    }
  }
  const c = s().cells[`${x},${y}`];
  if (!c) return;
  const at = typed.findIndex((l) => l.x === x && l.y === y);
  if (at >= 0) removeAt(at); else add({ ch: c.c, x, y });
}

/** Where each letter of the word comes from: 'board', 'rack' (with its position) or 'craft'. */
function sources() {
  if (!result?.w) return typed.map((t) => (t.x !== undefined ? { from: 'board' } : t.rack !== undefined ? { from: 'rack', i: t.rack } : { from: 'craft' }));
  const missing = [...result.spot.missing];
  const used = new Set();
  const out = typed.map((t, i) => {
    if (result.spot.kept.includes(i)) return { from: 'board' };
    const own = t.rack !== undefined && !used.has(t.rack) ? t.rack : s().rack.findIndex((l, j) => l === t.ch && !used.has(j) && !typed.some((o) => o.rack === j && o !== t));
    const any = own >= 0 ? own : s().rack.findIndex((l, j) => l === t.ch && !used.has(j));
    if (any >= 0) { used.add(any); return { from: 'rack', i: any }; }
    missing.splice(missing.indexOf(t.ch), 1);
    return { from: 'craft' };
  });
  return out;
}

let rackSeen = 0;
/** What a word earns counts toward what its letters cost, so only the difference matters. */
function setLabel(r) {
  if (!r?.cost) return 'Set';
  const net = r.paid - r.cost;
  const size = `${fmt(Math.abs(net)).replace('.0', '')} ${INK}`;
  return r.afford ? `Set: ${net < 0 ? '−' : '+'}${size}` : `Needs ${size}`;
}
/** The price of a letter now, which goes up with each one already being crafted for this word. */
const craftLabel = (l) => fmt(game.letterPrice(l, sources().filter((f) => f.from === 'craft').length)).replace('.0', '');
function drawMaker() {
  const from = sources();
  const r = result;
  const many = r?.w && r.spots.length > 1;
  const step = (n) => () => { s().did.move = 1; pick = (pick + n + r.spots.length) % r.spots.length; tab = 'board'; drawTabs(); respell(true); };
  $('strip').replaceChildren(...(typed.length ? [
    many ? el('button', { className: 'nav', textContent: '‹', ariaLabel: 'Previous spot', onclick: step(-1) }) : null,
    ...typed.map((t, i) => el('button', { className: `t ${from[i].from}`, textContent: t.ch, ariaLabel: `Remove ${t.ch}, ${{ board: 'from the board', rack: 'from your rack', craft: 'to craft' }[from[i].from]}`, onclick: () => removeAt(i) })),
    many ? el('button', { className: 'nav', textContent: '›', ariaLabel: 'Next spot', onclick: step(1) }) : null].filter(Boolean)
    : []));

  const box = $('info');
  if (typed.length) lookedUp = null;
  box.classList.toggle('reading', !!lookedUp && game.ev.info.has(lookedUp));
  if (r?.w) box.replaceChildren(...explain(r));
  else if (typed.length === 1 && typed[0].x !== undefined) {
    const runs = (game.ev.board.at[`${typed[0].x},${typed[0].y}`] || []).filter(Boolean);
    box.replaceChildren(...runs.map((q) => el('div', {}, el('button', { textContent: 'Take off', ariaLabel: `Take ${q.w} off the board`, onclick: () => { if (game.takeOff(q.w)) { clearTyped(); draw(); save(); } else toast('Other words need it'); } }), ...describe(q.w))));
  } else if (r?.error) box.replaceChildren(el('span', { className: 'soft', textContent: r.error }));
  else if (lookedUp && game.ev.info.has(lookedUp)) {
    box.replaceChildren(...describe(lookedUp), meaning(lookedUp));
  } else box.replaceChildren(el('span', { id: 'tip', className: 'soft', textContent: hints.line }),
    // A phone has the rule on another tab, too far away for one that keeps changing.
    ...(desktop.matches ? [] : [el('span', { id: 'ask', textContent: askNow() })]));

  const used = new Set(from.filter((f) => f.from === 'rack').map((f) => f.i));
  const { rack } = s();
  const rackBox = $('rack');
  rackBox.className = crafting ? 'crafting' : '';
  if (crafting) {
    rackBox.replaceChildren(...[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => el('button', { ariaLabel: `Craft ${l}`, onclick: () => add({ ch: l }) }, l, el('small', { textContent: craftLabel(l) }))));
  } else {
    const tiles = rack.map((l, i) => el('button', { className: (used.has(i) ? 'used' : '') + (i >= rackSeen ? ' fresh' : ''), ariaLabel: `Letter ${l}`,
      onclick: () => { const at = typed.findIndex((t) => t.rack === i); if (at >= 0) removeAt(at); else add({ ch: l, rack: i }); } }, l, el('small', { textContent: LETTER_POINTS[l] })));
    for (let i = rack.length; i < game.rackSize; i++) tiles.push(el('div', { className: 'slot' }));
    rackBox.replaceChildren(...tiles);
  }
  rackSeen = rack.length;
  $('actions').replaceChildren(
    typed.length ? el('button', { id: 'clear', textContent: 'Clear', onclick: clearTyped }) : el('button', { id: 'hint', onclick: askHint }, 'Hint', el('small')),
    shuffleButton(),
    el('button', { id: 'swap', textContent: 'Redraw', disabled: s().swapWait > 0, onclick: () => { if (desktop.matches) s().swapClicks++; swap(); } }),
    el('button', { id: 'craft', textContent: crafting ? 'Rack' : 'Craft', onclick: () => { crafting = !crafting; drawMaker(); } }),
    el('button', { id: 'place', className: 'main', textContent: setLabel(r), disabled: !r?.w || !r.afford, onclick: spell }));
  if (lesson) point();
}
/** What will happen, in up to three short lines. */
function explain(r) {
  const gain = r.after.rate - game.ev.rate;
  const { spot } = r;
  const why = [];
  if (r.clues.length) why.push('solved ×3');
  why.push(...fitLabels(r.w));
  if (r.chain) why.push('chain ×2');
  if (r.asked > 1) why.push(`${ADJECTIVES[s().adj].name.toLowerCase()} ×${+r.asked.toFixed(1)}`);
  if (r.w.length >= TUNING.deepLetters && hasRule(s(), 'deep')) why.push(`long word ×${TUNING.deep}`);
  if (s().adj === 'tiny' && r.w.length < TUNING.tinyShort) why.push(`tiny ×${TUNING.tiny}`);
  if (s().adj === 'giant' && r.w.length >= TUNING.giantLetters) why.push(`giant ×${TUNING.giant}`);
  if (tooShort(s(), r.w)) why.push('short ×½');
  if (r.w.includes(cursedLetter(s()))) why.push('cursed ×¼');
  if (spot.thaws?.length) why.push(`thaw ${pct(spot.thaws.length * TUNING.thaw)}`);
  const { bonus } = r.after.info.get(r.w);
  if (bonus) why.push(`board ${pct(bonus)}`);
  if (r.level > 1) why.push('repeat ×½');
  else if (isOldFriend(s(), r.w)) why.push('past board');
  for (const id of s().roots) if (ROOTS[id].test(r.w)) why.push(ROOTS[id].label);
  const changes = [...spot.replaces.map((w) => `${w} → ${r.w}`), ...spot.made.map((m) => (m.from ? `${m.from} → ${m.to}` : `+ ${m.to}`))];
  if (spot.missing.length) changes.push(`craft ${spot.missing.join(', ')}`);
  if (spot.loose && !game.onBoard(r.w)) changes.push(`no room: ×${TUNING.offBoard}`);
  // With letters to craft, the button shows the ink instead: the pay less the price.
  return [el('div', {}, r.cost ? null : el('span', { className: 'big up', textContent: `+${fmt(r.paid)} ${INK}` }), ` ${perMinute(gain)}`),
    changes.length ? el('div', { textContent: changes.join(', ') }) : null,
    el('div', { className: r.fits ? 'fit' : 'soft', textContent: why.join(' · ') })].filter(Boolean);
}
function draw() {
  if (desktop.matches && tab === 'clues' && !game.wordCount) tab = 'board';
  drawTop();
  drawTabs(); drawView(); drawClueBar(); drawMaker();
  $('side').replaceChildren(...(desktop.matches && (!lesson || game.aim) ? clueList() : []));
  tickButtons();
}
function tickButtons() {
  let ready = false;
  for (const id of Object.keys(UPGRADES)) {
    const can = game.canBuy(id);
    ready ||= can;
    const b = document.querySelector(`[data-up=${id}]`);
    if (b) b.disabled = !can;
  }
  $('tab-shop')?.classList.toggle('ready', ready && tab !== 'shop');
  const sw = $('swap');
  if (sw) { sw.disabled = s().swapWait > 0; sw.style.setProperty('--p', `${100 - (s().swapWait / game.swapSeconds) * 100}%`); }
  const hint = $('hint');
  if (hint) {
    const wait = game.hintHolds() ? 0 : Math.ceil(s().hintWait);
    hint.disabled = wait > 0;
    hint.lastChild.textContent = wait ? `${Math.floor(wait / 60)}:${String(wait % 60).padStart(2, '0')}` : '';
    hint.style.setProperty('--p', `${100 - (wait / game.hintSeconds) * 100}%`);
  }
  const go = $('place');
  if (go && result?.w) { const now = s().ink + result.paid >= result.cost; if (now !== result.afford) { result.afford = now; drawMaker(); } }
  $('rack').querySelector('.slot')?.style.setProperty('--p', `${Math.min(100, (s().letterTimer / game.letterSeconds) * 100)}%`);
}

// ---- actions ----
function swap() { if (game.swap()) { s().did.swap = 1; typed = []; crafting = false; rackSeen = 0; click(220); respell(); save(); } }
/** The same letters in another order. Whatever is half spelled stays as it is. */
function shuffle() {
  const to = game.shuffle();
  for (const t of typed) if (t.rack !== undefined) t.rack = to[t.rack];
  click(260);
  drawMaker();
}
function shuffleButton() {
  const b = el('button', { id: 'shuffle', ariaLabel: 'Shuffle', title: 'Shuffle', onclick: shuffle });
  b.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M3 7h3.5c5 0 6 10 11 10H21M3 17h3.5c2 0 3.3-1.6 4.4-3.5M13.2 10.4C14.3 8.5 15.5 7 17.5 7H21M18 4l3 3-3 3M18 14l3 3-3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  return b;
}
/** Lay out a word, ready to set. */
function askHint() {
  const w = game.takeHint();
  if (!w) return toast(s().rack.length < game.rackSize ? 'Wait for a letter' : 'Nothing here. Redraw.');
  hideToast();
  typed = [];
  for (const ch of w) { const i = s().rack.findIndex((l, j) => l === ch && !typed.some((t) => t.rack === j)); typed.push(i >= 0 ? { ch, rack: i } : { ch }); }
  respell();
  save();
}

function dialog(...kids) { $('dialog').replaceChildren(...kids.filter(Boolean)); if (!$('dialog').open) $('dialog').showModal(); $('dialog').scrollTop = 0; }
const closeBtn = (text = 'Close') => el('button', { textContent: text, onclick: () => $('dialog').close() });
$('dialog').addEventListener('close', () => { if (asking) { asking = false; save(); } draw(); });
$('dialog').addEventListener('click', (e) => { if (e.target === $('dialog') && !asking) $('dialog').close(); });

function openStartOver() {
  const keep = game.keepsakes();
  dialog(el('h2', { textContent: `${START_OVER}?` }),
    el('p', {}, el('b', { textContent: `+${pages(game.pagesNow())}` }), ' to spend on new worlds and lasting upgrades.'),
    el('p', { className: 'soft', textContent: `You lose this board, its ${INK} and its workshop.${keep.length ? ` You keep ${keep.join(', ')}.` : ''}` }),
    el('div', { className: 'row' }, closeBtn('Cancel'), el('button', { className: 'main', id: 'melt', textContent: START_OVER, onclick: () => {
      game.startOver();
      typed = []; result = null; crafting = false; tab = 'board'; rackSeen = 0;
      dress();
      chord('clue', 8);
      save();
      openPages();
    } })));
}
/** The most pages a tier of worlds can multiply by. */
const topPages = (tier) => Math.max(...Object.values(ADJECTIVES).filter((a) => a.tier <= tier).map((a) => a.pages)) * Math.max(...Object.values(PLACES).filter((p) => p.tier <= tier).map((p) => TIERS[p.tier].pages));
/** Words to tap for their meaning. */
function foundWords(found) {
  const box = el('div', { className: 'found' });
  box.append(...[...found].sort().map((w) => el('button', { textContent: w, onclick: (e) => {
    const again = e.target.classList.contains('on');
    box.querySelector('.on')?.classList.remove('on');
    box.querySelector('.meaning')?.remove();
    if (again) return;
    e.target.classList.add('on');
    e.target.after(meaning(w));
  } })));
  return box;
}
/** Every theme word found so far, by place, and the stars they have earned. */
function openStars() {
  const percent = (n) => `+${Math.round(n * TUNING.star * 100)}% ${INK}`;
  dialog(el('h2', { textContent: 'Words you’ve found' }), el('p', { textContent: `★ ${s().stars}, ${percent(s().stars)}` }),
    ...Object.entries(s().book).sort((a, b) => b[1].length - a[1].length).map(([id, found]) => {
      const n = game.starsFor(id);
      const page = el('details', { className: 'item', open: id === s().place },
        el('summary', {}, el('b', { textContent: PLACES[id].name }), el('span', { className: 'price', textContent: '★'.repeat(n) + '☆'.repeat(STARS.length - n) }),
          el('small', { textContent: `${found.length}${n < STARS.length ? `/${STARS[n]}` : ''} words${n ? `, ${percent(n)}` : ''}` })),
        foundWords(found));
      page.style.setProperty('--world', PLACES[id].color);
      return page;
    }), el('div', { className: 'row sticky' }, closeBtn()));
}
function openPages() {
  const row = (id, name, level, max) => el('button', { className: 'item', disabled: game.lastingMaxed(id) || s().pages < game.lastingCost(id), onclick: () => { const y = $('dialog').scrollTop; if (game.buyLasting(id)) { chord('fit', 4); save(); openPages(); $('dialog').scrollTop = y; } } },
    el('b', { textContent: name }), level && !max ? el('small', { textContent: `Level ${level}` }) : null, el('span', { className: 'price', textContent: max ? 'Done' : pages(game.lastingCost(id)) }));
  const picking = !!s().last; // between boards: the next world can still be chosen
  const reopen = () => { const y = $('dialog').scrollTop; rackSeen = 0; dress(); save(); openPages(); $('dialog').scrollTop = y; };
  const worlds = !picking ? [] : s().choices.map((c) => {
    const on = c.place === s().place && c.adj === s().adj;
    const b = el('button', { className: 'item world' + (on ? ' on' : ''), ariaPressed: on, onclick: () => { game.goTo(c); reopen(); } },
      el('b', { textContent: worldName(c) }), el('small', { textContent: [ADJECTIVES[c.adj].rule, tierRule(c.place)].filter(Boolean).join('. ') }),
      el('span', { className: 'price', textContent: `${PAGES} ×${+worldPages(c).toFixed(1)}` }));
    b.style.setProperty('--world', PLACES[c.place].color);
    return b;
  });
  if (picking) worlds.push(el('button', { className: 'item', id: 'reroll', disabled: s().pages < REROLL_COST, onclick: () => { if (game.reroll()) { chord('plain', 3); reopen(); } } }, el('b', { textContent: 'Other worlds' }), el('span', { className: 'price', textContent: pages(REROLL_COST) })));
  if (game.tierPrice() < Infinity) worlds.push(el('button', { className: 'item', id: 'tier', disabled: s().pages < game.tierPrice(), onclick: () => { if (game.openTier()) { chord('clue', 7); reopen(); } } }, el('b', { textContent: 'Open harder worlds' }), el('small', { textContent: `Up to ${PAGES} ×${+topPages(s().tier + 1).toFixed(1)}` }), el('span', { className: 'price', textContent: pages(game.tierPrice()) })));
  dialog(el('h2', { textContent: pages(s().pages) }),
    el('h3', { textContent: picking ? 'Next world' : 'Worlds' }), ...worlds,
    el('h3', { textContent: 'Upgrades' }),
    ...Object.entries(LASTING).map(([id, f]) => row(id, f.name, s().perm[id], game.lastingMaxed(id))),
    ...Object.entries(ROOTS).map(([id, r]) => row(id, `${r.label} ${r.text}`, 0, game.lastingMaxed(id))),
    el('div', { className: 'row sticky' }, el('button', { className: 'main', id: 'begin', textContent: 'Play', onclick: () => $('dialog').close() })));
}
function openMenu() {
  const reset = el('button', { textContent: 'Erase', onclick: () => {
    if (reset.dataset.sure) { resetting = true; try { localStorage.removeItem(SAVE_KEY); } catch { /* nothing saved */ } location.reload(); }
    reset.dataset.sure = 1;
    reset.textContent = 'Tap again to erase';
  } });
  const name = () => `Dictionary: ${expanded ? 'Expanded' : 'Everyday'}`;
  const words = el('button', { textContent: name(), onclick: async () => { words.disabled = true; await chooseDictionary(!expanded); words.disabled = false; words.textContent = name(); } });
  dialog(desktop.matches ? null : el('h2', { textContent: 'In Other Words' }), // a wide screen has it in the header
    storageWorks ? null : el('p', { textContent: 'This browser is not letting the game save.' }),
    el('div', { className: 'row' }, words, el('button', { textContent: LEARN, onclick: () => { startLesson(false); $('dialog').close(); } })),
    el('div', { className: 'row' }, el('button', { textContent: muted ? 'Sound on' : 'Sound off', onclick: (e) => { muted = !muted; setSetting('muted', muted); e.target.textContent = muted ? 'Sound on' : 'Sound off'; } }),
      reset, closeBtn()),
    el('small', { className: 'soft', textContent: `Version ${VERSION}` }));
}

// ---- the first mission ----
const LEARN = 'Learn to play';
/** The real game waits, as saved, until the mission is over. */
function startLesson(first) {
  if (!first) save();
  lesson = { real: game, began: Date.now(), first };
  game = new Lesson();
  game.keys = matchMedia('(hover: hover)').matches;
  hints = game.hints;
  enter();
}
/** Finished or skipped: back to the real game, which has kept earning. */
function endLesson() {
  const { real, began, first } = lesson;
  const { done, over } = game;
  lesson = null;
  game = real;
  Object.assign(s().did, done);
  // The mission was at the playground, so begin somewhere new.
  while (first && s().place === 'playground') game.firstWorld();
  if (game.wordCount) game.away((Date.now() - began) / 1000);
  hints = new Hints(game);
  hints.tick(0);
  hideToast();
  if (over) chord('clue', 8);
  enter();
  save();
}
/** A game has taken the screen: start clean. */
function enter() {
  typed = []; result = null; pick = 0; crafting = false; lookedUp = null; tab = 'board'; rackSeen = 0;
  document.body.classList.toggle('lesson', !!lesson);
  dress();
  draw();
}
/** Lights up what to touch next. */
function point() {
  for (const e of document.querySelectorAll('.next')) e.classList.remove('next');
  const to = game.pointer(word());
  if (!to) return;
  const tile = (l) => [...$('rack').children].find((b) => b.firstChild?.data === l && !b.classList.contains('used'));
  const e = to.turn ? $('over-btn') : to.set ? $('place')
    : to.x !== undefined ? document.querySelector(`#board [data-x="${to.x}"][data-y="${to.y}"]`)
      : to.rack || crafting ? tile(to.rack || to.craft) : $('craft');
  e?.classList.add('next');
}
function askToLearn() {
  asking = true;
  dialog(el('h2', { textContent: 'In Other Words' }), el('div', { className: 'row' },
    el('button', { className: 'main', textContent: LEARN, onclick: () => { asking = false; startLesson(true); $('dialog').close(); } }), closeBtn('Skip')));
}

let toastTimer;
function toast(text, ms = 2600) {
  $('toast').replaceChildren(...[text].flat());
  $('toast').classList.toggle('moment', typeof text !== 'string');
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, ms);
}
function hideToast() { $('toast').classList.remove('show'); }
function payFloat(n, isFit) {
  const f = el('span', { className: 'pay', textContent: `+${fmt(n)}`, style: { '--c': color(isFit) }, onanimationend: () => f.remove() });
  $('ink').append(f);
}

// ---- sound ----
let audio;
function note(freq, at = 0, len = 0.12, type = 'triangle', vol = 0.08) {
  if (muted) return;
  try {
    audio ||= new AudioContext();
    if (audio.state === 'suspended') audio.resume();
    const o = audio.createOscillator();
    const g = audio.createGain();
    const t = audio.currentTime + at;
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + len);
  } catch { /* no audio here */ }
}
const click = (f) => note(f, 0, 0.05, 'square', 0.02);
function chord(kind, n) {
  const root = { plain: 196, fit: 262, clue: 330 }[kind];
  for (let i = 0; i < Math.min(n, 9); i++) note(root * [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6][i], i * 0.045, 0.22);
}

// ---- input ----
$('over-btn').onclick = () => (lesson ? endLesson() : openStartOver());
$('menu-btn').onclick = () => (lesson ? endLesson() : openMenu());
$('stars-btn').onclick = openStars;
// Shift redraws when tapped by itself, not when held for a capital, a shortcut or a click.
let shiftAlone = false;
addEventListener('keydown', (e) => {
  shiftAlone = e.key === 'Shift' && !e.ctrlKey && !e.metaKey && !e.altKey && (shiftAlone || !e.repeat);
  if (e.ctrlKey || e.metaKey || e.altKey || $('dialog').open) return;
  if (/^[a-z]$/i.test(e.key)) typeLetter(e.key.toUpperCase());
  else if (e.key === 'Backspace') { if (typed.length) removeAt(typed.length - 1); } else if (e.key === 'Escape') clearTyped();
  else if (e.key === 'Enter' && typed.length) spell();
  else if (/^Arrow/.test(e.key) && result?.w) { pick = (pick + (/Right|Down/.test(e.key) ? 1 : -1) + result.spots.length) % result.spots.length; s().did.move = 1; respell(true); }
  else if (e.key === ' ') shuffle(); // easy to hit while typing, so it must do no harm, even with a button in focus
  else return;
  e.preventDefault();
});
addEventListener('keyup', (e) => {
  if ($('dialog').open) return;
  if (e.key === ' ') e.preventDefault();
  if (e.key === 'Shift' && shiftAlone) { shiftAlone = false; s().did.shift = 1; swap(); }
});
for (const type of ['pointerdown', 'blur']) addEventListener(type, () => { shiftAlone = false; });

// ---- loop ----
let last = Date.now();
let saveIn = 5;
let pulseIn = 1;
let coolIn = 1;
let fadeIn = 4;
function frame() {
  const now = Date.now();
  const dt = Math.max(0, (now - last) / 1000);
  last = now;
  if (dt > 30) return welcomeBack(dt);
  const did = game.tick(dt);
  // New letters only ever join the end of the rack, so what is being spelled stays valid.
  // Its best spot can change, though, so stay where the player was looking.
  if (did.dealt) {
    const was = result?.w ? result.spot : null;
    if (was) {
      const i = game.spots(result.w, pins()).findIndex((p) => p.x === was.x && p.y === was.y && p.d === was.d);
      pick = Math.max(0, i);
      respell(true);
    } else drawMaker();
  }
  if (did.helped) { payFloat(did.helped.paid, game.ev.info.get(did.helped.w).fits); if (tab === 'clues') drawView(); }
  if (!typed.length) { const line = hints.tick(dt); if ($('tip') && $('tip').textContent !== line) $('tip').textContent = line; }
  drawTop();
  if (lesson) point();
  if ($('ask') && $('ask').textContent !== askNow()) $('ask').textContent = askNow();
  const rule = document.querySelector('.rule');
  if (rule && rule.textContent !== ruleNow()) rule.textContent = ruleNow();
  tickButtons();
  // Some adjectives go by the clock, so what a word would pay can change while it waits.
  if (result?.w && bonusFor(s(), result.w, result.spot.missing.length) !== result.asked) respell(true);
  if (s().adj === 'haunted' && tab === 'board' && !typed.length && (fadeIn -= dt) < 0) { fadeIn = 4; drawView(); }
  // Prices cool while you look at them, so show it as it happens.
  if (s().heat > 0 && (coolIn -= dt) < 0) {
    coolIn = 1;
    if (result?.cost) respell(true);
    else if (crafting) for (const b of $('rack').children) b.lastChild.textContent = craftLabel(b.firstChild.data);
  }
  if ((pulseIn -= dt) < 0) {
    pulseIn = 0.6;
    const tiles = document.querySelectorAll('.chip, #board button');
    const c = tiles[Math.floor(Math.random() * tiles.length)];
    if (c) { c.classList.remove('drop'); c.classList.add('pulse'); setTimeout(() => c.classList.remove('pulse'), 500); }
  }
  if ((saveIn -= dt) < 0) { saveIn = 5; save(); }
}
/** Offers a newer version, but never loads it unasked. */
async function checkForUpdate() {
  const found = await findUpdate();
  const button = $('update-btn');
  if (!found || !button.hidden) return;
  button.hidden = false;
  button.onclick = async () => {
    button.disabled = true;
    try {
      await fetchUpdate(found);
      save();
      location.reload();
    } catch { button.disabled = false; toast('That needs a connection'); }
  };
}
function welcomeBack(seconds) {
  const got = game.away(seconds);
  typed = [];
  result = null;
  draw();
  if (!lesson && seconds > 120 && got > 1) dialog(el('h2', { textContent: `+${fmt(got)} ${INK} while away` }), el('div', { className: 'row' }, closeBtn('OK')));
  save();
}
addEventListener('visibilitychange', () => { if (document.hidden) save(); else checkForUpdate(); });
addEventListener('pagehide', save);

dress();
desktop.addEventListener('change', draw);
draw();
if (setting('expanded')) chooseDictionary(true);
if (oldSave) toast('New rules, fresh start');
if (saved?.t) { const gone = (Date.now() - saved.t) / 1000; if (gone > 5) welcomeBack(gone); }
last = Date.now();
setInterval(frame, 100);
if (!saved && !oldSave) askToLearn();
checkForUpdate();
setInterval(checkForUpdate, 30 * 60 * 1000);
