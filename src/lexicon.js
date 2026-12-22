// What counts as a word, how strong it is, and which world it fits. No game state.
import { COMMON } from './words.js';
import { WORLDS, WORLD_IDS, NOT_INFLECTED } from './worlds.js';

export const LETTER_POINTS = {
  A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8, K: 5, L: 1, M: 3,
  N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1, U: 1, V: 4, W: 4, X: 8, Y: 4, Z: 10,
};

let dictionary = new Set();
export function setDictionary(text) { dictionary = new Set(text.split(' ')); }
export const isWord = (w) => dictionary.has(w);

const LENGTH_BONUS = [0, 0, 0.6, 1, 1.4, 2, 2.8, 3.8, 5, 6.5, 8];
/** Scrabble-style letter points times a bonus that climbs steeply with length. */
export function letterPower(word) {
  let sum = 0;
  for (const c of word) sum += LETTER_POINTS[c];
  return sum * LENGTH_BONUS[Math.min(word.length, LENGTH_BONUS.length - 1)];
}

// ---- worlds ----
const FITS = Object.fromEntries(WORLD_IDS.map((id) => [id, new Set([...WORLDS[id].fits, ...WORLDS[id].clues.map((c) => c[0])])]));
const cache = Object.fromEntries(WORLD_IDS.map((id) => [id, new Map()]));
/** The themed word this one is, or is a form of (SWINGS, SWINGING), or null if it does not fit. */
export function fits(world, word) {
  const known = cache[world];
  if (!known.has(word)) known.set(word, rootIn(FITS[world], word));
  return known.get(word);
}
const SUFFIXES = ['ING', 'ERS', 'ES', 'ED', 'ER', 'S', 'Y'];
function rootIn(roots, word) {
  if (roots.has(word)) return word;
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
  if (!known.size) for (const f of familiarWords()) known.add(f.w);
  return known.has(w) || (w.endsWith('S') && known.has(w.slice(0, -1))) || WORLD_IDS.some((id) => fits(id, w));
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
let familiar = null;
/** Words worth suggesting: everyday ones, plus every themed word. */
export function familiarWords() {
  familiar ||= [...new Set([...COMMON.map((w) => w.toUpperCase()), ...WORLD_IDS.flatMap((id) => [...FITS[id]])])]
    .map((w) => ({ w, power: letterPower(w), letters: count(w) }));
  return familiar;
}
