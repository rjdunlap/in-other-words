// Everything the player sees and touches. Rules live in game.js.
import dictionary from './dictionary.js';
import { setDictionary, LETTER_POINTS } from './lexicon.js';
import { WORLDS, WORLD_IDS, TO_OPEN_NEXT } from './worlds.js';
import { ROOTS, TUNING, isOldFriend, warmth, hasRule } from './engine.js';
import { Game, UPGRADES, FOUNDRY, SAVE_VERSION } from './game.js';

setDictionary(dictionary);
const $ = (id) => document.getElementById(id);
const SAVE_KEY = 'lampblack-save';

// ---- save ----
let storageWorks = true;
let resetting = false;
let oldSave = false;
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (s?.v === SAVE_VERSION) return s;
    oldSave = !!s;
  } catch { /* no storage, or an unreadable save: start fresh */ }
  return null;
}
function save() {
  if (resetting) return;
  game.s.t = Date.now();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(game.s)); } catch { storageWorks = false; }
}
const saved = load();
const game = new Game(saved);
const s = () => game.s;

// ---- small helpers ----
const fmt = (n) => (n < 10 ? n.toFixed(1) : n < 10000 ? Math.floor(n).toLocaleString('en') : n < 1e6 ? (n / 1000).toFixed(1) + 'k' : n < 1e9 ? (n / 1e6).toFixed(2) + 'M' : (n / 1e9).toFixed(2) + 'B');
const small = (n) => (n < 1 ? n.toFixed(2) : fmt(n));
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
const color = (isFit) => (isFit ? WORLDS[s().world].color : PLAIN);
const setting = (k) => { try { return !!localStorage.getItem(`lampblack-${k}`); } catch { return false; } };
const setSetting = (k, on) => { try { localStorage.setItem(`lampblack-${k}`, on ? 1 : ''); } catch { /* not remembered */ } };
let muted = setting('muted');
let blanksOnly = setting('blanks'); // clues show only their blanks, for comparing the two styles
function dress() {
  const { look, color: c } = WORLDS[s().world];
  for (const [k, v] of Object.entries(look)) document.documentElement.style.setProperty(`--${k}`, v);
  document.documentElement.style.setProperty('--world', c);
}

// ---- what the player is doing ----
let tab = 'board';
let typed = []; // letters in spelling order: { ch }, plus rack: position, or x and y for a board letter
let pick = 0; // which spot
let result = null; // what game.check says about the word so far
let hinted = null;
let crafting = false; // the letter picker is open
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
function add(t) { hinted = null; typed.push(t); click(300 + typed.length * 40); respell(); }
function removeAt(i) { typed.splice(i, 1); hinted = null; respell(); }
function clearTyped() { typed = []; hinted = null; respell(); }

function spell() {
  if (!result?.w) return;
  if (!result.afford) return toast(`You need ${fmt(result.cost)} ink to craft the missing letters`);
  const before = game.nextUnlock();
  lastCells = s().cells;
  const r = game.spell(result.w, pins(), pick);
  if (!r) return;
  typed = [];
  hinted = null;
  crafting = false;
  lastWord = r.w;
  rackSeen = Math.min(rackSeen, s().rack.length);
  chord(r.clues.length ? 'clue' : r.fits ? 'fit' : 'plain', r.w.length);
  payFloat(r.paid, r.fits);
  if (r.mastered) toast(`${WORLDS[r.mastered].name} complete. Its rule now works in every world.`, 4500);
  else if (r.opened) toast(`${WORLDS[r.opened].name} is open. Start over when you want to go there.`, 4500);
  else if (r.clues.length) toast(`${r.clues.join(', ')}! Clue solved: +0.5 lead when you start over`);
  else if (before && before !== game.nextUnlock()) toast('The workshop is open');
  respell();
  draw();
  lastCells = null;
  save();
}

