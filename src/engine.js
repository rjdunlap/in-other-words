// Turns the words on the board into production rates. Pure functions, so the
// same code runs the game, the "what will this do" preview and the simulator.
import { buildGrid, findLinks } from './board.js';
import { meaning, letterPower } from './lexicon.js';

export const TUNING = {
  rate: 0.06, // units per second per point of power
  feedLink: 0.5, // wood x fire, fire x ink
  boostPerPower: 0.06,
  plainPerPower: 0.015,
  growthPerPower: 0.0006, // per second, per point of a water word
  growthCap: 1, // each water link can add at most +100%
  lightPerPower: 0.04,
  repeat: 0.5, // each earlier word from the same root halves this one
  grown: 0.5, // per shorter word it grew from
  tool: 1.3, // per level of a family's tool
  newWord: 0.02, // per meaningful word ever spelled
  newPlainWord: 0.005,
};
const FEEDS = new Set(['wood fire', 'fire wood', 'fire ink', 'ink fire']);

export const ROOTS = {
  RE: { label: 'RE-', text: 'Words starting with RE give their letters back.', test: (w) => /^RE./.test(w) },
  ER: { label: '-ER', text: 'Words ending in ER are twice as strong.', test: (w) => /..ER$/.test(w) },
  ING: { label: '-ING', text: 'Words ending in ING are three times as strong.', test: (w) => /..ING$/.test(w) },
  S: { label: '-S', text: 'Plurals never count as repeats, and are 50% stronger.', test: (w) => /[^S]S$/.test(w) },
  UN: { label: 'UN-', text: 'Any word starting with UN is a Boost, at double strength.', test: (w) => /^UN./.test(w) },
};
export const hasRoot = (state, id, w) => state.roots.includes(id) && ROOTS[id].test(w);

export function familyOf(state, w) {
  return hasRoot(state, 'UN', w) ? 'boost' : meaning(w).family;
}
export function lexiconBonus(state) {
  let b = 0;
  for (const w in state.lexicon) b += state.lexicon[w] === 'plain' ? TUNING.newPlainWord : TUNING.newWord;
  return b;
}

/** Everything about every word: its strength, why, and what it produces. */
export function evaluate(state, words = state.words) {
  const links = findLinks(buildGrid(words));
  const info = new Map();
  const roots = {};
  for (const word of words) {
    const m = meaning(word.w);
    const family = familyOf(state, word.w);
    const notes = [];
    let base = letterPower(word.w);
    if (hasRoot(state, 'ER', word.w)) { base *= 2; notes.push('-ER root ×2'); }
    if (hasRoot(state, 'ING', word.w)) { base *= 3; notes.push('-ING root ×3'); }
    if (hasRoot(state, 'UN', word.w)) { base *= 2; notes.push('UN- root ×2'); }
    const plural = hasRoot(state, 'S', word.w);
    if (plural) { base *= 1.5; notes.push('-S root ×1.5'); }
    if (word.grown) { base *= 1 + TUNING.grown * word.grown; notes.push(`grew from a shorter word +${50 * word.grown}%`); }
    const earlier = roots[m.root] || 0;
    if (earlier && !plural) { base *= TUNING.repeat ** earlier; notes.push(`repeats the root ${m.root}, so weaker`); }
    roots[m.root] = earlier + 1;
    info.set(word.id, { word, family, root: m.root, base, bonus: 0, notes, links: [] });
  }
  for (const [a, b] of links) { info.get(a).links.push(b); info.get(b).links.push(a); }

  const addBonuses = (it, from) => {
    for (const id of it.links) {
      const o = info.get(id);
      if (!from(o)) continue;
      let v = 0;
      if (o.family === 'boost') v = o.power * TUNING.boostPerPower;
      else if (o.family === 'plain') v = o.base * TUNING.plainPerPower;
      else if (FEEDS.has(it.family + ' ' + o.family)) v = TUNING.feedLink;
      if (v) { it.bonus += v; it.notes.push(`${o.word.w} +${Math.round(v * 100)}%`); }
    }
    if (it.word.growth) { it.bonus += it.word.growth; it.notes.push(`watered +${Math.round(it.word.growth * 100)}%`); }
    it.power = it.base * (1 + it.bonus);
  };
  // Boosts settle first (using only each other's base strength), then everyone else uses them.
  for (const it of info.values()) it.power = it.base;
  const boosts = [...info.values()].filter((i) => i.family === 'boost');
  const settled = boosts.map((it) => { const c = { ...it, notes: it.notes }; addBonuses(c, () => true); return c.power; });
  boosts.forEach((it, i) => { it.power = settled[i]; });
  for (const it of info.values()) if (it.family !== 'boost') addBonuses(it, () => true);

  const all = 1 + lexiconBonus(state);
  const rate = { wood: 0, fire: 0, ink: 0, light: 0 };
  for (const it of info.values()) {
    if (it.family === 'wood' || it.family === 'fire' || it.family === 'ink') {
      it.rate = it.power * TUNING.rate * TUNING.tool ** (state.up[it.family] || 0) * all;
      rate[it.family] += it.rate;
    } else if (it.family === 'light') {
      it.rate = it.power * TUNING.lightPerPower;
      rate.light += it.rate;
    }
  }
  // What actually reaches the end of the chain once stockpiles run out.
  const burn = state.hold.wood ? 0 : Math.min(rate.wood, rate.fire);
  const flow = { wood: rate.wood, char: burn, ink: state.hold.char ? 0 : Math.min(burn, rate.ink) };
  return { info, rate, flow, capacity: Math.min(rate.wood, rate.fire, rate.ink) };
}

/** The stage holding the chain back. */
export function bottleneck(rate) {
  return ['wood', 'fire', 'ink'].reduce((a, b) => (rate[b] < rate[a] - 1e-9 ? b : a));
}

/** Water words slowly raise the growth of whatever they cross. */
export function growWords(ev, dt) {
  let changed = false;
  for (const it of ev.info.values()) {
    const cap = it.links.filter((id) => ev.info.get(id).family === 'water').length * TUNING.growthCap;
    if (!cap || it.family === 'water') continue;
    const now = it.word.growth || 0;
    if (now >= cap) continue;
    let gain = 0;
    for (const id of it.links) { const o = ev.info.get(id); if (o.family === 'water') gain += o.power * TUNING.growthPerPower * dt; }
    it.word.growth = Math.min(cap, now + gain);
    changed = true;
  }
  return changed;
}
