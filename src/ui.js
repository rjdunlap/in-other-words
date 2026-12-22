// Everything the player sees and touches. Rules live in game.js.
import dictionary from './dictionary.js';
import { setDictionary, LETTER_POINTS, meaning } from './lexicon.js';
import { FAMILIES } from './words.js';
import { cellAt } from './board.js';
import { bottleneck, lexiconBonus, ROOTS, TUNING } from './engine.js';
import { Game, GOALS, UPGRADES, SAVE_VERSION } from './game.js';

setDictionary(dictionary);
const $ = (id) => document.getElementById(id);
const SAVE_KEY = 'lampblack-save';
const PLACE_KEY = { wood: 'wood', char: 'fire', ink: 'ink' };
const CUR_COLOR = { wood: FAMILIES.wood.color, char: FAMILIES.fire.color, ink: FAMILIES.ink.color };

// ---- save ----
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (s?.v === SAVE_VERSION) return s;
  } catch { /* no storage, or an unreadable save: start fresh */ }
  return null;
}
let storageWorks = true;
let resetting = false;
function save() {
  if (resetting) return;
  game.s.t = Date.now();
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(game.s)); } catch { storageWorks = false; }
}
const saved = load();
const game = new Game(saved);
const s = () => game.s;

// ---- what the player is spelling: [{ ch, rack: index } | { ch, x, y } | { ch }] ----
let typed = [];
let plays = [];
let pick = 0;
let error = '';
let hintStage = null;
const word = () => typed.map((t) => t.ch).join('');

function respell(keepHint) {
  if (!keepHint) hintStage = null;
  const anchors = typed.flatMap((t, i) => (t.x === undefined ? [] : [{ i, x: t.x, y: t.y }]));
  const r = typed.length ? game.findPlays(word(), anchors) : { error: '' };
  plays = r.options || [];
  error = r.error || '';
  pick = 0;
  draw();
}
function typeLetter(ch) {
  const i = s().rack.findIndex((l, j) => l === ch && !typed.some((t) => t.rack === j));
  if (i >= 0) typed.push({ ch, rack: i });
  else if ([...game.grid.values()].some((c) => c.ch === ch)) typed.push({ ch });
  else return toast(`No ${ch} on your rack or board`);
  click(300 + typed.length * 40);
  respell();
}
function clearTyped() { typed = []; respell(); }

function place() {
  const p = plays[pick];
  if (!p) return;
  const from = s().goal;
  const { isNew } = game.place(p);
  const family = p.preview.it.family;
  dropCells = new Map([...p.w].map((_, i) => [`${p.x + (p.d ? 0 : i)},${p.y + (p.d ? i : 0)}`, i]));
  typed = [];
  chord(family, p.w.length);
  if (isNew && Object.keys(s().lexicon).length > 3) toast(`${p.w} joins your lexicon: everything +${family === 'plain' ? '0.5' : '2'}%`);
  if (game.advanceGoals()) goalMoved(from);
  respell();
  dropCells = null;
  save();
}

// ---- drawing ----
const fmt = (n) => (n < 10 ? n.toFixed(1) : n < 10000 ? Math.floor(n).toLocaleString('en') : n < 1e6 ? (n / 1000).toFixed(1) + 'k' : (n / 1e6).toFixed(2) + 'M');
const rateText = (n) => (n > 0 && n < 10 ? n.toFixed(2) : fmt(n));
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'style') for (const [p, val] of Object.entries(v)) e.style.setProperty(p, val);
    else e[k] = v;
  }
  e.append(...kids);
  return e;
};
const familyColor = (id) => FAMILIES[game.ev.info.get(id).family].color;
let dropCells = null;