// ---- drawing ----
function drawTop() {
  $('total').textContent = fmt(s().ink);
  $('rate').textContent = game.wordCount ? `+${small(game.ev.rate)}/s` : '';
  const next = game.nextUnlock();
  const lead = game.leadNow();
  const over = $('over-btn');
  over.style.visibility = game.unlocked('shop') ? '' : 'hidden';
  const text = `Start over: +${lead.toFixed(1)} lead`;
  if (over.textContent !== text) over.textContent = text;
  over.classList.toggle('good', lead >= 3);
  let goal = '';
  if (!game.wordCount) goal = 'Spell any word. Longer is better.';
  else if (next) { const n = next.at - game.wordCount; goal = `${n} more word${n > 1 ? 's' : ''} to ${next.text}`; }
  else {
    const here = game.solvedIn(s().world);
    const to = WORLD_IDS[WORLD_IDS.indexOf(s().world) + 1];
    const total = WORLDS[s().world].clues.length;
    goal = to && here < TO_OPEN_NEXT ? `${TO_OPEN_NEXT - here} more clue${TO_OPEN_NEXT - here > 1 ? 's' : ''} to open ${WORLDS[to].name}` : here < total ? `${total - here} clues left to complete ${WORLDS[s().world].name}` : `${game.wordCount} words at work`;
  }
  const line = `${WORLDS[s().world].name}  ${goal}`;
  if ($('goal').textContent !== line) $('goal').replaceChildren(el('b', { textContent: WORLDS[s().world].name }), `  ${goal}`);
}

function drawTabs() {
  const open = [['board', 'Board'], ['clues', 'Clues']];
  if (game.unlocked('shop')) open.push(['shop', 'Workshop']);
  $('tabs').replaceChildren(...open.map(([id, name]) => el('button', { textContent: name, className: (tab === id ? 'on' : ''), id: `tab-${id}`, onclick: () => { tab = id; draw(); $('view').scrollTop = 0; } })));
}
function drawView() {
  const v = $('view');
  v.className = tab;
  if (tab === 'shop') v.replaceChildren(...shop());
  else if (tab === 'clues') v.replaceChildren(...clueList(), ...wall());
  else v.replaceChildren(board());
}

