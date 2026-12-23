// The first half of a world's name. Each adjective changes the rules, and its own
// words count as theme words too. `pages` multiplies what a board pays.
// Clearing a board (all its clues) with a `keepsRule` one makes its rule work everywhere.
import { INK, PAGES, cap } from './labels.js';

const list = (s) => s.trim().split(/\s+/).map((w) => w.toUpperCase());

export const ADJECTIVES = {
  echoing: { name: 'Echoing', tier: 1, pages: 1, keepsRule: true,
    rule: 'Start with the last word’s last letter: ×2',
    fits: list('again answer back bang boom bounce call cave cry drum echo loud murmur music noise note repeat reply ring roar shout song sound tone voice volume yell') },
  warm: { name: 'Warm', tier: 1, pages: 1, keepsRule: true,
    rule: `${cap(INK)} warms up to ×2 over 5 minutes`,
    fits: list('blanket cozy ember fire flame glow heat heater hearth hot mild mitten snug soft summer sun sunny sunshine sweat sweater tea toast toasty warm warmth wool') },
  deep: { name: 'Deep', tier: 1, pages: 1, keepsRule: true,
    rule: '+2 rack letters, and 6+ letters ×1.5',
    fits: list('abyss basement below bottom cave cellar dark deep depth dig dive down drop fathom hole hollow low mine pit plunge shaft sink trench tunnel under well') },
  frozen: { name: 'Frozen', tier: 1, pages: 1.2,
    rule: `Spell beside ice to thaw it for extra ${INK}`,
    fits: list('arctic blizzard chill cold crisp flake freeze frigid frost frosty frozen glacier hail ice iceberg icicle icy igloo mitten numb parka penguin polar scarf shiver skate ski sled sleet slip slush snow snowball snowman thaw winter') },
  giant: { name: 'Giant', tier: 1, pages: 1.2,
    rule: '6+ letters ×2, under 5 letters ×½',
    fits: list('big bulky colossal elephant enormous epic expand giant gigantic grand great grow heavy high huge immense jumbo large massive mega mighty monster mountain ogre stomp strong super tall titan tower towering vast whale wide') },
  windy: { name: 'Windy', tier: 2, pages: 1.4,
    rule: 'Redraw 4 times as fast, crafting costs more',
    fits: list('air billow blast blow blown blustery breeze breezy drift fan flag flap float flutter fly gale gust gusty howl hurricane kite pinwheel puff sail storm sway swirl tornado turbine twister whirl whistle whoosh wind windmill windy') },
  haunted: { name: 'Haunted', tier: 3, pages: 1.9,
    rule: 'Theme words ×2 more, but words fade until used again',
    fits: list('bat bone bones boo cobweb coffin crypt curse dark demon eerie fear fright ghost ghoul grave groan haunt howl monster moon mummy night phantom scare scary scream shadow shriek skeleton skull specter spider spirit spook spooky tomb undead vampire web werewolf witch zombie') },
  tiny: { name: 'Tiny', tier: 2, pages: 1.5,
    rule: 'Smaller board, under 5 letters ×2',
    fits: list('ant atom baby bead bit bite button crumb dot drop dwarf elf fairy flea germ gnat grain inch less little mini minor minute mite mouse nibble petite pinch pixie pocket seed shrink short sliver small speck sprout tiny toe wee') },
  tangled: { name: 'Tangled', tier: 3, pages: 1.9,
    rule: 'Crossings count double, words that cross nothing ×½',
    fits: list('braid bramble bush cable chain coil cord curl hair jungle knit knot knotted lace loop mat maze mesh mess messy net noodle rope snag snare snarl string tangle thicket thread tie trap twine twist vine weave web wire wrap yarn') },
  cursed: { name: 'Cursed', tier: 4, pages: 2.6,
    rule: 'Words with the cursed letter pay ¼',
    fits: list('bad bane blight charm cruel curse dagger danger dark doom dread evil fate fear foul gloom grim grudge hag harm hex idol jinx luck magic mummy omen pain peril plague poison potion rot ruin sin spell toad trouble unlucky vile warlock wicked witch woe wrath') },
  secret: { name: 'Secret', tier: 4, pages: 2.6,
    rule: `Only first letters to go on, but double ${PAGES} for solving`,
    fits: list('agent alias cipher clue code covert crypt cryptic decode detective disguise door encrypt hidden hide hint hush key lock map mask message mystery password private puzzle quiet riddle safe secret shadow silent sleuth sly sneak sneaky spy stealth trap unknown vault veil whisper') },
};
export const ADJ_IDS = Object.keys(ADJECTIVES);
