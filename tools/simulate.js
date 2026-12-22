// Plays five boards of six minutes each with simple bots, to check pacing and that nobody gets stuck.
// Usage: node tools/simulate.js [seconds per word] [runs] [minutes per board]
import dictionary from '../src/dictionary.js';
import { setDictionary } from '../src/lexicon.js';
import { WORLD_IDS } from '../src/worlds.js';
import { Game, UPGRADES, FOUNDRY, newState } from '../src/game.js';

setDictionary(dictionary);
const think = Number(process.argv[2] || 12);
const runs = Number(process.argv[3] || 3);
const minutes = Number(process.argv[4] || 6);
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };

// casual: three- and four-letter words, never looks for a kind, never uses the press. keen: takes the best word.
// solver: aims at clues and solves one after a few tries.
for (const style of ['casual', 'keen', 'solver']) {
  for (let run = 1; run <= runs; run++) {
    const g = new Game({ ...newState(), rack: run % 2 ? [...'TAREXEOS'] : [...'VVWJQXKZ'] }, rng(run * 977));
    const boards = [];
    let next = think;
    let idle = 0;
    let longestIdle = 0;
    let swaps = 0;
    let start = 0;
    while (boards.length < 10) {
      if (g.s.played - start >= minutes * 60) {
        boards.push(`${Math.round(g.s.made)} ink (${g.ev.rate.toFixed(0)}/s, ${g.wordCount} words) +${g.leadNow().toFixed(1)} lead, ${g.s.world} ${g.s.solvedNow} clues`);
        g.startOver();
        // Buys one upgrade, then a world if it can, then whatever is left.
        g.forge('keep');
        for (const w of WORLD_IDS) g.buyWorld(w);
        const bank = g.s.lead.toFixed(1);
        boards.push(`   then ${g.s.worlds.length} worlds, ${bank} lead for upgrades`);
        g.goTo(g.s.worlds.find((w) => g.solvedIn(w) < 8) || g.s.world);
        for (const id of ['keep', 'memory', 'rack', 'S', 'ER', 'draws', ...Object.keys(FOUNDRY)]) g.forge(id);
        start = g.s.played;
        next = start + think;
      }
      g.tick(0.5);
      for (const id of Object.keys(UPGRADES)) g.buy(id);
      idle += 0.5;
      if (g.s.played < next) continue;
      let options = g.spellable();
      if (style === 'casual') options = options.filter((o) => o.w.length <= 4);
      g.s.aim = g.aim?.word || null;
      const solve = style === 'solver' && g.s.aim && g.check(g.s.aim).afford && g.rng() < 0.3 ? g.s.aim : null;
      const w = solve || (style !== 'casual' ? g.hint()?.w : options[Math.floor(g.rng() * options.length)]?.w);
      if (w) {
        g.spell(w);
        longestIdle = Math.max(longestIdle, idle);
        idle = 0;
        next = g.s.played + think;
      } else if (g.swap()) swaps++;
    }
    console.log([`${style} ${run}: longest gap ${longestIdle}s, ${swaps} swaps`, ...boards].join('\n   '));
  }
}