function drawBoard() {
  const r = game.radius;
  const size = r * 2 + 1;
  const p = plays[pick];
  const ghost = new Map();
  if (p) for (let i = 0; i < p.w.length; i++) ghost.set(`${p.x + (p.d ? 0 : i)},${p.y + (p.d ? i : 0)}`, p.w[i]);
  const out = [];
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      const k = `${x},${y}`;
      const c = cellAt(game.grid, x, y);
      let e;
      if (c) {
        const colors = c.ids.filter((id) => id !== null).map(familyColor);
        e = el('button', { textContent: c.ch, tabIndex: -1 });
        e.style.background = colors.length > 1 ? `linear-gradient(135deg, ${colors[0]} 50%, ${colors[1]} 50%)` : colors[0];
        e.ariaLabel = `${c.ch}, in ${c.ids.filter((id) => id !== null).map((id) => game.ev.info.get(id).word.w).join(' and ')}`;
        if (typed.some((t) => t.x === x && t.y === y)) e.className = 'picked';
        if (ghost.has(k)) e.classList.add('ghosted');
        if (dropCells?.has(k)) { e.classList.add('drop'); e.style.animationDelay = dropCells.get(k) * 45 + 'ms'; }
      } else if (ghost.has(k)) {
        e = el('i', { textContent: ghost.get(k), className: 'ghost', style: { '--c': FAMILIES[p.preview.it.family].color } });
      } else e = el('i');
      e.dataset.x = x;
      e.dataset.y = y;
      out.push(e);
    }
  }
  $('board').style.gridTemplate = `repeat(${size}, 1fr) / repeat(${size}, 1fr)`;
  $('board').style.setProperty('--fs', `clamp(13px, ${(size > 11 ? 3.9 : 5) }vmin, ${Math.round(290 / size)}px)`);
  $('board').replaceChildren(...out);
}

function drawStrip() {
  const kids = typed.map((t, i) => el('button', {
    className: 't' + (t.rack === undefined ? ' on-board' : ''), textContent: t.ch, ariaLabel: `Remove ${t.ch}`,
    onclick: () => { typed.splice(i, 1); respell(); },
  }));
  if (!typed.length) kids.push(s().words.length ? 'Tap letters below, and one on the board to cross' : 'Tap your letters to spell a word');
  if (plays.length > 1) {
    const step = (n) => () => { pick = (pick + n + plays.length) % plays.length; draw(); };
    kids.unshift(el('button', { className: 'nav', textContent: '‹', ariaLabel: 'Previous spot', onclick: step(-1) }));
    kids.push(el('span', { className: 'count', textContent: `${pick + 1}/${plays.length}` }), el('button', { className: 'nav', textContent: '›', ariaLabel: 'Next spot', onclick: step(1) }));
  }
  $('strip').replaceChildren(...kids);
}

const famTag = (f) => el('span', { className: 'fam', style: { '--c': FAMILIES[f].color }, textContent: `${FAMILIES[f].icon} ${FAMILIES[f].name}` });
const pct = (n) => `+${Math.round(n * 100)}%`;