/** What the world's rule is doing right now. */
function ruleText(id) {
  const { rule } = WORLDS[id];
  if (id === 'playground' && s().prev) return `${rule.text} Next: ${s().prev.at(-1)}.`;
  if (id === 'kitchen') return `${rule.text} Now ×${warmth(s()).toFixed(1)}.`;
  return rule.text;
}
function clueRow(c) {
  const shown = s().shown[c.word] || 0;
  const blanks = [...c.word].map((l, i) => el('span', { textContent: c.solved || i < shown ? l : '' }));
  const row = el('button', { className: 'clue' + (c.solved ? ' done' : '') + (game.aim?.word === c.word ? ' on' : ''), disabled: c.solved,
    ariaLabel: c.solved ? `${c.word}, solved` : `${blanksOnly ? 'Clue' : c.text}, ${c.word.length} letters`, onclick: () => aim(c.word) },
  blanksOnly && !c.solved ? null : el('span', { className: 'text', textContent: c.text }), el('span', { className: 'blanks' }, ...blanks));
  return row;
}
function clueList() {
  const w = WORLDS[s().world];
  const clues = game.clues();
  const kids = [el('p', { className: 'intro' }, el('b', { textContent: `Words that fit the ${w.name.toLowerCase()} count double.` }), ' Any other real word works too.')];
  kids.push(...clues.filter((c) => !c.solved).map(clueRow));
  const done = clues.filter((c) => c.solved);
  if (done.length) kids.push(el('p', { className: 'solved' }, 'Solved: ', el('b', { textContent: done.map((c) => c.word).join(', ') })));
  for (const id of WORLD_IDS) if (hasRule(s(), id)) kids.push(el('p', { className: 'rule' }, el('b', { textContent: `${WORLDS[id].rule.name}. ` }), ruleText(id)));
  return kids;
}
/** Every word at work, on the board or not. */
function wall() {
  const list = [...game.ev.info.values()].sort((a, b) => b.rate - a.rate);
  if (!list.length) return [];
  return [el('h3', { textContent: `${list.length} word${list.length > 1 ? 's' : ''} at work` }), el('div', { className: 'wall' }, ...list.map((it) => {
    const c = el('button', { className: 'chip', onclick: () => showWord(it.w) }, it.w, it.level > 1 ? el('small', { textContent: `×${it.level}` }) : null);
    c.style.setProperty('--c', color(it.fits));
    return c;
  }))];
}
/** Pick the clue to work on. New letters lean toward it. */
function aim(w) { game.aimAt(w); click(400); draw(); save(); }
function drawClueBar() {
  const c = game.aim;
  if (!c) return $('clue-bar').replaceChildren(el('span', { className: 'text soft', textContent: `Every ${WORLDS[s().world].name.toLowerCase()} clue is solved` }));
  const shown = s().shown[c.word] || 0;
  const cost = game.revealCost(c.word);
  $('clue-bar').replaceChildren(
    el('span', { className: 'text', textContent: blanksOnly ? `Clue: ${c.word.length} letters` : c.text }),
    el('span', { className: 'blanks' }, ...[...c.word].map((l, i) => el('span', { textContent: i < shown ? l : '' }))),
    el('button', { id: 'reveal', ariaLabel: `Reveal a letter for ${cost} ink`, disabled: !cost || s().ink < cost, onclick: () => { if (game.reveal(c.word)) { click(500); draw(); save(); } } }, 'Reveal', el('small', { textContent: cost ? `${fmt(cost).replace('.0', '')} ink` : '' })));
}
function describe(w) {
  const it = game.ev.info.get(w);
  const why = [`strength ${fmt(it.power)}`];
  if (it.fits) why.push('fits this world, ×2');
  if (it.level > 1) why.push(`spelled ${it.level} times`);
  if (isOldFriend(s(), w)) why.push('an old friend');
  if (it.crosses.length) why.push(`crosses ${it.crosses.join(', ')}`);
  if (it.stack) why.push(`${it.stack} level${it.stack > 1 ? 's' : ''} stacked`);
  if (it.bonus) why.push(`board bonus ${pct(it.bonus)}`);
  return [el('b', { textContent: w }), ` · ${small(it.rate)} ink a second`, el('div', { className: 'soft', textContent: why.join('; ') })];
}
function showWord(w) { $('info').replaceChildren(...describe(w)); }

