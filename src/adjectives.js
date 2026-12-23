// The first half of a world's name. Each adjective changes the rules, and its own
// words count as theme words too. `pages` multiplies what a board pays.
// Clearing a board (all its clues) with a `keepsRule` one makes its rule work everywhere.
// Those with `met` pay a word `times` as much when it does what they ask. `ask` puts that in
// words for right now. Both get the game's state; `met` also gets how many letters were crafted.
import { INK, PAGES } from './labels.js';

const list = (s) => s.trim().split(/\s+/).map((w) => w.toUpperCase());

const LUCKY = 'RLSTNDCMPHGB';
const luckyLetter = (s) => LUCKY[(s.board * 5 + Math.floor(s.spelt / 3) * 7) % LUCKY.length];
const REST = 45; // seconds
const HASTE = 10;
const since = (s) => s.clock - s.prevAt; // seconds since the last word
const HARDEST = 'W'; // little starts later in the alphabet than this

export const ADJECTIVES = {
  // Only for the first board of a new game, so there is one thing less to learn.
  plain: { name: '', tier: 0, pages: 1, rule: '', fits: [] },
  echoing: { name: 'Echoing', tier: 1, pages: 1, keepsRule: true,
    rule: 'Start with the last word’s last letter: ×2',
    fits: list('again answer back bang boom bounce call cave cry drum echo loud murmur music noise note repeat reply ring roar shout song sound tone voice volume yell') },
  warm: { name: 'Warm', tier: 1, pages: 1, keepsRule: true,
    rule: `Each word warms up your ${INK}, to ×1.5. It cools slowly`,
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
  lucky: { name: 'Lucky', tier: 1, pages: 1.1, times: 2,
    rule: 'Words with the lucky letter ×2',
    ask: (s) => `Use ${luckyLetter(s)}`,
    met: (s, w) => w.includes(luckyLetter(s)),
    fits: list('ace bet blessed bonus break card chance charm cherry clover coin dice draw fate fluke fortune gamble game gift gold happy horseshoe jackpot joker ladybug lottery lucky magic miracle penny prize rabbit rainbow roll seven star toss treasure win winner wish') },
  growing: { name: 'Growing', tier: 1, pages: 1.1, times: 2,
    rule: 'Longer than the last word: ×2',
    ask: (s) => (s.prev ? `${s.prev.length + 1}+ letters` : ''),
    met: (s, w) => !!s.prev && w.length > s.prev.length,
    fits: list('add age baby bean bigger bloom branch bud bulb child climb expand extend farm fatten feed garden gain grow grown growth height hill increase leaf plant puppy ripe rise root sapling seed shoot soar spread spring sprout stalk stem stretch swell tall tree vine water young') },
  windy: { name: 'Windy', tier: 2, pages: 1.4,
    rule: 'Redraw 4 times as fast, crafting costs more',
    fits: list('air billow blast blow blown blustery breeze breezy drift fan flag flap float flutter fly gale gust gusty howl hurricane kite pinwheel puff sail storm sway swirl tornado turbine twister whirl whistle whoosh wind windmill windy') },
  haunted: { name: 'Haunted', tier: 3, pages: 1.9,
    rule: 'Theme words ×2 more, but words fade until used again',
    fits: list('bat bone bones boo cobweb coffin crypt curse dark demon eerie fear fright ghost ghoul grave groan haunt howl monster moon mummy night phantom scare scary scream shadow shriek skeleton skull specter spider spirit spook spooky tomb undead vampire web werewolf witch zombie') },
  tiny: { name: 'Tiny', tier: 2, pages: 1.5,
    rule: 'Smaller board, under 5 letters ×2',
    fits: list('ant atom baby bead bit bite button crumb dot drop dwarf elf fairy flea germ gnat grain inch less little mini minor minute mite mouse nibble petite pinch pixie pocket seed shrink short sliver small speck sprout tiny toe wee') },
  sleepy: { name: 'Sleepy', tier: 2, pages: 1.3, times: 3,
    rule: `Rest ${REST} seconds between words: ×3`,
    ask: (s) => (since(s) < REST ? `Rest ${Math.ceil(REST - since(s))} s` : 'Rested! Spell'),
    met: (s) => since(s) >= REST,
    fits: list('bed bedtime blanket calm cozy cradle cuddle dawn doze dozy dream drowsy dusk hammock hush idle lazy lie lullaby mattress moon nap night nod pajamas pause peace pillow quiet quilt relax rest rug sheep sheet silent sleep sleepy slow slumber snooze snore snug soft still tired yawn') },
  hasty: { name: 'Hasty', tier: 2, pages: 1.4, times: 2,
    rule: `Within ${HASTE} seconds of the last word: ×2`,
    ask: (s) => (s.prev && since(s) < HASTE ? `Spell within ${Math.ceil(HASTE - since(s))} s` : 'Spell two in a hurry'),
    met: (s) => !!s.prev && since(s) < HASTE,
    fits: list('arrow bolt brisk bullet car charge chase clock dart dash deadline early fast flash flee fleet gallop hare haste hasty hurry jet late leap lightning minute panic pounce quick quicken race rapid rocket run rush scramble second skip snappy speed speedy sprint swift time urgent whip whoosh zip zoom') },
  curious: { name: 'Curious', tier: 2, pages: 1.4, times: 2,
    rule: 'Words you have never spelled before ×2',
    ask: () => 'Spell a word that’s new to you',
    met: (s, w) => !(w in s.lexicon),
    fits: list('ask cat clue curious dig discover doubt examine exotic explore find guess hunch inquire inspect learn look mystery new nosy odd peculiar peek peep poke probe pry puzzle query quest question quiz rare riddle search seek snoop strange study test unusual weird why wonder') },
  tidy: { name: 'Tidy', tier: 2, pages: 1.4, times: 2,
    rule: 'Later in the alphabet than the last word: ×2',
    ask: (s) => (!s.prev ? '' : s.prev[0] >= HARDEST ? 'Start over, then go up' : `Start after ${s.prev[0]}`),
    met: (s, w) => !!s.prev && w[0] > s.prev[0],
    fits: list('alphabet arrange basket bin box broom brush clean comb drawer dust file fold folder hanger iron label line list mop neat neaten order orderly place polish press rack row scrub shelf shine smart sort spotless stack straight sweep tidy tray trim vacuum wash wipe') },
  doubled: { name: 'Doubled', tier: 2, pages: 1.4, times: 2.5,
    rule: 'Words with a double letter ×2.5',
    ask: () => 'Use a double letter, like OO',
    met: (s, w) => /(.)\1/.test(w),
    fits: list('again bicycle both brace clone copy couple double duet duo echo encore even extra half match mate matching mirror pair pairs partner peer print reflect repeat replica rerun second shoes sibling socks tandem twice twin twins two') },
  golden: { name: 'Golden', tier: 3, pages: 1.8, times: 1.5,
    rule: 'Each crafted letter ×1.5, for up to 3',
    ask: () => 'Craft up to 3 letters, each',
    met: (s, w, crafted) => Math.min(3, crafted),
    fits: list('amber bar bee blonde brass bright bullion chain coin corn crown dawn flash gild gilt gleam glint glitter glow gold golden goldfish halo honey idol jewel king lemon lion medal mine nugget ore precious prize rich ring shine shiny sun sunrise sunset treasure trophy wealth wheat yellow') },
  poetic: { name: 'Poetic', tier: 3, pages: 1.9, times: 3,
    rule: 'End with the last word’s last two letters: ×3',
    ask: (s) => (s.prev ? `End with ${s.prev.slice(-2)}` : ''),
    met: (s, w) => !!s.prev && w !== s.prev && w.endsWith(s.prev.slice(-2)),
    fits: list('ballad bard beat beauty chant couplet daffodil dream epic haiku heart hymn image limerick line love lyric lyrical meter moon muse nature ode pen poem poet poetic poetry prose quill rhyme rhythm romance rose scroll sigh sing song sonnet sorrow soul stanza tear verse word') },
  tangled: { name: 'Tangled', tier: 3, pages: 1.9,
    rule: 'Crossings count double, words that cross nothing ×½',
    fits: list('braid bramble bush cable chain coil cord curl hair jungle knit knot knotted lace loop mat maze mesh mess messy net noodle rope snag snare snarl string tangle thicket thread tie trap twine twist vine weave web wire wrap yarn') },
  cursed: { name: 'Cursed', tier: 4, pages: 2.6,
    rule: 'Words with the cursed letter pay ¼',
    fits: list('bad bane blight charm cruel curse dagger danger dark doom dread evil fate fear foul gloom grim grudge hag harm hex idol jinx luck magic mummy omen pain peril plague poison potion rot ruin sin spell toad trouble unlucky vile warlock wicked witch woe wrath') },
  fickle: { name: 'Fickle', tier: 4, pages: 2.4, times: 2.5,
    rule: 'Share no letters with the last word: ×2.5',
    ask: (s) => (s.prev ? `Use none of ${[...new Set(s.prev)].sort().join(' ')}` : ''),
    met: (s, w) => !!s.prev && ![...w].some((l) => s.prev.includes(l)),
    fits: list('alter bored cat change chop couple crush differ drift drop fad fancy fashion fickle fling flip flirt flutter leave mood moody move new other pick quit random shift shifty spin stray swap swerve switch trend turn twist vary waver weather whim wind wobble') },
  secret: { name: 'Secret', tier: 4, pages: 2.6,
    rule: `Only first letters to go on, but double ${PAGES} for solving`,
    fits: list('agent alias cipher clue code covert crypt cryptic decode detective disguise door encrypt hidden hide hint hush key lock map mask message mystery password private puzzle quiet riddle safe secret shadow silent sleuth sly sneak sneaky spy stealth trap unknown vault veil whisper') },
};
/** The ones that worlds are drawn from. */
export const ADJ_IDS = Object.keys(ADJECTIVES).filter((id) => ADJECTIVES[id].tier);
/** How many times as much a word pays for doing what this adjective asks. */
export function bonusFor(state, w, crafted = 0) {
  const { met, times } = ADJECTIVES[state.adj];
  return met ? times ** Number(met(state, w, crafted)) : 1;
}