/** One plain sentence on what a word does, with its real numbers. */
function effect(it) {
  if (it.family === 'wood') return `gathers ${rateText(it.rate)} wood a second`;
  if (it.family === 'fire') return `burns up to ${rateText(it.rate)} wood a second into char`;
  if (it.family === 'ink') return `turns up to ${rateText(it.rate)} char a second into ink`;
  if (it.family === 'light') return `letters arrive ${pct(it.rate)} faster`;
  if (it.family === 'boost') return `each word it crosses gets ${pct(it.power * TUNING.boostPerPower)}`;
  if (it.family === 'water') return `each word it crosses grows ${pct(it.power * TUNING.growthPerPower * 60)} a minute, up to +100%`;
  return `no special meaning; each word it crosses gets ${pct(it.base * TUNING.plainPerPower)}`;
}
function drawInfo() {
  const box = $('info');
  const p = plays[pick];
  if (hintStage) {
    const { o, full } = hintStage;
    if (!full) {
      box.replaceChildren(el('button', { textContent: 'Show me', onclick: useHint }), 'You can spell a ', famTag(o.family), ` word: ${o.w.length} letters, starting with ${o.w[0]}.`);
      return;
    }
  }
  if (p) {
    const { it, before, after, linkedTo } = p.preview;
    const line = [el('b', { textContent: p.w }), ' · ', famTag(it.family), ` · ${effect(it)}.`];
    if (it.root !== p.w && it.family !== 'plain') line.push(el('span', { className: 'soft', textContent: ` (from ${it.root})` }));
    const change = [];
    const show = (name, a, b) => { if (Math.abs(b - a) > 0.004) change.push(`${name} ${rateText(a)} → ${rateText(b)}/s`); };
    show('Wood', before.rate.wood, after.rate.wood);
    show('Burning', before.rate.fire, after.rate.fire);
    show('Pressing', before.rate.ink, after.rate.ink);
    const l2 = el('div', { className: 'up', textContent: change.join(', ') });
    const why = [...it.notes];
    if (linkedTo.length) why.unshift(`crosses ${linkedTo.map((l) => l.word.w).join(', ')}`);
    if (p.absorbs.length) why.unshift(`grows over ${p.absorbs.map((id) => game.ev.info.get(id).word.w).join(', ')}`);
    box.replaceChildren(el('div', {}, ...line), l2, el('div', { className: 'soft', textContent: why.join('; ') }));
    return;
  }
  if (typed.length === 1 && typed[0].x !== undefined) {
    const c = cellAt(game.grid, typed[0].x, typed[0].y);
    if (c) {
      box.replaceChildren(...c.ids.filter((id) => id !== null).map((id) => {
        const it = game.ev.info.get(id);
        return el('div', {}, el('button', { textContent: 'Remove', ariaLabel: `Remove ${it.word.w}`, onclick: () => removeWord(id) }),
          el('b', { textContent: it.word.w }), ' · ', famTag(it.family), ` · ${effect(it)}.`, el('div', { className: 'soft', textContent: it.notes.join('; ') }));
      }));
      return;
    }
  }
  if (typed.length > 1) {
    const f = meaning(word()).family;
    const kids = [el('span', { className: 'bad', textContent: error })];
    if (f !== 'plain') kids.push(' ', famTag(f));
    box.replaceChildren(...kids);
    return;
  }
  box.replaceChildren(...advice());
}
function advice() {
  const { rate } = game.ev;
  if (s().goal < 3) return [el('span', { className: 'soft', textContent: 'A word does what it means. You will see exactly what before you place it.' })];
  const b = bottleneck(rate);
  const text = { wood: 'Wood is your slowest stage.', fire: 'Burning is your slowest stage.', ink: 'Pressing ink is your slowest stage.' }[b];
  return [`${text} `, 'Try another ', famTag(b), ' word, or cross one with a ', famTag('boost'), '.'];
}

let rackSeen = [];
function drawRack() {
  const { rack } = s();
  const kids = rack.map((l, i) => el('button', {
    className: (typed.some((t) => t.rack === i) ? 'used' : '') + (i >= rackSeen.length ? ' fresh' : ''),
    ariaLabel: `Letter ${l}`,
    onclick: () => {
      const at = typed.findIndex((t) => t.rack === i);
      if (at >= 0) typed.splice(at, 1); else { typed.push({ ch: l, rack: i }); click(300 + typed.length * 40); }
      respell();
    },
  }, l, el('small', { textContent: LETTER_POINTS[l] })));
  for (let i = rack.length; i < game.rackSize; i++) kids.push(el('div', { className: 'slot' }));
  rackSeen = [...rack];
  $('rack').replaceChildren(...kids);
}

