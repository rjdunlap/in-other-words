// What a word means and how strong it is. Pure functions, no game state.
import { VOCAB, NOT_INFLECTED } from './words.js';

export const LETTER_POINTS = {
  A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8, K: 5, L: 1, M: 3,
  N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1, U: 1, V: 4, W: 4, X: 8, Y: 4, Z: 10,
};

const ROOT_FAMILY = new Map();
for (const [family, words] of Object.entries(VOCAB)) {
  for (const w of words) ROOT_FAMILY.set(w.toUpperCase(), family);
}
const SKIP = new Set([...NOT_INFLECTED].map((w) => w.toUpperCase()));
const SUFFIXES = ['ING', 'ERS', 'ES', 'ED', 'ER', 'S', 'Y'];

let dictionary = new Set();
export function setDictionary(text) { dictionary = new Set(text.split(' ')); }
export function isWord(w) { return dictionary.has(w); }

const metaCache = new Map();
/** { root, family } for any word. Unknown meanings are 'plain' with the word as its own root. */
export function meaning(word) {
  let m = metaCache.get(word);
  if (!m) { m = findMeaning(word); metaCache.set(word, m); }
  return m;
}
function findMeaning(word) {
  if (ROOT_FAMILY.has(word)) return { root: word, family: ROOT_FAMILY.get(word) };
  if (!SKIP.has(word)) {
    // Longest root wins, so FIRED comes from FIRE and not from FIR.
    let best = '';
    for (const suf of SUFFIXES) {
      if (!word.endsWith(suf)) continue;
      for (const t of possibleRoots(word.slice(0, -suf.length), suf)) {
        if (t.length > best.length && t.length >= 3 && ROOT_FAMILY.has(t)) best = t;
      }
    }
    if (best) return { root: best, family: ROOT_FAMILY.get(best) };
  }
  return { root: word, family: 'plain' };
}

const SHORT_VOWEL = /^[^AEIOU]*[AEIOU][BDGKLMNPRTVZ]$/; // STAR, LOG: these double before -ED
function possibleRoots(stem, suf) {
  if (suf === 'S') return [stem];
  if (suf === 'ES') return [/(S|X|Z|CH|SH|O)$/.test(stem) ? stem : '', stem.endsWith('I') ? stem.slice(0, -1) + 'Y' : ''];
  const out = [stem + 'E'];
  if (!SHORT_VOWEL.test(stem)) out.push(stem);
  if (stem.at(-1) === stem.at(-2)) out.push(stem.slice(0, -1));
  if (stem.endsWith('I')) out.push(stem.slice(0, -1) + 'Y');
  return out;
}

/** Scrabble-style letter points, with a bonus for length. */
export function letterPower(word) {
  let sum = 0;
  for (const c of word) sum += LETTER_POINTS[c];
  return sum * (1 + 0.15 * Math.max(0, word.length - 3));
}

let meaningful = null;
/** Every dictionary word that has a family other than plain. Used for hints and letter luck. */
export function meaningfulWords() {
  if (!meaningful || !meaningful.length) {
    meaningful = [...dictionary].filter((w) => meaning(w).family !== 'plain')
      .map((w) => ({ w, family: meaning(w).family, base: ROOT_FAMILY.has(w) }));
  }
  return meaningful;
}
