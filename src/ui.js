// Everything the player sees and touches. Rules live in game.js.
import dictionary from './dictionary.js';
import { setDictionary, LETTER_POINTS } from './lexicon.js';
import { WORLDS, WORLD_IDS, TO_OPEN_NEXT } from './worlds.js';
import { cellAt } from './board.js';
import { ROOTS, isOldFriend, warmth, hasRule } from './engine.js';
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
let tab = 'words';
let typed = []; // rack positions, in spelling order
let hinted = null;
let picked = null; // a word being moved onto the press
let spots = [];
let spot = 0;
let lastWord = null;
const word = () => typed.map((i) => s().rack[i]).join('');

function typeLetter(ch) {
  const i = s().rack.findIndex((l, j) => l === ch && !typed.includes(j));
  if (i < 0) return toast(`No ${typed.some((j) => s().rack[j] === ch) ? 'other ' : ''}${ch} on your rack`);
  toggleTile(i);
}
function toggleTile(i) {
  if (typed.includes(i)) typed.splice(typed.indexOf(i), 1); else { typed.push(i); click(300 + typed.length * 40); }
  hinted = null;
  drawMaker();
}
function clearTyped() { typed = []; hinted = null; drawMaker(); }

function spell() {
  const before = game.nextUnlock();
  const r = game.spell(word());
  if (!r) return;
  typed = [];
  hinted = null;
  lastWord = r.w;
  rackSeen = Math.min(rackSeen, s().rack.length);
  chord(r.clue ? 'clue' : r.fits ? 'fit' : 'plain', r.w.length);
  payFloat(r.paid, r.fits);
  const now = game.nextUnlock();
  if (r.mastered) toast(`${WORLDS[r.mastered].name} complete. Its rule now works in every world.`, 4500);
  else if (r.opened) toast(`${WORLDS[r.opened].name} is open. Start over when you want to go there.`, 4500);
  else if (r.clue) toast(`${r.clue.word}! Clue solved: +0.5 lead when you start over`);
  else if (before && before !== now) toast({ shop: 'The workshop is open', press: 'The press is open: cross words you own for a bonus' }[before.id]);
  draw();
  save();
}

// ---- drawing ----
function drawTop() {
  $('board-no').textContent = WORLDS[s().world].name;
  $('total').textContent = fmt(s().ink);
  $('rate').textContent = game.wordCount ? `+${small(game.ev.rate)} a second` : '';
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
  if ($('goal').textContent !== goal) $('goal').textContent = goal;
}

function drawTabs() {
  const open = [['words', 'Clues']];
  if (game.unlocked('shop')) open.push(['shop', 'Workshop']);
  if (game.unlocked('press')) open.push(['press', 'Press']);
  $('tabs').replaceChildren(...(open.length > 1 ? open : []).map(([id, name]) => el('button', { textContent: name, className: (tab === id ? 'on' : ''), id: `tab-${id}`, onclick: () => { tab = id; picked = null; draw(); $('view').scrollTop = 0; } })));
}