const chips = {};
function buildChain() {
  $('chain').replaceChildren(...['wood', 'char', 'ink'].map((k) => {
    const n = el('b');
    const sub = el('small');
    const b = el('button', { onclick: () => {
      if (k === 'ink' || s().goal < 3) return;
      game.toggleHold(k);
      toast(s().hold[k] ? `Holding ${k}: nothing uses it up` : `${k === 'wood' ? 'Wood' : 'Char'} flows on again`);
      draw();
    } }, n, ` ${k}`, sub);
    b.style.setProperty('--c', CUR_COLOR[k]);
    chips[k] = { b, n, sub };
    return b;
  }));
}
function drawChain() {
  const { res, hold, goal } = s();
  const { rate, flow } = game.ev;
  const slow = goal >= 3 ? bottleneck(rate) : null;
  for (const k of ['wood', 'char', 'ink']) {
    const { b, n, sub } = chips[k];
    const stage = PLACE_KEY[k];
    b.className = (hold[k] ? 'held' : slow === stage ? 'slow' : '') + (goal < { wood: 1, char: 2, ink: 3 }[k] ? ' off' : '');
    n.textContent = fmt(res[k]);
    const made = k === 'wood' ? rate.wood : k === 'char' ? (hold.wood ? 0 : res.wood > 1 ? rate.fire : flow.char) : (hold.char ? 0 : res.char > 1 ? rate.ink : Math.min(flow.char, rate.ink));
    sub.textContent = hold[k] ? `+${rateText(made)}/s, held` : `+${rateText(made)}/s${slow === stage ? ' slowest' : ''}`;
    b.ariaLabel = `${fmt(res[k])} ${k}, ${sub.textContent}${k === 'ink' ? '' : hold[k] ? '. Tap to release' : '. Tap to hold'}`;
  }
}
function drawGoal() {
  const g = GOALS[s().goal];
  const box = $('goal');
  $('volume').textContent = s().volume > 1 ? `Volume ${s().volume}` : '';
  const progress = `${fmt(Math.min(s().inkMade, game.publishAt))} of ${fmt(game.publishAt)} ink`;
  if (game.canPublish()) {
    if (!box.querySelector('button')) box.replaceChildren(el('button', { className: 'main', textContent: `Publish volume ${s().volume}`, onclick: openPublish }));
    return;
  }
  let text = g ? g.text : `Volume ${s().volume}`;
  if (s().goal >= 9) text = `${s().volume > 1 ? `Volume ${s().volume}` : text}: ${progress}`;
  if (box.textContent !== text) box.textContent = text;
}

function shopItems() {
  const open = Object.entries(UPGRADES).filter(([, u]) => s().goal >= u.after);
  const kids = [el('h2', { textContent: 'Workshop' })];
  if (!open.length) kids.push(el('p', { textContent: 'Opens once you are making ink.' }));
  for (const [id, u] of open) {
    const max = game.upgradeMaxed(id);
    const cost = game.upgradeCost(id);
    const b = el('button', { className: 'item', disabled: max || s().res[u.cur] < cost, onclick: () => buy(id) },
      el('b', { textContent: u.name + (s().up[id] ? ` ${s().up[id]}` : '') }), el('small', { textContent: u.text }),
      el('span', { className: 'price', textContent: max ? 'Done' : `${fmt(cost).replace('.0', '')} ${u.cur}` }));
    b.style.setProperty('--c', CUR_COLOR[u.cur]);
    b.dataset.up = id;
    kids.push(b);
  }
  if (s().roots.length) {
    kids.push(el('h3', { textContent: 'Your roots' }));
    for (const r of s().roots) kids.push(el('p', {}, el('b', { textContent: ROOTS[r].label }), ` ${ROOTS[r].text}`));
  }
  kids.push(el('h3', { textContent: 'What words do' }));
  const dl = el('dl', { className: 'key' });
  for (const [f, v] of Object.entries(FAMILIES)) dl.append(el('dt', { textContent: `${v.icon} ${v.name}`, style: { '--c': v.color } }), el('dd', { textContent: v.does }));
  kids.push(dl);
  return kids;
}
let shopOpen = false;
function drawShop() {
  const items = shopItems();
  if (shopOpen) $('dialog').querySelector('.shop')?.replaceChildren(...items);
  else $('shop').replaceChildren(...items);
  $('shop').className = 'shop';
}
/** Cheap refresh each tick: only what can change as numbers move. */
function tickShop() {
  let ready = false;
  for (const [id, u] of Object.entries(UPGRADES)) {
    const can = s().goal >= u.after && !game.upgradeMaxed(id) && s().res[u.cur] >= game.upgradeCost(id);
    ready ||= can;
    for (const b of document.querySelectorAll(`[data-up=${id}]`)) b.disabled = !can;
  }
  $('shop-btn').classList.toggle('ready', ready);
  $('shop-btn').style.visibility = s().goal < 3 ? 'hidden' : '';
  const cost = game.redrawCost();
  $('redraw').textContent = cost ? `Redraw (${cost} ink)` : 'Redraw';
  $('redraw').disabled = s().res.ink < cost;
}
function draw() { drawBoard(); drawStrip(); drawInfo(); drawRack(); drawChain(); drawGoal(); drawShop(); tickShop(); $('place').disabled = !plays.length; $('clear').textContent = typed.length ? 'Clear' : 'Undo'; $('clear').disabled = !typed.length && !game.history.length; }

