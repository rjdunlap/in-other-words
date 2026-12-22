// Reads and checks the theme files. Used by tools/build.mjs and the tests.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'themes');
export const LIMITS = { clues: 12, words: 60, wordLetters: 9, clueText: 62, overlap: 0.6, tiers: 5 };

export function readThemes() {
  const themes = [];
  for (const file of fs.readdirSync(DIR).filter((f) => /^\d.*\.txt$/.test(f)).sort()) {
    let theme = null;
    fs.readFileSync(path.join(DIR, file), 'utf8').split('\n').forEach((line, n) => {
      if (!line.trim()) return;
      const head = line.match(/^# (.+?) \| (\d) \| (\d+) (\d+)$/);
      const clue = line.match(/^([A-Z]+): (.+)$/);
      if (head) themes.push(theme = { id: head[1].toLowerCase().replace(/[^a-z]+/g, '-'), name: head[1], tier: +head[2], hue: +head[3], accent: +head[4], clues: [], words: [] });
      else if (!theme || (!clue && !/^[a-z ]+$/.test(line))) throw new Error(`${file}:${n + 1} is not a heading, a clue or a line of words: ${line}`);
      else if (clue) theme.clues.push([clue[1], clue[2].trim().replaceAll("'", '’')]);
      else theme.words.push(...line.trim().split(/\s+/).map((w) => w.toUpperCase()));
    });
  }
  return themes;
}
export const extraWords = () => fs.readFileSync(path.join(DIR, 'extra.txt'), 'utf8').split(/\s+/).filter(Boolean).map((w) => w.toUpperCase());

/** Everything wrong with the themes, as readable lines. `isWord` knows the dictionary. */
export function problems(themes, isWord, otherIds = []) {
  const out = [];
  const ids = new Set(otherIds);
  const texts = new Map();
  const missing = new Map();
  for (const t of themes) {
    const say = (m) => out.push(`${t.name}: ${m}`);
    if (ids.has(t.id)) say('the name is already taken');
    ids.add(t.id);
    if (t.tier < 1 || t.tier > LIMITS.tiers) say(`tier ${t.tier}`);
    if (t.clues.length < LIMITS.clues) say(`only ${t.clues.length} clues`);
    if (t.words.length < LIMITS.words) say(`only ${t.words.length} words`);
    const answers = new Set();
    for (const [a, text] of t.clues) {
      if (a.length < 3 || a.length > 8) say(`${a} has ${a.length} letters`);
      if (answers.has(a)) say(`two clues for ${a}`);
      answers.add(a);
      if (new RegExp(`\\b${a}`, 'i').test(text)) say(`the clue for ${a} gives it away`);
      if (text.length > LIMITS.clueText) say(`the clue for ${a} is ${text.length} characters long`);
      const key = text.toLowerCase();
      if (texts.has(key)) say(`the clue for ${a} is also used in ${texts.get(key)}`);
      texts.set(key, t.name);
    }
    const seen = new Set(answers);
    for (const w of t.words) {
      if (seen.has(w)) say(`${w} is listed twice`);
      seen.add(w);
      if (w.length > LIMITS.wordLetters) say(`${w} is too long`);
    }
    for (const w of seen) if (!isWord(w)) missing.set(w, t.name);
    t.all = seen;
  }
  if (missing.size) out.push(`not in the dictionary (fix, or add to extra.txt): ${[...missing].map(([w, n]) => `${w} (${n})`).join(', ')}`);
  themes.forEach((a, i) => themes.slice(i + 1).forEach((b) => {
    const small = a.all.size < b.all.size ? a.all : b.all;
    const large = small === a.all ? b.all : a.all;
    const shared = [...small].filter((w) => large.has(w)).length / small.size;
    if (shared > LIMITS.overlap) out.push(`${a.name} and ${b.name} share ${Math.round(shared * 100)}% of their words`);
  }));
  return out;
}