function drawView() {
  const v = $('view');
  v.className = tab;
  if (tab === 'shop') v.replaceChildren(...shop());
  else if (tab === 'press') v.replaceChildren(pressBoard());
  else v.replaceChildren(...wall());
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
  const row = el('button', { className: 'clue' + (c.solved ? ' done' : '') + (s().aim === c.word ? ' on' : ''), disabled: c.solved,
    ariaLabel: c.solved ? `${c.word}, solved` : `${blanksOnly ? 'Clue' : c.text}, ${c.word.length} letters`, onclick: () => aim(c.word) },
  blanksOnly && !c.solved ? null : el('span', { className: 'text', textContent: c.text }), el('span', { className: 'blanks' }, ...blanks));
  return row;
}
function wall() {
  const w = WORLDS[s().world];
  const kids = [el('p', { className: 'intro' }, el('b', { textContent: `Words that fit the ${w.name.toLowerCase()} count double.` }), ' Any other real word works too.')];
  const clues = game.clues();
  kids.push(...clues.filter((c) => !c.solved).map(clueRow));
  const done = clues.filter((c) => c.solved);
  if (done.length) kids.push(el('p', { className: 'solved' }, 'Solved: ', el('b', { textContent: done.map((c) => c.word).join(', ') })));
  for (const id of WORLD_IDS) if (hasRule(s(), id)) kids.push(el('p', { className: 'rule' }, el('b', { textContent: `${WORLDS[id].rule.name}. ` }), ruleText(id)));
  const list = [...game.ev.info.values()].reverse();
  if (lastWord) list.sort((a, b) => (b.w === lastWord) - (a.w === lastWord));
  if (list.length) kids.push(el('div', { className: 'wall' }, ...list.map((it) => {
    const c = el('button', { className: 'chip' + (it.w === lastWord ? ' new' : ''), onclick: () => showWord(it.w) }, it.w, it.level > 1 ? el('small', { textContent: `×${it.level}` }) : null);
    c.style.setProperty('--c', color(it.fits));
    return c;
  })));
  lastWord = null;
  return kids;
}
/** Tap a clue to work on it. Tap it again to stop. */
function aim(word) {
  game.aimAt(word);
  hinted = null;
  if (s().aim) toast(s().swapWait > 0 ? 'Letters now lean toward this clue. Swap to be sure of them.' : 'Swap now, and its letters will be on your rack');
  draw();
  save();
}
function showWord(w) {
  const it = game.ev.info.get(w);
  const why = [`strength ${fmt(it.power)}`];
  if (it.fits) why.push('fits this world, ×2');
  if (it.level > 1) why.push(`spelled ${it.level} times`);
  if (isOldFriend(s(), w)) why.push('an old friend');
  if (it.links.length) why.push(`crosses ${it.links.join(', ')} for ${pct(it.cross)}`);
  $('info').replaceChildren(el('b', { textContent: w }), ` · ${small(it.rate)} ink a second`, el('div', { className: 'soft', textContent: why.join('; ') }));
}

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

function pressBoard() {
  const r = game.radius;
  const size = r * 2 + 1;
  const p = spots[spot];
  const ghost = new Map();
  if (picked && p) [...p.w].forEach((ch, i) => ghost.set(`${p.x + (p.d ? 0 : i)},${p.y + (p.d ? i : 0)}`, ch));
  const out = [];
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      const k = `${x},${y}`;
      const c = cellAt(game.grid, x, y);
      let e;
      if (c) {
        const ids = c.ids.filter((id) => id !== null);
        const colors = ids.map((id) => color(game.ev.info.get(id).fits));
        e = el('button', { textContent: c.ch, ariaLabel: `${c.ch}, in ${ids.join(' and ')}`, className: ghost.has(k) || (picked && ids.includes(picked)) ? 'on' : '' });
        e.style.background = colors.length > 1 ? `linear-gradient(135deg, ${colors[0]} 50%, ${colors[1]} 50%)` : colors[0];
        e.onclick = () => { const next = ids[(ids.indexOf(picked) + 1) % ids.length]; pickUp(next); };
      } else {
        e = el('i', ghost.has(k) ? { textContent: ghost.get(k), className: 'ghost', style: { '--c': color(game.ev.info.get(picked).fits) } } : {});
        e.onclick = () => {
          if (!picked || !spots.length) return;
          const dist = (q) => Math.min(...[...q.w].map((_, i) => Math.abs(q.x + (q.d ? 0 : i) - x) + Math.abs(q.y + (q.d ? i : 0) - y)));
          spot = spots.reduce((b, q, i) => (dist(q) < dist(spots[b]) ? i : b), 0);
          draw();
        };
      }
      out.push(e);
    }
  }
  const b = el('div', { id: 'board', role: 'group', ariaLabel: 'The press' }, ...out);
  b.style.gridTemplate = `repeat(${size}, 1fr) / repeat(${size}, 1fr)`;
  b.style.setProperty('--fs', `min(${(52 / size).toFixed(1)}cqw, ${(52 / size).toFixed(1)}cqh)`);
  return b;
}
function pickUp(w) {
  picked = w;
  spots = w ? game.spots(w) : [];
  spot = 0;
  draw();
}