// ---- actions ----
function buy(id) {
  const from = s().goal;
  if (!game.buy(id)) return;
  chord('boost', 3);
  if (game.advanceGoals()) goalMoved(from);
  respell();
  save();
}
function undo() {
  const w = game.undo();
  if (!w) return;
  toast(`Took back ${w}`);
  respell();
  save();
}
function removeWord(id) {
  const w = game.remove(id);
  toast(`${w.w} removed. It stays in your lexicon.`);
  typed = [];
  respell();
  save();
}
function goalMoved(from) {
  if (from === 3) toast('You can now hold wood or char by tapping its counter');
  else if (from < 3) click(700);
}
function askHint() {
  const o = game.hint();
  if (!o) return toast(game.isStuck() ? 'Nothing fits these letters. A redraw is free.' : 'Nothing yet. Wait for a letter or redraw.');
  typed = [];
  hintStage = { o, full: false };
  respell(true);
}
function useHint() {
  const { w } = hintStage.o;
  hintStage = null;
  typed = [];
  for (const ch of w) {
    const i = s().rack.findIndex((l, j) => l === ch && !typed.some((t) => t.rack === j));
    typed.push(i >= 0 ? { ch, rack: i } : { ch });
  }
  respell();
}

function dialog(...kids) { shopOpen = false; $('dialog').replaceChildren(...kids); if (!$('dialog').open) $('dialog').showModal(); }
const closeBtn = (text = 'Close') => el('button', { textContent: text, onclick: () => $('dialog').close() });
$('dialog').addEventListener('close', () => { shopOpen = false; draw(); });
$('dialog').addEventListener('click', (e) => { if (e.target === $('dialog')) $('dialog').close(); });

