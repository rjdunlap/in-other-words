// The first mission: six moves, each learned by making it. It is a small game of its own, so the real one waits untouched.
import { Game, newState } from './game.js';
import { LETTER_POINTS, isFamiliar } from './lexicon.js';
import { PLACES } from './worlds.js';
import { INK, START_OVER } from './labels.js';

const PLACE = 'playground';
const RACK = 8;
const FILL = [...'TAEOSRLDNIHEAMU'];
const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const PATIENCE = 15; // seconds alone with a puzzle before its answer starts to glow

const SHORT = PLACES[PLACE].clues.map(([w]) => w).filter((w) => w.length <= 6);
const without = (w, l) => [...w.replace(l, '')];

/**
 * Each step has words to try, best first: { w, rack, avoid } with the letters to deal and the ones to hold back.
 * The first that would work on this board is the one suggested. Whatever the player spells counts if `met` says so.
 */
const STEPS = [
  { id: 'spell', met: () => true,
    * tries() { yield { w: 'KING', rack: [...'KING'] }; },
    text: ({ w }, keys) => (keys ? `Type ${w}, then Enter` : `Tap ${w}, then Set`) },
  { id: 'reuse', met: (r) => r.spot.kept.length > 0,
    * tries(g) {
      const board = new Set(Object.values(g.s.cells).map((c) => c.c));
      for (const w of ['TAG', ...SHORT]) for (const l of w) if (board.has(l)) yield { w, l, rack: without(w, l), avoid: [l] };
    },
    text: ({ w, l }) => `Now ${w}, with the ${l} on the board` },
  { id: 'stack', met: (r) => r.spot.stack > 0,
    * tries(g) {
      const all = [];
      for (const from of Object.keys(g.s.words)) {
        if (from.length < 3 || !g.onBoard(from)) continue;
        for (let i = 0; i < from.length; i++) for (const l of LETTERS) {
          const w = from.slice(0, i) + l + from.slice(i + 1);
          if (w !== from && isFamiliar(w)) all.push({ w, l, from, rack: [l], avoid: without(w, l) });
        }
      }
      yield* all.sort((a, b) => (b.w === 'WING') - (a.w === 'WING'));
    },
    text: ({ w, l, from }) => `Put ${l} on top of ${from} to make ${w}` },
  { id: 'clue', met: (r) => r.clues.length > 0, puzzle: true,
    * tries(g) {
      const near = Object.keys(g.s.words).filter((o) => o.length > 2 && g.onBoard(o));
      for (const w of SHORT) {
        const from = near.find((o) => w !== o && w.includes(o));
        if (from) yield { w, from, rack: [...w.replace(from, '')], avoid: [...from] };
      }
      for (const w of ['SLIDE', ...SHORT]) yield { w, rack: [...w] };
    },
    text: ({ from }) => `Say it in other words. ${from ? `${from} is close` : 'You have the letters'}` },
  { id: 'craft', met: (r) => r.spot.missing.length > 0,
    * tries() {
      for (const w of ['JUMP', 'HIDE', ...SHORT]) {
        const l = [...w].sort((a, b) => LETTER_POINTS[b] - LETTER_POINTS[a])[0];
        yield { w, l, rack: without(w, l), avoid: [l] };
      }
    },
    text: ({ w, l }, keys) => (keys ? `${w} needs a ${l}. Type it anyway and ${INK} pays for it` : `${w} needs a ${l}. Craft it with ${INK}`) },
];

export class Lesson extends Game {
  constructor(rng = Math.random) {
    super({ ...newState(), place: PLACE, adj: 'plain', clues: [], did: {} }, rng);
    this.done = {};
    this.keys = false; // whether there is a keyboard
    // Takes the place of the hints.
    const lesson = this;
    this.hints = { get line() { return lesson.line; }, tick: () => lesson.line, refresh() {} };
    this.next();
  }
  get count() { return STEPS.length + 1; }
  get at() { return this.step ? STEPS.indexOf(this.step) + 1 : this.count; }
  /** Every move made: only the page is left to turn. */
  get over() { return !this.step; }
  get line() { return this.step ? this.step.text(this.target, this.keys) : `${START_OVER} to start playing`; }
  unlocked() { return false; }

  /** On to the first move not made yet. One that this board has no word for is passed over. */
  next() {
    for (const step of STEPS) {
      if (this.done[step.id]) continue;
      this.step = step;
      this.since = this.s.clock;
      if (this.prepare()) return;
    }
    this.step = null;
    this.target = null;
    this.deal([], []);
  }
  /** Deals letters for a word that would make this step's move, whatever is on the board. */
  prepare() {
    const { s, step } = this;
    s.letterTimer = 0;
    for (const t of step.tries(this)) {
      if (t.w in s.words) continue;
      this.deal(t.rack, t.avoid || []);
      s.clues = step.id === 'clue' ? [t.w] : [];
      s.here = [];
      const r = this.check(t.w);
      if (!r.w || !step.met(r) || r.spot.missing.length > (step.id === 'craft' ? 1 : 0)) continue;
      if (!r.afford) s.ink = r.cost - r.paid;
      this.target = { ...t, spot: r.spot };
      return true;
    }
    s.clues = [];
    return false;
  }
  deal(letters, avoid) {
    const rack = [...letters];
    const fill = FILL.filter((l) => !avoid.includes(l) && !letters.includes(l));
    for (let i = 0; rack.length < RACK; i++) rack.push(fill[i % fill.length]);
    this.s.rack = rack;
    this.shuffle();
  }
  spell(...args) {
    const r = super.spell(...args);
    if (!r) return null;
    const { step } = this;
    for (const o of STEPS) if (o.met(r)) this.done[o.id] = 1;
    if (step && !this.done[step.id] && this.prepare()) return r;
    this.next();
    return r;
  }
  swap() { if (this.step) this.prepare(); else this.deal([], []); return true; }
  takeOff(w) { const off = super.takeOff(w); if (off && this.step && !this.prepare()) this.next(); return off; }
  takeHint() { return this.target ? this.target.w : this.hint()?.w || null; }

  /** What to touch next after `typed`: { rack }, { x, y }, { craft }, { set }, { turn }, or null when the player is trying something else. */
  pointer(typed) {
    if (!this.step) return { turn: true };
    const { w, spot } = this.target;
    if (this.step.puzzle && this.s.clock - this.since < PATIENCE) return null;
    if (!w.startsWith(typed)) return null;
    if (typed === w) return { set: true };
    const i = typed.length;
    if (spot.kept.includes(i)) return { x: spot.x + (spot.d ? 0 : i), y: spot.y + (spot.d ? i : 0) };
    return this.s.rack.includes(w[i]) ? { rack: w[i] } : { craft: w[i] };
  }
}