let rackSeen = 0;
function drawMaker() {
  if (tab === 'press') return drawPressMaker();
  $('rack').hidden = false;
  $('strip').className = '';
  const w = word();
  $('strip').replaceChildren(...(typed.length ? typed.map((i) => el('button', { className: 't', textContent: s().rack[i], ariaLabel: `Remove ${s().rack[i]}`, onclick: () => toggleTile(i) })) : ['Tap letters to spell']));

  const r = typed.length ? game.check(w) : null;
  const box = $('info');
  if (hinted && !hinted.shown) {
    box.replaceChildren(el('button', { textContent: 'Show me', onclick: showHint }), `Try a ${hinted.w.length}-letter word starting with ${hinted.w[0]}`);
  } else if (r?.w) {
    const gain = r.after.rate - game.ev.rate;
    const line = [el('span', { className: 'big up', textContent: `+${fmt(r.paid)} ink` }), ` now, and +${small(gain)} a second`];
    const kids = [el('div', {}, ...line)];
    const why = [];
    if (r.clue) why.push('solves a clue! ×3');
    if (r.fits) why.push(`fits the ${WORLDS[s().world].name.toLowerCase()}, ×2`);
    if (r.chain) why.push('word chain, ×2');
    if (w.length >= 6 && hasRule(s(), 'seaside')) why.push('deep water, ×2');
    if (r.level > 1) why.push('again, so it pays half and gets stronger');
    else if (isOldFriend(s(), w)) why.push('old friend');
    for (const id of s().roots) if (ROOTS[id].test(w)) why.push(ROOTS[id].label);
    kids.push(el('div', { className: r.fits ? 'fit' : 'soft', textContent: why.join(' · ') }));
    box.replaceChildren(...kids);
  } else if (r) box.replaceChildren(el('span', { className: 'bad', textContent: r.error }));
  else box.replaceChildren(el('span', { className: 'soft', textContent: game.wordCount < 3 ? 'You will see what a word pays before you set it.' : s().aim ? 'Working on a clue: Swap fetches its letters, Hint uncovers one.' : 'Tap a clue to work on it. Swap is always free.' }));

  const { rack } = s();
  const tiles = rack.map((l, i) => el('button', { className: (typed.includes(i) ? 'used' : '') + (i >= rackSeen ? ' fresh' : ''), ariaLabel: `Letter ${l}`, onclick: () => toggleTile(i) }, l, el('small', { textContent: LETTER_POINTS[l] })));
  for (let i = rack.length; i < game.rackSize; i++) tiles.push(el('div', { className: 'slot' }));
  rackSeen = rack.length;
  $('rack').replaceChildren(...tiles);
  $('actions').replaceChildren(
    el('button', { id: 'hint', textContent: 'Hint', onclick: askHint }),
    el('button', { id: 'swap', textContent: 'Swap', disabled: s().swapWait > 0, onclick: swap }),
    el('button', { id: 'clear', textContent: 'Clear', disabled: !typed.length, onclick: clearTyped }),
    el('button', { id: 'place', className: 'main', textContent: 'Set word', disabled: !r?.w, onclick: spell }));
}

function drawPressMaker() {
  $('rack').hidden = true;
  const on = new Set(s().press.map((p) => p.w));
  const free = [...game.ev.info.values()].filter((i) => !on.has(i.w)).sort((a, b) => b.power - a.power);
  const strip = $('strip');
  const at = strip.className === 'tray' ? strip.scrollLeft : 0;
  strip.className = 'tray';
  strip.replaceChildren(...(free.length ? free.map((it) => { const c = el('button', { className: 'chip press' + (picked === it.w ? ' on' : ''), textContent: it.w, onclick: () => pickUp(picked === it.w ? null : it.w) }); c.style.setProperty('--c', color(it.fits)); return c; }) : ['Every word is on the press']));
  strip.scrollLeft = at;
  const box = $('info');
  const p = spots[spot];
  let main = null;
  if (picked && on.has(picked)) {
    showWord(picked);
    main = el('button', { textContent: 'Take off', onclick: () => { game.takeOff(picked); pickUp(null); save(); } });
  } else if (picked) {
    if (p) {
      const gain = p.after.rate - game.ev.rate;
      box.replaceChildren(el('span', { className: 'big up', textContent: gain > 0.0005 ? `+${small(gain)} ink a second` : 'No bonus yet' }), el('div', { className: 'soft', textContent: p.crosses.length ? `${picked} crosses ${p.crosses.join(', ')}` : 'The first word. The next one can cross it.' }));
    } else box.replaceChildren(el('span', { className: 'bad', textContent: `No room for ${picked}. Words must cross, and may not touch side by side.` }));
    main = el('button', { className: 'main', textContent: 'Place', disabled: !p, onclick: () => { game.setOnPress(p); click(500); pickUp(null); save(); } });
  } else box.replaceChildren(el('span', { className: 'soft', textContent: 'Optional. Cross words you own: +25% for both, or +50% if both fit this world. Your letters are not used.' }));
  const step = (n) => () => { spot = (spot + n + spots.length) % spots.length; draw(); };
  $('actions').replaceChildren(
    el('button', { textContent: '‹', ariaLabel: 'Previous spot', disabled: spots.length < 2, onclick: step(-1) }),
    el('button', { textContent: '›', ariaLabel: 'Next spot', disabled: spots.length < 2, onclick: step(1) }),
    el('button', { textContent: 'Clear all', disabled: !on.size, onclick: () => { s().press = []; game.refresh(); pickUp(null); save(); } }),
    main || el('button', { className: 'main', id: 'fill', textContent: 'Arrange for me', disabled: !free.length, onclick: () => { const before = game.ev.rate; game.fillPress(); pickUp(null); toast(`${pct(game.ev.rate / before - 1)} ink a second`); save(); } }));
}
function draw() { drawTop(); drawTabs(); drawView(); drawMaker(); tickButtons(); }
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
  $('rack').querySelector('.slot')?.style.setProperty('--p', `${Math.min(100, (s().letterTimer / game.letterSeconds) * 100)}%`);
}