function shop() {
  const kids = Object.keys(UPGRADES).filter((id) => game.upgradeOpen(id)).map((id) => {
    const u = UPGRADES[id];
    const max = game.upgradeMaxed(id);
    const b = el('button', { className: 'item', disabled: !game.canBuy(id), onclick: () => { if (game.buy(id)) { chord('fit', 3); draw(); save(); } } },
      el('b', { textContent: u.name + (s().up[id] ? ` ${s().up[id]}` : '') }), el('small', { textContent: u.text }),
      el('span', { className: 'price', textContent: max ? 'Done' : `${fmt(game.upgradeCost(id)).replace('.0', '')} ink` }));
    b.dataset.up = id;
    return b;
  });
  if (s().board > 1) kids.push(el('button', { className: 'item', onclick: openFoundry }, el('b', { textContent: 'Foundry' }), el('small', { textContent: 'Spend lead on things you keep for good' }), el('span', { className: 'price', textContent: `${s().lead.toFixed(1)} lead` })));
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
        if (c.h > 1) e.append(el('small', { textContent: c.h }));
        if (lastCells && lastCells[k] !== c) { e.classList.add('drop'); e.style.animationDelay = `${(x + y + 2 * r) % 9 * 35}ms`; }
      } else if (g) {
        e = el('i', { textContent: g.ch, className: c ? 'ghost over' : 'ghost', style: { '--c': tint } });
        if (c) e.append(el('small', { textContent: c.h + 1 }));
      } else e = el('i');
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
  // A finished word: tap where you want it. Tapping the same place again tries the next way it fits there.
  if (spots.length > 1 && spots.some(covers)) {
    for (let n = 1; n <= result.spots.length; n++) {
      const i = (pick + n) % result.spots.length;
      if (!result.spots[i].loose && covers(result.spots[i])) { pick = i; click(450); return respell(true); }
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
function drawMaker() {
  const from = sources();
  const r = result;
  const many = r?.w && r.spots.length > 1;
  const step = (n) => () => { pick = (pick + n + r.spots.length) % r.spots.length; tab = 'board'; drawTabs(); respell(true); };
  $('strip').replaceChildren(...(typed.length ? [
    many ? el('button', { className: 'nav', textContent: '‹', ariaLabel: 'Previous spot', onclick: step(-1) }) : null,
    ...typed.map((t, i) => el('button', { className: `t ${from[i].from}`, textContent: t.ch, ariaLabel: `Remove ${t.ch}, ${{ board: 'from the board', rack: 'from your rack', craft: 'to craft' }[from[i].from]}`, onclick: () => removeAt(i) })),
    many ? el('button', { className: 'nav', textContent: '›', ariaLabel: 'Next spot', onclick: step(1) }) : null].filter(Boolean)
    : [game.wordCount ? 'Use your letters, and any on the board' : 'Tap letters to spell']));

  const box = $('info');
  if (hinted) box.replaceChildren(el('button', { textContent: 'Show me', onclick: showHint }), `Try a ${hinted.length}-letter word starting with ${hinted[0]}`);
  else if (r?.w) box.replaceChildren(...explain(r));
  else if (typed.length === 1 && typed[0].x !== undefined) {
    const runs = (game.ev.board.at[`${typed[0].x},${typed[0].y}`] || []).filter(Boolean);
    box.replaceChildren(...runs.map((q) => el('div', {}, el('button', { textContent: 'Take off', ariaLabel: `Take ${q.w} off the board`, onclick: () => { if (game.takeOff(q.w)) { clearTyped(); draw(); save(); } else toast('Other words are leaning on it'); } }), ...describe(q.w))));
  } else if (r?.error) box.replaceChildren(el('span', { className: 'soft', textContent: r.error }));
  else box.replaceChildren(el('span', { className: 'soft', textContent: game.wordCount < 2 ? 'You will see what a word pays before you set it.' : 'Letters on the board are free to use, and you can stack new ones on top. Missing one? Craft it with ink.' }));

  const used = new Set(from.filter((f) => f.from === 'rack').map((f) => f.i));
  const { rack } = s();
  const rackBox = $('rack');
  rackBox.className = crafting ? 'crafting' : '';
  if (crafting) {
    const already = from.filter((f) => f.from === 'craft').length;
    rackBox.replaceChildren(...[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => el('button', { ariaLabel: `Craft ${l}`, onclick: () => add({ ch: l }) }, l, el('small', { textContent: fmt(Math.ceil(game.letterPrice(l, already))).replace('.0', '') }))));
  } else {
    const tiles = rack.map((l, i) => el('button', { className: (used.has(i) ? 'used' : '') + (i >= rackSeen ? ' fresh' : ''), ariaLabel: `Letter ${l}`,
      onclick: () => { const at = typed.findIndex((t) => t.rack === i); if (at >= 0) removeAt(at); else add({ ch: l, rack: i }); } }, l, el('small', { textContent: LETTER_POINTS[l] })));
    for (let i = rack.length; i < game.rackSize; i++) tiles.push(el('div', { className: 'slot' }));
    rackBox.replaceChildren(...tiles);
  }
  rackSeen = rack.length;
  $('actions').replaceChildren(
    typed.length ? el('button', { id: 'clear', textContent: 'Clear', onclick: clearTyped }) : el('button', { id: 'hint', textContent: 'Hint', onclick: askHint }),
    el('button', { id: 'swap', textContent: 'Swap', disabled: s().swapWait > 0, onclick: swap }),
    el('button', { id: 'craft', textContent: crafting ? 'Rack' : 'Craft', onclick: () => { crafting = !crafting; drawMaker(); } }),
    el('button', { id: 'place', className: 'main', textContent: r?.cost ? `Set for ${fmt(r.cost).replace('.0', '')} ink` : 'Set word', disabled: !r?.w || !r.afford, onclick: spell }));
}
/** What will happen, in up to three short lines. */
function explain(r) {
  const gain = r.after.rate - game.ev.rate;
  const { spot } = r;
  const why = [];
  if (r.clues.length) why.push(`solves ${r.clues.length > 1 ? 'two clues' : 'a clue'}, ×3`);
  if (r.fits) why.push(`fits the ${WORLDS[s().world].name.toLowerCase()}, ×2`);
  if (r.chain) why.push('word chain, ×2');
  if (r.w.length >= TUNING.deepLetters && hasRule(s(), 'seaside')) why.push('deep water, ×2');
  const { bonus } = r.after.info.get(r.w);
  if (bonus) why.push(`board bonus ${pct(bonus)}`);
  if (r.level > 1) why.push('again, so it pays half and gets stronger');
  else if (isOldFriend(s(), r.w)) why.push('old friend');
  for (const id of s().roots) if (ROOTS[id].test(r.w)) why.push(ROOTS[id].label);
  const changes = [...spot.replaces.map((w) => `${w} → ${r.w}`), ...spot.made.map((m) => (m.from ? `${m.from} → ${m.to}` : `also makes ${m.to}`))];
  if (spot.missing.length) changes.push(`craft ${spot.missing.join(', ')}`);
  if (spot.loose && !game.onBoard(r.w)) changes.push('no room on the board, but it still works');
  return [el('div', {}, el('span', { className: 'big up', textContent: `+${fmt(r.paid)} ink` }), ` and +${small(gain)}/s`, r.cost ? el('span', { className: r.afford ? 'soft' : 'bad', textContent: `, costs ${fmt(r.cost).replace('.0', '')}` }) : null),
    changes.length ? el('div', { textContent: changes.join(', ') }) : null,
    el('div', { className: r.fits ? 'fit' : 'soft', textContent: why.join(' · ') })].filter(Boolean);
}
function draw() { drawTop(); drawTabs(); drawView(); drawClueBar(); drawMaker(); $('side').replaceChildren(...(desktop.matches ? clueList() : [])); tickButtons(); }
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
  const rv = $('reveal');
  if (rv && game.aim) { const cost = game.revealCost(game.aim.word); rv.disabled = !cost || s().ink < cost; }
  const go = $('place');
  if (go && result?.w) { const now = s().ink >= result.cost; if (now !== result.afford) { result.afford = now; drawMaker(); } }
  $('rack').querySelector('.slot')?.style.setProperty('--p', `${Math.min(100, (s().letterTimer / game.letterSeconds) * 100)}%`);
}

// ---- actions ----
function swap() { if (game.swap()) { typed = []; hinted = null; crafting = false; rackSeen = 0; click(220); respell(); save(); } }
function askHint() {
  const h = game.hint();
  if (!h) return toast(s().rack.length < game.rackSize ? 'A letter is on its way' : 'Nothing common here. Swap is free.');
  typed = [];
  result = null;
  hinted = h.w;
  drawMaker();
}
function showHint() {
  const w = hinted;
  typed = [];
  for (const ch of w) { const i = s().rack.findIndex((l, j) => l === ch && !typed.some((t) => t.rack === j)); typed.push(i >= 0 ? { ch, rack: i } : { ch }); }
  hinted = null;
  respell();
}

function dialog(...kids) { $('dialog').replaceChildren(...kids); if (!$('dialog').open) $('dialog').showModal(); $('dialog').scrollTop = 0; }
const closeBtn = (text = 'Close') => el('button', { textContent: text, onclick: () => $('dialog').close() });
$('dialog').addEventListener('close', () => draw());
$('dialog').addEventListener('click', (e) => { if (e.target === $('dialog')) $('dialog').close(); });

function openStartOver() {
  const keep = game.keepsakes();
  const { made, found, solvedNow } = s();
  dialog(el('h2', { textContent: 'Start a new board?' }),
    el('p', {}, 'This board melts down into ', el('b', { textContent: `${game.leadNow().toFixed(1)} lead` }), `, from ${fmt(made)} ink, ${found} new word${found === 1 ? '' : 's'} and ${solvedNow} clue${solvedNow === 1 ? '' : 's'}. You will have ${(s().lead + game.leadNow()).toFixed(1)}.`),
    el('p', { textContent: 'Lead buys changes to how every later board plays: more letters, words that come with you, stronger endings. You also pick which world to play next.' }),
    el('p', { className: 'soft', textContent: `You lose this board's words, ink and workshop. Solved clues stay solved.${keep.length ? ` ${keep.join(', ')} will come with you.` : ''}` }),
    el('div', { className: 'row' }, closeBtn('Keep going'), el('button', { className: 'main', id: 'melt', textContent: 'Start over', onclick: () => {
      game.startOver();
      typed = []; result = null; hinted = null; crafting = false; tab = 'board'; rackSeen = 0;
      dress();
      chord('clue', 8);
      save();
      openFoundry();
    } })));
}
function openFoundry() {
  const row = (id, name, text, level, max) => el('button', { className: 'item', disabled: game.foundryMaxed(id) || s().lead < game.foundryCost(id), onclick: () => { const y = $('dialog').scrollTop; if (game.forge(id)) { chord('fit', 4); save(); openFoundry(); $('dialog').scrollTop = y; } } },
    el('b', { textContent: name + (level ? ` ${level}` : '') }), el('small', { textContent: text }), el('span', { className: 'price', textContent: max ? 'Done' : `${game.foundryCost(id)} lead` }));
  const picking = !!s().last; // between boards: the next world can still be chosen
  const worlds = WORLD_IDS.map((id) => {
    const w = WORLDS[id];
    const open = game.worldOpen(id);
    const b = el('button', { className: 'item world' + (s().world === id ? ' on' : ''), disabled: !open, onclick: () => { game.goTo(id); rackSeen = 0; dress(); save(); openFoundry(); } },
      el('b', { textContent: w.name }), el('small', { textContent: open ? w.rule.text : `Solve ${TO_OPEN_NEXT} ${WORLDS[WORLD_IDS[WORLD_IDS.indexOf(id) - 1]].name} clues to open` }),
      el('span', { className: 'price', textContent: open ? `${game.solvedIn(id)}/${w.clues.length}` : '' }));
    b.style.setProperty('--world', w.color);
    return b;
  });
  dialog(...(picking ? [el('h2', { textContent: 'Where to next?' }), ...worlds] : []),
    el('h2', { textContent: `Foundry: ${s().lead.toFixed(1)} lead` }),
    el('p', { className: 'soft', textContent: 'Everything here is yours for good. Unspent lead is kept.' }),
    ...Object.entries(FOUNDRY).map(([id, f]) => row(id, f.name, f.text, s().perm[id], game.foundryMaxed(id))),
    ...Object.entries(ROOTS).map(([id, r]) => row(id, r.label, r.text, 0, game.foundryMaxed(id))),
    el('div', { className: 'row sticky' }, el('button', { className: 'main', id: 'begin', textContent: 'Play', onclick: () => $('dialog').close() })));
}
function openMenu() {
  const reset = el('button', { textContent: 'Erase everything', onclick: () => {
    if (reset.dataset.sure) { resetting = true; try { localStorage.removeItem(SAVE_KEY); } catch { /* nothing saved */ } location.reload(); }
    reset.dataset.sure = 1;
    reset.textContent = 'Tap again to erase';
  } });
  dialog(el('h2', { textContent: 'Lampblack' }),
    el('p', { textContent: 'An early prototype. Spell any real word: it pays ink at once and keeps making more. Words that fit the world count double, and clues earn lead.' }),
    el('p', { textContent: `Played ${Math.floor(s().played / 60)} minutes. ${Object.keys(s().lexicon).length} different words spelled in all. ${storageWorks ? 'Your game saves in this browser and keeps working for up to 8 hours while you are away.' : 'This browser is not letting the game save.'}` }),
    el('p', { textContent: 'Keyboard: type to spell, Enter to set the word, arrow keys to change the spot, Escape to clear, Space to swap. You can type letters you do not have: they are crafted with ink.' }),
    el('div', { className: 'row' }, el('button', { textContent: muted ? 'Sound on' : 'Sound off', onclick: (e) => { muted = !muted; setSetting('muted', muted); e.target.textContent = muted ? 'Sound on' : 'Sound off'; } }),
      el('button', { id: 'clue-style', textContent: blanksOnly ? 'Show written clues' : 'Show only blanks', onclick: (e) => { blanksOnly = !blanksOnly; setSetting('blanks', blanksOnly); e.target.textContent = blanksOnly ? 'Show written clues' : 'Show only blanks'; } }), reset, closeBtn()));
}

let toastTimer;
function toast(text, ms = 2600) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), ms);
}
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
$('over-btn').onclick = openStartOver;
$('menu-btn').onclick = openMenu;
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || $('dialog').open) return;
  if (/^[a-z]$/i.test(e.key)) typeLetter(e.key.toUpperCase());
  else if (e.key === 'Backspace') { if (typed.length) removeAt(typed.length - 1); } else if (e.key === 'Escape') clearTyped();
  else if (e.key === 'Enter' && typed.length) spell();
  else if (/^Arrow/.test(e.key) && result?.w) { pick = (pick + (/Right|Down/.test(e.key) ? 1 : -1) + result.spots.length) % result.spots.length; respell(true); }
  else if (e.key === ' ' && !(document.activeElement instanceof HTMLButtonElement)) swap();
  else return;
  e.preventDefault();
});

