// A world is an adjective plus a place, such as Frozen Kitchen. Places are written in
// themes/*.txt and built into themes.js; adjectives and their rules are in adjectives.js.
import themes from './themes.js';
import { ADJECTIVES, ADJ_IDS } from './adjectives.js';

const list = (s) => s.trim().split(/\s+/).map((w) => w.toUpperCase());

export const PLACES = Object.fromEntries(themes.map(([id, name, tier, hue, accent, clues, words]) => [id, {
  name, tier, hue, color: `hsl(${accent} 88% 70%)`, clues: clues.split('|').map((c) => [c.slice(0, c.indexOf(':')), c.slice(c.indexOf(':') + 1)]), fits: words.split(' '),
}]));
export const PLACE_IDS = Object.keys(PLACES);
export { ADJECTIVES, ADJ_IDS };

/**
 * Harder places pay more pages and ask for more: words shorter than `short` pay half, and
 * crafting costs more. Nothing is ever refused, only worth less. `price` opens the tier.
 */
export const TIERS = [null,
  { price: 0, pages: 1, short: 0, craft: 1 },
  { price: 120, pages: 1.4, short: 4, craft: 1 },
  { price: 500, pages: 2, short: 5, craft: 1.25 },
  { price: 1600, pages: 3, short: 5, craft: 1.6 },
  { price: 4400, pages: 4.5, short: 6, craft: 2 },
];
export const MAX_TIER = Math.max(...PLACE_IDS.map((id) => PLACES[id].tier), ...ADJ_IDS.map((id) => ADJECTIVES[id].tier));
export const BOARD_CLUES = 8;
export const STARS = [10, 20, 35]; // different theme words found for each star in the book

export const worldName = (w) => `${ADJECTIVES[w.adj].name} ${PLACES[w.place].name}`.trim();
export const worldPages = (w) => ADJECTIVES[w.adj].pages * TIERS[PLACES[w.place].tier].pages;
/** Screen colours for a place, all from its one hue. */
export function look(place) {
  const { hue } = PLACES[place];
  return { bg: `hsl(${hue} 52% 14%)`, deep: `hsl(${hue} 58% 9.5%)`, lift: `hsl(${hue} 40% 22%)`, line: `hsl(${hue} 34% 31%)`, soft: `hsl(${hue} 24% 74%)` };
}
/** Word lists by id. Places and adjectives share one set of names. */
export const themeWords = (id) => (ADJECTIVES[id] ? ADJECTIVES[id].fits : [...PLACES[id].fits, ...PLACES[id].clues.map((c) => c[0])]);

/** Endings that only look like endings: SANDY is fine, but BUNNY is not a kind of BUN. */
export const NOT_INFLECTED = new Set(list(`bunny bunnies bating baring bared barer funny funnier potter
  rower tuning corny mating matter matted patter rained panned buses canning canny cutter tinny tapper
  naps napped tager bayed capes caper capers mapped rayed rays netted oarer panning canner canners cans
  matting dining diner diners dined pants panties caped gases gassy gassed tins hammer hammy patty
  chesty cheesy rocker rocky seating seated peed codes coded coder coding fines finer fined fining
  shading shady army forty county brother corner corners battery barry barring
  bobby clover clovers finning ponder ponders trey poly hotty potty nappy mugger muggers batty planker tears waver bowed bower bowing castes`));
