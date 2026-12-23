// The one place the game teaches. A line shows only while its move is unused and would help now.
import { TUNING } from './engine.js';
import { isFamiliar } from './lexicon.js';
import { TAB, INK, PAGES, START_OVER } from './labels.js';
import { PLACES, ADJECTIVES, ADJ_IDS } from './worlds.js';

const SECONDS = 20; // how long a line stays before the next one gets a turn

/** A board word that one letter from the rack turns into another word, such as KING to WING. */
function stackable(game) {
  const { rack, words } = game.s;
  for (const w of Object.keys(words)) {
    if (w.length < 3 || !game.onBoard(w)) continue;
    for (let i = 0; i < w.length; i++) {
      for (const l of new Set(rack)) {
        const to = w.slice(0, i) + l + w.slice(i + 1);
        if (to === w || to in words || !isFamiliar(to)) continue;
        if (game.spots(to).some((p) => p.replaces.includes(w) && !p.missing.length)) return { l, w, to };
      }
    }
  }
  return null;
}

const HINTS = [
  { id: 'spell', text: () => 'Tap letters to spell a word' },
  { id: 'reuse', text: (g) => g.wordCount > 0 && 'Letters on the board can be used again' },
  { id: 'fits', text: (g) => g.wordCount > 1 && `${PLACES[g.s.place].name} words pay ×${TUNING.fits}` },
  { id: 'stack', text: (g) => { const t = g.wordCount > 2 && stackable(g); return t && `Put ${t.l} on ${t.w} to make ${t.to}`; } },
  { id: 'move', text: (g) => g.wordCount > 2 && 'Tap the board to move a word before you set it' },
  { id: 'craft', text: (g) => g.wordCount > 3 && g.s.ink > 3 * TUNING.craftBase && `Missing a letter? Craft it with ${INK}` },
  { id: 'clue', text: (g) => g.wordCount > 3 && `Solve one under ${TAB} for ${PAGES}` },
  { id: 'buy', text: (g) => Object.keys(g.s.up).some((id) => g.canBuy(id)) && 'You can afford an upgrade in the Workshop' },
  { id: 'swap', text: (g) => g.wordCount > 0 && g.s.swapWait <= 0 && 'Stuck? Redraw your letters, it’s free' },
  { id: 'shift', text: (g) => g.s.swapClicks >= 3 && 'Shift redraws too' }, // only counted on a wide screen
  { id: 'over', text: (g) => g.pagesNow() >= 60 && `${START_OVER} for ${PAGES} and a new world` },
  { id: 'tier', text: (g) => !g.s.last && g.s.pages >= g.tierPrice() && `You have the ${PAGES} to open harder worlds` },
  ...ADJ_IDS.map((adj) => ({ id: `rule-${adj}`, adj, once: adj !== 'echoing', text: (g) => (adj !== 'echoing' ? ADJECTIVES[adj].rule : g.s.prev && `Start with ${g.s.prev.at(-1)} for double ${INK}`) })),
];
export const HINT_IDS = HINTS.map((h) => h.id);

export class Hints {
  constructor(game) { this.game = game; this.at = -1; this.left = 0; this.line = ''; }
  open(h) {
    const { s } = this.game;
    return s.did[h.id] || (h.adj && h.adj !== s.adj) ? '' : h.text(this.game) || '';
  }
  /** The board changed: keep the same hint if it still holds, with its words up to date. */
  refresh() {
    const h = HINTS[this.at];
    this.line = h && this.line ? this.open(h) : '';
    if (!this.line) this.left = 0;
  }
  /** The line to show, or ''. It moves on after a while, or as soon as its move has been used. */
  tick(dt) {
    const { s } = this.game;
    this.left -= dt;
    const now = HINTS[this.at];
    if (this.left > 0 && !(now && s.did[now.id])) return this.line;
    if (now?.once && this.line) s.did[now.id] = 1;
    this.left = SECONDS;
    this.line = '';
    for (let n = 1; n <= HINTS.length; n++) {
      const i = (this.at + n) % HINTS.length;
      const line = this.open(HINTS[i]);
      if (line) { this.at = i; this.line = line; break; }
    }
    return this.line;
  }
}
