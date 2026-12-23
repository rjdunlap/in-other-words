// What counts as a word, how strong it is, and which world it fits. No game state.
import { COMMON } from './words.js';
import { PLACE_IDS, ADJ_IDS, themeWords, NOT_INFLECTED } from './worlds.js';

export const LETTER_POINTS = {
  A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8, K: 5, L: 1, M: 3,
  N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1, U: 1, V: 4, W: 4, X: 8, Y: 4, Z: 10,
};

let dictionary = new Set();
export function setDictionary(text) { dictionary = new Set(text.split(' ')); }
export const isWord = (w) => dictionary.has(w);

const LENGTH_BONUS = [0, 0, 6, 10, 14, 20, 28, 38, 50, 65, 80];
/** Scrabble-style letter points times a bonus that climbs steeply with length. */
export function letterPower(word) {
  let sum = 0;
  for (const c of word) sum += LETTER_POINTS[c];
  return sum * LENGTH_BONUS[Math.min(word.length, LENGTH_BONUS.length - 1)];
}

// ---- themes ----
const themes = {}; // built when first needed: { words: Set, cache: Map }
const theme = (id) => (themes[id] ||= { words: new Set(themeWords(id)), cache: new Map() });
/** The word on a theme's list that this one is, or is a form of (SWINGS, SWINGING), or null. */
export function fits(id, word) {
  const { words, cache } = theme(id);
  if (!cache.has(word)) cache.set(word, rootIn(words, word));
  return cache.get(word);
}
/** Which halves of a world's name a word fits: its place, its adjective, both or neither. */
export const fitting = (world, word) => [world.place, world.adj].filter((id) => fits(id, word));
/** Does a word fit this world, by its place or its adjective? */
export const themed = (world, word) => fits(world.place, word) || fits(world.adj, word);
const SUFFIXES = ['ING', 'ERS', 'ES', 'ED', 'ER', 'S', 'Y'];
// Take the S off these and they mean something else.
const NOT_SINGULAR = new Set('LEAVE CUSTOM MAR SPECIE PANT CLOTHE NEW BAS ARE MUS IDE TENS SUMMON SHORT LENSE CRAP BLUE FINE RAMS'.split(' '));
/** Is the second word the first with S or ES on the end (WING and WINGS)? */
export const isPlural = (one, many) => !NOT_SINGULAR.has(one)
  && (many === `${one}S` ? !many.endsWith('SS') : many === `${one}ES` && /(S|X|Z|CH|SH)$/.test(one));
function rootIn(roots, word) {
  if (roots.has(word)) return word;
  const many = [`${word}S`, `${word}ES`].find((m) => roots.has(m) && isPlural(word, m));
  if (many) return many;
  if (NOT_INFLECTED.has(word)) return null;
  let best = null; // the longest root wins, so TIRED comes from TIRE and not from TIR
  for (const suf of SUFFIXES) {
    if (!word.endsWith(suf)) continue;
    for (const t of possibleRoots(word.slice(0, -suf.length), suf)) {
      if (t.length >= 3 && t.length > (best?.length || 0) && roots.has(t)) best = t;
    }
  }
  return best;
}
const SHORT_VOWEL = /^[^AEIOU]*[AEIOU][BDGKLMNPRTVZ]$/; // SWIM, HOP: these double before -ED
function possibleRoots(stem, suf) {
  if (suf === 'S') return [stem];
  if (suf === 'ES') return [/(S|X|Z|CH|SH|O)$/.test(stem) ? stem : '', stem.endsWith('I') ? stem.slice(0, -1) + 'Y' : ''];
  const out = [stem + 'E'];
  if (!SHORT_VOWEL.test(stem)) out.push(stem);
  if (stem.at(-1) === stem.at(-2)) out.push(stem.slice(0, -1));
  if (stem.endsWith('I')) out.push(stem.slice(0, -1) + 'Y');
  return out;
}

// ---- racks ----
const known = new Set();
/** Would most players recognise this word? Good enough to choose between spots. */
export function isFamiliar(w) {
  if (!known.size) for (const f of [...COMMON.map((c) => c.toUpperCase()), ...[...PLACE_IDS, ...ADJ_IDS].flatMap(themeWords)]) known.add(f);
  return known.has(w) || (w.endsWith('S') && known.has(w.slice(0, -1)));
}
export function count(letters) {
  const m = {};
  for (const l of letters) m[l] = (m[l] || 0) + 1;
  return m;
}
/** The letters of a word (as counts) that a rack (as counts) cannot supply. */
export function lacking(letters, rack) {
  const out = [];
  for (const l in letters) for (let i = rack[l] || 0; i < letters[l]; i++) out.push(l);
  return out;
}
const familiar = {};
/** Words worth suggesting in a world: everyday ones, plus those that fit it. */
export function familiarWords({ place, adj }) {
  return (familiar[`${adj} ${place}`] ||= [...new Set([...COMMON.map((w) => w.toUpperCase()), ...themeWords(place), ...themeWords(adj)])]
    .map((w) => ({ w, power: letterPower(w), letters: count(w) })));
}