// ---- actions ----
function swap() { if (game.swap()) { typed = []; hinted = null; rackSeen = 0; click(220); drawMaker(); save(); } }
function askHint() {
  const c = game.openClues().find((o) => o.word === s().aim);
  if (c) { game.reveal(c.word); click(500); draw(); save(); return; }
  const h = game.hint();
  if (!h) return toast(s().rack.length < game.rackSize ? 'A letter is on its way' : 'Nothing common here. Swap is free.');
  typed = [];
  hinted = { w: h.w, shown: false };
  drawMaker();
}
function showHint() {
  const { w } = hinted;
  hinted = null;
  typed = [];
  for (const ch of w) typed.push(s().rack.findIndex((l, j) => l === ch && !typed.includes(j)));
  drawMaker();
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
      typed = []; hinted = null; picked = null; spots = []; tab = 'words'; rackSeen = 0;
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
    el('p', { textContent: 'Keyboard: type to spell, Enter to set the word, Escape to clear, Space to swap.' }),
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
  if (e.ctrlKey || e.metaKey || e.altKey || $('dialog').open || tab === 'press') return;
  if (/^[a-z]$/i.test(e.key)) typeLetter(e.key.toUpperCase());
  else if (e.key === 'Backspace') { typed.pop(); hinted = null; drawMaker(); } else if (e.key === 'Escape') clearTyped();
  else if (e.key === 'Enter' && typed.length) spell();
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
  if (did.dealt && tab !== 'press') drawMaker();
  if (did.helped) { payFloat(did.helped.paid, game.ev.info.get(did.helped.w).fits); if (tab === 'words') drawView(); }
  drawTop();
  tickButtons();
  if ((pulseIn -= dt) < 0 && tab === 'words') {
    pulseIn = 0.4;
    const chips = document.querySelectorAll('.chip');
    const c = chips[Math.floor(Math.random() * chips.length)];
    if (c) { c.classList.remove('new'); c.classList.add('pulse'); setTimeout(() => c.classList.remove('pulse'), 500); }
  }
  if ((saveIn -= dt) < 0) { saveIn = 5; save(); }
}
function welcomeBack(seconds) {
  const got = game.away(seconds);
  typed = [];
  draw();
  if (seconds > 120 && got > 1) dialog(el('h2', { textContent: 'While you were away' }), el('p', { textContent: `Your words made ${fmt(got)} ink.` }), el('div', { className: 'row' }, closeBtn('Carry on')));
  save();
}
addEventListener('visibilitychange', () => { if (document.hidden) save(); });
addEventListener('pagehide', save);

dress();
draw();
if (oldSave) toast('The rules changed, so this is a fresh start');
if (saved?.t) { const gone = (Date.now() - saved.t) / 1000; if (gone > 5) welcomeBack(gone); }
last = Date.now();
setInterval(frame, 100);