function openShop() {
  dialog(el('div', { className: 'shop' }), el('div', { className: 'row' }, closeBtn()));
  shopOpen = true;
  drawShop();
}
function openLexicon() {
  const kids = [el('h2', { textContent: 'Lexicon' }), el('p', { textContent: `${Object.keys(s().lexicon).length} words spelled. Everything you make is ${pct(lexiconBonus(s()))} faster because of them, in every volume.` })];
  for (const [f, v] of Object.entries(FAMILIES)) {
    const ws = Object.keys(s().lexicon).filter((w) => s().lexicon[w] === f).sort();
    if (ws.length) kids.push(el('b', { textContent: `${v.icon} ${v.name}`, style: { color: v.color } }), el('div', { className: 'words' }, ...ws.map((w) => el('span', { textContent: w }))));
  }
  dialog(...kids, el('div', { className: 'row' }, closeBtn()));
}
function openMenu() {
  const reset = el('button', { textContent: 'Start over', onclick: () => {
    if (reset.dataset.sure) { resetting = true; try { localStorage.removeItem(SAVE_KEY); } catch { /* nothing saved */ } location.reload(); }
    reset.dataset.sure = 1;
    reset.textContent = 'Tap again to erase everything';
  } });
  dialog(el('h2', { textContent: 'Lampblack' }),
    el('p', { textContent: 'An early prototype. Words become machines, crossings connect them, and wood becomes char becomes ink.' }),
    el('p', { textContent: `Played ${Math.floor(s().played / 60)} minutes, ${s().words.length} words on the board. ${storageWorks ? 'Your game saves in this browser and keeps working for up to 8 hours while you are away.' : 'This browser is not letting the game save.'}` }),
    el('p', { textContent: 'Keyboard: type to spell, Enter to place, arrow keys to change the spot, Escape to clear.' }),
    el('div', { className: 'row' }, el('button', { textContent: muted ? 'Sound on' : 'Sound off', onclick: (e) => { muted = !muted; try { localStorage.setItem('lampblack-muted', muted ? 1 : ''); } catch { /* fine */ } e.target.textContent = muted ? 'Sound on' : 'Sound off'; } }), reset, closeBtn()));
}
function openPublish() {
  const choose = (r) => () => { game.publish(r); $('dialog').close(); typed = []; rackSeen = []; respell(); chord('ink', 8); toast(`Volume ${s().volume}. A blank page.`); save(); };
  const choices = game.rootChoices();
  dialog(el('h2', { textContent: `Publish volume ${s().volume}` }),
    el('p', { textContent: 'Your board, stock and workshop are melted down. Your lexicon stays, and one root stays with you for good:' }),
    ...choices.map((r) => el('button', { className: 'root', onclick: choose(r) }, el('b', { textContent: ROOTS[r].label }), ROOTS[r].text)),
    el('div', { className: 'row' }, ...(choices.length ? [] : [el('button', { className: 'main', textContent: 'Publish', onclick: choose(null) })]), closeBtn('Not yet')));
}

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2200);
}

// ---- sound ----
let muted = false;
try { muted = !!localStorage.getItem('lampblack-muted'); } catch { /* default on */ }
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
function chord(family, n) {
  const root = { wood: 196, fire: 220, ink: 247, boost: 294, water: 262, light: 330, plain: 175 }[family];
  for (let i = 0; i < Math.min(n, 9); i++) note(root * [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6][i], i * 0.045, 0.22);
}

// ---- input ----
$('board').addEventListener('click', (e) => {
  const t = e.target.closest('[data-x]');
  if (!t) return;
  const x = Number(t.dataset.x);
  const y = Number(t.dataset.y);
  const c = cellAt(game.grid, x, y);
  if (c) {
    const at = typed.findIndex((l) => l.x === x && l.y === y);
    if (at >= 0) typed.splice(at, 1);
    else if (hintStage) typed = [{ ch: c.ch, x, y }];
    else typed.push({ ch: c.ch, x, y });
    respell();
  } else if (plays.length > 1) {
    // Tap empty land to move the word to the nearest spot it can go.
    const dist = (p) => Math.min(...[...p.w].map((_, i) => Math.abs(p.x + (p.d ? 0 : i) - x) + Math.abs(p.y + (p.d ? i : 0) - y)));
    pick = plays.reduce((b, p, i) => (dist(p) < dist(plays[b]) ? i : b), pick);
    draw();
  }
});
$('place').onclick = place;
$('clear').onclick = () => (typed.length ? clearTyped() : undo());
$('hint').onclick = askHint;
$('redraw').onclick = () => { if (game.redraw()) { typed = []; rackSeen = []; respell(); save(); } };
$('shop-btn').onclick = openShop;
$('book-btn').onclick = openLexicon;
$('menu-btn').onclick = openMenu;
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || $('dialog').open) return;
  if (/^[a-z]$/i.test(e.key)) typeLetter(e.key.toUpperCase());
  else if (e.key === 'Backspace') { typed.pop(); respell(); } else if (e.key === 'Escape') clearTyped();
  else if (e.key === 'Enter' && (plays.length || !(document.activeElement instanceof HTMLButtonElement))) place();
  else if (/^Arrow/.test(e.key) && plays.length) { pick = (pick + (/Right|Down/.test(e.key) ? 1 : -1) + plays.length) % plays.length; draw(); } else return;
  e.preventDefault();
});

