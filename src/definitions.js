// What words mean. The files are large, so each letter's is loaded the first time it is needed.
const files = {};
const file = (letter) => (files[letter] ||= import(`../definitions/${letter}.js`)
  .then((m) => new Map(m.default.split('\n').map((l) => l.split('\t'))))
  .catch(() => { delete files[letter]; return new Map(); })); // offline, perhaps: try again next time

/** { root, meanings }, or null for a word without any. The root is set when the word is a form of it, as SWINGS is of SWING. */
export async function define(w) {
  const text = (await file(w[0])).get(w);
  if (!text) return null;
  if (text[0] !== '=') return { root: null, meanings: text.split('|') };
  const root = text.slice(1);
  const of = (await file(root[0])).get(root);
  return of ? { root, meanings: of.split('|') } : null;
}
