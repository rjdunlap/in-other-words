// Plays the game with a simple bot, to check pacing. Usage: node tools/simulate.js [seconds per word] [runs]
import dictionary from '../src/dictionary.js';
import { setDictionary } from '../src/lexicon.js';
import { Game, GOALS, UPGRADES } from '../src/game.js';

setDictionary(dictionary);
const think = Number(process.argv[2] || 15);
const runs = Number(process.argv[3] || 3);
function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }

for (let run = 1; run <= runs; run++) {
  const g = new Game(null, rng(run * 977));
  const log = [];
  const at = () => `${Math.floor(g.s.played / 60)}:${String(Math.floor(g.s.played % 60)).padStart(2, '0')}`;
  let nextWord = think;
  let redraws = 0;
  while (g.s.played < 45 * 60 && g.s.volume === 1) {
    g.tick(0.5);
    const from = g.s.goal;
    if (g.advanceGoals()) for (let i = from; i < g.s.goal; i++) log.push(`${at()} ${GOALS[i].text.slice(0, 34)}`);
    g.s.hold.wood = g.s.goal === 5 && g.s.up.land === 0;
    for (const id of Object.keys(UPGRADES)) if (g.s.goal >= UPGRADES[id].after) g.buy(id);
    if (g.s.played >= nextWord) {
      nextWord = g.s.played + think;
      let h = g.hint();
      if (!h && g.s.res.ink >= g.redrawCost()) { g.redraw(); redraws++; h = g.hint(); }
      if (h) {
        const plays = g.findPlays(h.w).options;
        g.place(plays[0]);
      }
    }
    if (g.canPublish()) { const words = g.s.words.map((w) => w.w).join(' '); log.push(`${at()} PUBLISH with ${g.s.words.length} words, radius ${g.radius}: ${words}`); g.advanceGoals(); g.publish('ER'); }
  }
  console.log(`--- run ${run}, redraws ${redraws}\n` + log.join('\n'));
}