// ---- the engine at work: words pop up what they make ----
let floatTimer = 0;
function floats(dt) {
  floatTimer += dt;
  if (floatTimer < 0.45 || document.hidden) return;
  floatTimer = 0;
  const working = [...game.ev.info.values()].filter((i) => i.rate && i.family !== 'light');
  if (!working.length) return;
  const it = working[Math.floor(Math.random() * working.length)];
  const { flow, rate } = game.ev;
  const stock = { wood: 1, fire: s().hold.wood ? 0 : s().res.wood, ink: s().hold.char ? 0 : s().res.char }[it.family];
  const out = { wood: flow.wood, fire: flow.char, ink: flow.ink }[it.family];
  const share = stock > 1 ? 1 : out / rate[it.family];
  if (!share) return;
  const { word: w } = it;
  const size = game.radius * 2 + 1;
  const mid = (w.w.length - 1) / 2;
  const cx = w.x + (w.d ? 0 : mid) + game.radius + 0.5;
  const cy = w.y + (w.d ? mid : 0) + game.radius + 0.5;
  const span = el('span', { textContent: `+${rateText(it.rate * share)}`, style: { left: `${(cx / size) * 100}%`, top: `${(cy / size) * 100 - 3}%`, '--c': FAMILIES[it.family].color }, onanimationend: () => span.remove() });
  $('floats').append(span);
  for (let i = 0; i < w.w.length; i++) {
    const c = $('board').children[(w.y + (w.d ? i : 0) + game.radius) * size + w.x + (w.d ? 0 : i) + game.radius];
    c?.classList.remove('drop');
    c?.classList.add('pulse');
    setTimeout(() => c?.classList.remove('pulse'), 500);
  }
}

// ---- loop ----
let last = Date.now();
let saveIn = 5;
function frame() {
  const now = Date.now();
  const dt = Math.max(0, (now - last) / 1000);
  last = now;
  if (dt > 30) { welcomeBack(dt); return; }
  const dealt = game.tick(dt);
  const from = s().goal;
  if (game.advanceGoals()) { goalMoved(from); draw(); }
  // New letters only ever join the end of the rack, so what is being spelled stays valid.
  if (dealt) { const keep = pick; const spot = plays[pick]; const h = hintStage; respell(h); const same = plays.findIndex((p) => spot && p.x === spot.x && p.y === spot.y && p.d === spot.d); pick = same >= 0 ? same : Math.min(keep, Math.max(0, plays.length - 1)); draw(); }
  const slot = $('rack').querySelector('.slot');
  slot?.style.setProperty('--p', `${Math.min(100, (s().letterTimer / game.letterSeconds) * 100)}%`);
  drawChain();
  drawGoal();
  tickShop();
  floats(dt);
  if ((saveIn -= dt) < 0) { saveIn = 5; save(); }
}
function welcomeBack(seconds) {
  const got = game.away(seconds);
  draw();
  if (seconds > 120 && got.ink > 1) dialog(el('h2', { textContent: 'While you were away' }), el('p', { textContent: `Your words made ${fmt(got.ink)} ink.` }), el('div', { className: 'row' }, closeBtn('Carry on')));
  save();
}
addEventListener('visibilitychange', () => { if (document.hidden) save(); });
addEventListener('pagehide', save);

buildChain();
draw();
if (saved?.t) { const gone = (Date.now() - saved.t) / 1000; if (gone > 5) welcomeBack(gone); }
last = Date.now();
setInterval(frame, 100);