// ---- loop ----
let last = Date.now();
let saveIn = 5;
let pulseIn = 1;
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
  drawTop();
  tickButtons();
  if ((pulseIn -= dt) < 0) {
    pulseIn = 0.6;
    const tiles = document.querySelectorAll('.chip, #board button');
    const c = tiles[Math.floor(Math.random() * tiles.length)];
    if (c) { c.classList.remove('drop'); c.classList.add('pulse'); setTimeout(() => c.classList.remove('pulse'), 500); }
  }
  if ((saveIn -= dt) < 0) { saveIn = 5; save(); }
}
function welcomeBack(seconds) {
  const got = game.away(seconds);
  typed = [];
  result = null;
  draw();
  if (seconds > 120 && got > 1) dialog(el('h2', { textContent: 'While you were away' }), el('p', { textContent: `Your words made ${fmt(got)} ink.` }), el('div', { className: 'row' }, closeBtn('Carry on')));
  save();
}
addEventListener('visibilitychange', () => { if (document.hidden) save(); });
addEventListener('pagehide', save);

dress();
desktop.addEventListener('change', draw);
draw();
if (oldSave) toast('The rules changed, so this is a fresh start');
if (saved?.t) { const gone = (Date.now() - saved.t) / 1000; if (gone > 5) welcomeBack(gone); }
last = Date.now();
setInterval(frame, 100);
