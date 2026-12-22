// Themed worlds. Each has clues to solve, a generous list of words that fit, and one
// rule that makes its boards play differently. To add a world, add an entry here.
const list = (s) => s.trim().split(/\s+/).map((w) => w.toUpperCase());

export const WORLDS = {
  playground: {
    name: 'Playground', color: '#ffd54a',
    look: { bg: '#0e2f33', deep: '#09242a', lift: '#17434a', line: '#23555c', soft: '#a9c4c0' },
    rule: { name: 'Word chain', text: 'Start a word with the last letter of the word before it, and it pays double.' },
    clues: [
      ['SWING', 'It goes back and forth'],
      ['TAG', 'You’re it!'],
      ['SLIDE', 'Climb up, whoosh down'],
      ['LADDER', 'One rung at a time to the top'],
      ['SEESAW', 'When you go up, your friend goes down'],
      ['SANDBOX', 'Castles get built here, and it ends up in your shoes'],
      ['TUNNEL', 'Crawl in one end and out the other'],
      ['RECESS', 'The bell rings and everyone runs outside'],
    ],
    fits: list(`arm balance ball bar bars bark bat bell bench bike blanket bounce boy bubble bucket bully
      cartwheel castle catch chain chalk chant chase cheer child children circle clap climb clown count
      crawl dare dash dig dirt dive dodge doll dream drop dust fall fence field flip fort friend frisbee
      fun game giggle girl glide goal grass gravel hang helmet hide hill hop hoop hopscotch hula hut
      jacks jog juice jump jungle junior kick kid kids kite knee lap laugh lawn leap line lunch marble mat
      maze monkey mud mulch nap net noise paint pal park parent path picnic pirate play playmate pole pond pogo
      pretend prank puddle pull push race ramp ride ring roll rope round rubber run sand scab scooter scrape
      scream seat seek shade shoe shoelace shout shovel shriek silly sit skate skip slip snack soccer
      spin splash spring sprint squeal stick stomp stump sun sunny swap sway swoop teacher team teeter tetherball
      throw tire toddler toss totter toy trade tramp tree tricycle trike trip truce tug tumble turn twirl wall
      water whee wheel whistle win wood wrestle yard yell youth zip`),
  },
  kitchen: {
    name: 'Kitchen', color: '#ff9b6a',
    look: { bg: '#3b1a2b', deep: '#2b111f', lift: '#54283e', line: '#6b3852', soft: '#d3b3c0' },
    rule: { name: 'Simmer', text: 'All your ink slowly warms up, to three times as much after five minutes.' },
    clues: [
      ['OVEN', 'Set it to 350 and wait'],
      ['SPOON', 'Good for soup, bad for steak'],
      ['WHISK', 'It beats eggs, but nobody minds'],
      ['APRON', 'Wear it to keep your shirt clean'],
      ['KETTLE', 'It whistles when it’s ready'],
      ['FRIDGE', 'Its light goes off when you close the door. Probably'],
      ['RECIPE', 'Follow it step by step to dinner'],
      ['TOASTER', 'Bread goes down, then jumps back up'],
    ],
    fits: list(`aroma bacon bagel bake baker basil baste batter bean beat beef berry bin biscuit bite blend
      blender boil bottle bowl bread breakfast brew broil broth brown brunch bun burn burner butter cabinet
      cake can candy carrot carve casserole celery cereal cheese chef chicken chill chili chives chop clean
      clove cocoa coffee colander cook cooker cookie cool corn counter cream crisp crumb crust cup cupboard
      curry cut cutlery dice dine dinner dip dish dishes dough drain drawer drink dry eat egg fat feast fish
      flame flavor flip flour foil food fork freeze freezer fruit fry fryer garlic garnish gas ginger glass
      glaze grate grater gravy grease grill grind ham heat herb honey hot hungry ice jam jar jelly jug juice
      kale kitchen knead knife ladle lamb leek lemon lid lime lunch mash meal meat melt menu microwave milk
      mince mint mix mixer mitt mold muffin mug mustard napkin noodle nut oat oil olive omelet onion orange
      order pan pancake pantry pasta paste pastry pea peel peeler pepper pickle pie pinch pizza plate platter
      poach pork pot potato pour prep pudding rack raisin rice rinse roast roll rosemary sage salad salsa
      salt sauce saute scald scale scoop sear season serve shelf shrimp sieve sift simmer sink skillet
      slice smell smoke snack soap soup sour soy spatula spice spicy sponge sprinkle stale steak steam stew
      stir stool stove strain sugar supper sweet table tap taste tasty tea teapot thyme timer tin toast
      tomato tongs tray tureen vanilla vinegar waffle wash water wheat wine wok yeast yolk yogurt yum yummy zest`),
  },
  seaside: {
    name: 'Seaside', color: '#6fd6f5',
    look: { bg: '#102b54', deep: '#0a1f40', lift: '#1c3f73', line: '#2c558f', soft: '#afc4e2' },
    rule: { name: 'Deep water', text: 'Your rack holds two more letters, and words of six letters or more pay double.' },
    clues: [
      ['CRAB', 'Walks sideways and pinches'],
      ['GULL', 'It has its eye on your chips'],
      ['TIDE', 'Comes in and goes out, twice a day'],
      ['SHELL', 'Hold it to your ear to hear the waves'],
      ['TOWEL', 'It saves your spot on the sand'],
      ['ANCHOR', 'Heavy, so the boat stays put'],
      ['HARBOR', 'Where the boats sleep'],
      ['TREASURE', 'X marks the spot'],
    ],
    fits: list(`afloat algae aqua bait barge barnacle bay beach bikini bird blue boat bob bow bridge breeze briny
      bucket bubble buoy cabana cabin canoe cape captain cargo cast castle catch chest clam cliff coast cod cold
      compass cooler coral cove crew cruise current dam deck deep dinghy dive diver dock dolphin drift drown dune
      eel ebb ferry fin fish fisher fishing fleet flip float flood foam fog gale gill gold gulf haul helm hook
      horizon hot hull hut ice island isle jelly jetty kayak keel kelp knot lagoon lifeguard lighthouse lobster
      lotion map marina marine mast mate mermaid mist mussel naval navy net ocean oar octopus orca otter oyster
      paddle palm parasol pearl pebble pelican pier pinch pirate plank plankton pool port prawn raft rain ray reef
      relax rescue ripple rock rope row rudder sail sailboat sailor salmon salt salty sand sandal sandy
      sardine scuba sea seafood seagull seal seaside seaweed shade shallow shark ship shipwreck shore shovel shrimp
      shipmate sink skiff sky snorkel splash spray squid starfish stern storm sun sunburn sunhat sunny sunscreen
      sunset sunshine surf surfer swell swim swimmer swimsuit tan tanner tern tropical trout tug tuna turtle
      umbrella vacation vessel voyage wade walrus warm water wave wavy wet whale wharf wind windy wreck yacht`),
  },
};
export const WORLD_IDS = Object.keys(WORLDS);
export const WORLD_PRICES = [3, 8, 16, 30]; // lead for the first world you buy, the second, and so on

/** Endings that only look like endings: SANDY is fine, but BUNNY is not a kind of BUN. */
export const NOT_INFLECTED = new Set(list(`bunny bunnies bating baring bared barer funny funnier potter
  rower tuning corny mating matter matted patter rained panned buses canning canny cutter tinny tapper
  naps napped tager bayed capes caper capers mapped rayed rays netted oarer panning canner canners cans
  matting dining diner diners dined pants panties caped gases gassy gassed tins hammer hammy patty
  chesty cheesy rocker rocky seating seated peed codes coded coder coding fines finer fined fining
  shading shady army forty county brother corner corners battery barry barring
  bobby clover clovers finning ponder ponders trey poly hotty potty nappy mugger muggers batty planker tears waver bowed bower bowing castes`));
