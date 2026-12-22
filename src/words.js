// The hand-tuned vocabulary. Every word here has exactly one family.
// Inflections (TREES, BURNER, INKY...) inherit from their root in lexicon.js.
export const FAMILIES = {
  wood: { name: 'Wood', icon: '▲', color: '#9ccc65', does: 'gathers wood' },
  fire: { name: 'Fire', icon: '✹', color: '#ff8a5c', does: 'burns wood into char' },
  ink: { name: 'Ink', icon: '✒', color: '#b9a2ff', does: 'turns char into ink' },
  boost: { name: 'Boost', icon: '»', color: '#ffd54a', does: 'strengthens the words it crosses' },
  water: { name: 'Water', icon: '≈', color: '#5cc8f2', does: 'makes the words it crosses grow over time' },
  light: { name: 'Light', icon: '☼', color: '#fff3c4', does: 'brings letters faster' },
  plain: { name: 'Plain', icon: '·', color: '#a9b8b6', does: 'connects, with a small bonus to the words it crosses' },
};

const list = (s) => s.trim().split(/\s+/);

export const VOCAB = {
  wood: list(`ash aspen axe axle bark barn beam beech birch board bough box branch bush cabin
    cart cedar chop clearing copse crate cut cypress door elm fell fence fir firewood forest
    grove hatchet hedge hew hickory hut jungle larch leaf limb log lumber mahogany maple mill
    oak orchard palm pine plank pole poplar post root saw sawmill sequoia shed shrub splinter
    spruce stake stem stick stump teak thicket timber tree trunk twig willow wood woodland yew`),
  fire: list(`arson bake blaze boil bonfire brand brazier broil burn campfire candle char charcoal
    chimney coal coke combust cook ember fever fire flame flare forge fry fuel fume furnace grill
    hearth heat hell hot ignite incinerate inferno kiln kindle lava lit magma match molten oven
    pyre roast scald scorch sear singe sizzle smelt smoke smolder smoulder stove tinder toast
    torch volcano warm`),
  ink: list(`author bard blot book chapter comic copy dictionary draft draw edit editor essay
    fable folio gazette grind ink journal language legend letter lexicon library lore lyric
    magazine memo mortar myth note novel page paint paper parchment pen pencil pestle poem poet
    press print prose pulp quill quote rhyme saga scribble scribe script scroll sign sketch
    sonnet spell stamp story syntax tale text tome type verse word write writer`),
  boost: list(`big bold boost brave colossal double engine enormous epic extra fast fleet giant
    grand great haste hasty huge hurry jet jumbo keen large major massive max mega mighty might more
    motor muscle power quick race rapid rush sharp speed sprint strong super swift titan turbo vast
    vigor zip zoom`),
  water: list(`aqua bath bay brook canal creek current dam dew drip drizzle drop eddy ferry flood
    flow foam fountain geyser gulf ice inlet lagoon lake marsh mist moat ocean pond pool puddle
    rain reef river sail sea shower sleet snow splash spring steam storm stream surf swamp swim
    tide torrent water wave well wet`),
  light: list(`aura aurora beacon bright comet cosmos dawn day flash galaxy gleam glint glitter
    glow halo lamp lantern laser light lighthouse lucid lunar moon neon noon nova orb prism
    radiant ray shine solar spark sparkle star sun sunbeam sunlight sunny sunrise sunset twinkle`),
};

// Words whose suffix is a coincidence: LATHER is not a kind of LATHE.
export const NOT_INFLECTED = new Set(list(`mister misters fasted fasting fasts flower flowers
  singer singers sings singing liter liters litter litters brandy kindly hotty tidy ponder ponders
  crater craters limber limbers penny copper lather glower glowers pager pagers holly daily
  copses showy booty pinier filly bowery hellers palmer palmers belly`));
