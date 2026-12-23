// Decides what each word means and writes definitions/*.js, one file per first letter, from WordNet 3.1
// and tools/definitions.txt. Used by tools/build.mjs: a word without a meaning is not in the game.
// Each line is WORD<tab>meaning, or two meanings with a | between, or WORD<tab>=BASE for a form of another word.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ROOT } from './themes.mjs';

const require = createRequire(path.join(process.cwd(), 'x.js'));
const DICT = require('wordnet-db').path;

// Small words that WordNet only knows as something else, such as AN for a nursing degree.
const SKIP = new Set(`a an the and or but nor if of to in on at by as is it its he she we me us my our you your his her hers him they them
their this that these those who whom whose what which with from for into onto than then so do does did be am are was were been has had have
shall should would could must may might can will wo ye thee thou thy hi oh ah eh um uh hey hm er ma pa de la el en et al ex id em ha ho lo mu nu pi xi op`.trim().split(/\s+/));
const CRUDE = new RegExp(`\\b(${[
  'offensive', 'slurs?', 'vulgar', 'obscen\\w+', 'derogat\\w+', 'disparag\\w+', 'insulting', 'contempt(?:uous|ible)\\w*', '(?<!either |own |opposite |female |male )sex', 'sexual\\w*', 'copulat\\w+', 'genitals?', 'genitalia',
  'penis', 'vagina\\w*', 'vulva', 'scrotum', 'testic\\w+', 'testis', 'prostitut\\w*', 'brothel', 'excrement', 'feces', 'faeces', 'fecal', 'defecat\\w+', 'urin\\w+', 'intercourse',
  'masturbat\\w+', 'orgasm\\w*', 'ejaculat\\w+', 'semen', 'erotic\\w*', 'homosexual\\w*', 'lesbian', 'rape', 'rapist', 'incest', 'Negro\\w*', 'Nazis?', 'suicide', 'buttocks', 'anus', 'rectum', 'whore', 'promiscuous',
  'mentally retarded', 'idiot', 'nipple', 'pubic', 'lewd', 'lust\\w*', 'seduc\\w+', 'Black person', 'Jew', 'illegitimate',
].join('|')})\\b`, 'i');
// Meanings WordNet marks as slurs, insults or dirty words in general.
const CRUDE_TOPICS = new Set(['06731706', '07139048', '06730109', '06301181']);

// Slurs that WordNet lacks, or does not mark.
const SLURS = new Set(`ABO BOONG CHINAMAN CHINAMEN CHINK CHOLO COOLIE COOLY COON DAGO DAGOES DARKY DARKIE DARKIES FAGGY FAGOT GINZO GOLLIWOG GOLLYWOG GOOK GRINGO GYP GYPPO GYPPIE GYPPY GYPSTER HOMO HONKY HONKEY HONKIE HUNKIE INJUN JAP JEWED JEWING KAFFIR KAFIR KIKE KRAUT
LEZ LEZZA LEZZIE LEZZY LESBO MAMMY MICK MONGOLOID NEGRO NEGROES NIGGAZ NONWHITE PAKI PALEFACE PICKANINNY POLACK POOFTAH POOFTER POOVE PIKEY PIKIE RAGHEAD REDSKIN SAMBO SHEENY SHEENIE SHIKSA SHVARTZE SKIMO SPAZ SPIC SPICK SPIK SQUAW TRANNY TRANNIE WETBACK WHITEY WOG WOP YID ZHID`.split(/\s+/));

/** Written for this game, where WordNet has nothing or puts an odd meaning first. */
const OURS = new Map(fs.readFileSync(path.join(ROOT, 'tools/definitions.txt'), 'utf8').split('\n').filter((l) => /^[A-Z]+: /.test(l)).map((l) => l.split(/: (.*)/s)));

/** word -> meanings, most used first */
const senses = new Map();
const uses = new Map(fs.readFileSync(path.join(DICT, 'index.sense'), 'utf8').split('\n').filter(Boolean).map((l) => {
  const [key, offset, number, count] = l.split(' ');
  const [lemma, rest] = key.split('%');
  return [`${lemma} ${'nvars'['12345'.indexOf(rest[0])].replace('s', 'a')} ${offset}`, { number: +number, count: +count }];
}));
for (const [file, pos] of [['noun', 'n'], ['verb', 'v'], ['adj', 'a'], ['adv', 'r']]) {
  for (const line of fs.readFileSync(path.join(DICT, `data.${file}`), 'utf8').split('\n')) {
    if (!/^\d/.test(line)) continue;
    const [data, gloss] = line.split(' | ');
    const f = data.split(' ');
    const offset = f[0];
    const crude = CRUDE.test(gloss) || (data.match(/;u (\d{8})/g) || []).some((t) => CRUDE_TOPICS.has(t.slice(3)));
    const slur = /\boffensive (?:term|name|word|slang|terms)|\b(?:is|are|considered|usually|now|often) offensive\b|\bslurs?\b|disparaging/i.test(gloss) || data.includes(';u 06731706');
    const text = tidy(gloss);
    for (let i = 0; i < parseInt(f[3], 16); i++) {
      const name = f[4 + i * 2].replace(/\(.*\)$/, '');
      if (!/^[A-Za-z]{2,13}$/.test(name)) continue;
      const { number = 99, count = 0 } = uses.get(`${name.toLowerCase()} ${pos} ${offset}`) || {};
      const w = name.toUpperCase();
      if (!senses.has(w)) senses.set(w, []);
      senses.get(w).push({ pos, number, count, text, crude, slur, proper: name !== name.toLowerCase() });
    }
  }
}
/** The first clause, without examples or a note on usage in front. */
function tidy(gloss) {
  let t = gloss.trim().replace(/\s*[;:]?\s*".*$/, '').replace(/^\((?!of |used )[^)]*\)\s*/, '');
  for (const part of t.split(/;\s*/)) if (part) { t = part; break; }
  return t.replace(/\s*\([^)]*\)/g, (m) => (t.length > 90 ? '' : m)).replace(/`/g, '‘').replace(/'/g, '’').replace(/[|\t]/g, ' ').replace(/\s+/g, ' ')
    .replace(/\boriental\b/gi, 'Asian').replace(/\ban? Asian\b/g, 'an Asian').replace(/\bEskimo\b/g, 'Inuit').trim();
}
let themeWords = new Set();
let ordinary = new Set();
const known = new Map();
function meanings(w, only) {
  if (!only && known.has(w)) return known.get(w);
  let list = fromWordNet(w, only);
  if (!list.length) list = derived(w, only);
  if (!only) known.set(w, list);
  return list;
}
function fromWordNet(w, only) {
  if (OURS.has(w)) return [OURS.get(w)];
  let list = senses.get(w) || [];
  const wholesome = themeWords.has(w); // chosen by hand, so there is always a clean meaning to show
  if (SKIP.has(w.toLowerCase()) && !wholesome) return [];
  if (!wholesome && (SLURS.has(w) || list.some((s) => s.slur))) return [];
  if (only) list = list.filter((s) => only.includes(s.pos));
  if (list.some((s) => !s.proper)) list = list.filter((s) => !s.proper);
  // An ordinary word keeps its plain meaning, however blunt. Otherwise say nothing rather than offer an odd one.
  list = [...list].sort((a, b) => b.count - a.count || a.number - b.number);
  if (ordinary.has(w)) { const clean = list.filter((s) => !s.crude); list = clean.length ? clean : list.slice(0, 1); }
  else if (list[0]?.crude && !wholesome) return [];
  else list = list.filter((s) => !s.crude);
  list = list.filter((s) => s.text);
  const second = list.find((s) => s.text !== list[0].text && s.count >= Math.max(3, list[0].count / 8));
  return [list[0], second].filter(Boolean).map((s) => s.text);
}

const IRREGULAR = new Map(`arose=arise arisen=arise ate=eat eaten=eat awoke=awake beat=beat beaten=beat became=become began=begin begun=begin bent=bend bit=bite bitten=bite bled=bleed blew=blow blown=blow
broke=break broken=break bred=breed brought=bring built=build burnt=burn bought=buy caught=catch chose=choose chosen=choose clung=cling came=come crept=creep dealt=deal dug=dig drew=draw drawn=draw dreamt=dream drank=drink drunk=drink
drove=drive driven=drive dwelt=dwell fell=fall fallen=fall fed=feed felt=feel fought=fight found=find fled=flee flung=fling flew=fly flown=fly forgot=forget forgotten=forget forgave=forgive froze=freeze frozen=freeze got=get gotten=get
gave=give given=give went=go gone=go goes=go ground=grind grew=grow grown=grow hung=hang heard=hear hid=hide hidden=hide held=hold kept=keep knelt=kneel knew=know known=know laid=lay led=lead leapt=leap learnt=learn left=leave
lent=lend lain=lie lying=lie lit=light lost=lose made=make meant=mean met=meet mown=mow paid=pay rode=ride ridden=ride rang=ring rung=ring rose=rise risen=rise ran=run said=say saw=see seen=see sought=seek sold=sell sent=send
sewn=sew shook=shake shaken=shake shone=shine shot=shoot shown=show shrank=shrink shrunk=shrink sang=sing sung=sing sank=sink sunk=sink sat=sit slept=sleep slid=slide slung=sling smelt=smell sown=sow spoke=speak spoken=speak sped=speed
spelt=spell spent=spend spilt=spill spun=spin spat=spit sprang=spring sprung=spring stood=stand stole=steal stolen=steal stuck=stick stung=sting stank=stink stunk=stink strode=stride struck=strike strung=string swore=swear sworn=swear swept=sweep
swollen=swell swam=swim swum=swim swung=swing took=take taken=take taught=teach tore=tear torn=tear told=tell thought=think threw=throw thrown=throw trod=tread trodden=tread tying=tie dying=die woke=wake woken=wake wore=wear worn=wear
wove=weave woven=weave wept=weep won=win wound=wind wrung=wring wrote=write written=write understood=understand withdrew=withdraw withheld=withhold overcame=overcome undone=undo
men=man women=woman children=child feet=foot teeth=tooth geese=goose mice=mouse lice=louse oxen=ox dice=die leaves=leaf loaves=loaf halves=half calves=calf elves=elf shelves=shelf selves=self wolves=wolf knives=knife wives=wife lives=life
thieves=thief hooves=hoof scarves=scarf wharves=wharf cacti=cactus fungi=fungus nuclei=nucleus radii=radius larvae=larva algae=alga bacteria=bacterium crises=crisis axes=axe oases=oasis snowmen=snowman firemen=fireman policemen=policeman
better=good best=good worse=bad worst=bad awoken=awake befell=befall befallen=befall beheld=behold begot=beget begat=beget besought=beseech bestrode=bestride betook=betake betaken=betake bidden=bid borne=bear forbade=forbid forbore=forbear foresaw=foresee foreseen=foresee
foretold=foretell forgiven=forgive forgone=forgo forwent=forgo forewent=forego foregone=forego forsaken=forsake forsook=forsake forswore=forswear forsworn=forswear snuck=sneak gainsaid=gainsay interwove=interweave hove=heave shod=shoe clad=clothe
overate=overeat overran=overrun overthrew=overthrow oversaw=oversee overseen=oversee overtook=overtake overtaken=overtake overslept=oversleep overdid=overdo overdrew=overdraw overheard=overhear misled=mislead mistook=mistake mistaken=mistake misheard=mishear
misspent=misspend misspoke=misspeak mislaid=mislay outdid=outdo outdone=outdo outgrew=outgrow outgrown=outgrow outran=outrun outshone=outshine outsold=outsell outbid=outbid repaid=repay rebuilt=rebuild redid=redo redone=redo reran=rerun resold=resell
retold=retell rethought=rethink rewrote=rewrite rewritten=rewrite reset=reset undid=undo unwound=unwind unbound=unbind upheld=uphold upset=upset withdrawn=withdraw withstood=withstand partook=partake partaken=partake proven=prove shaven=shave sawn=saw
slain=slay slew=slay smitten=smite smote=smite strewn=strew stricken=strike sunken=sink shrunken=shrink trodden=tread waylaid=waylay backslid=backslide babysat=babysit typeset=typeset inlaid=inlay inset=inset foreran=forerun rent=rend hewn=hew
dormice=dormouse eyeteeth=eyetooth forefeet=forefoot flatfeet=flatfoot clubfeet=clubfoot dwarves=dwarf laymen=layman errata=erratum addenda=addendum criteria=criterion phenomena=phenomenon strata=stratum ova=ovum spectra=spectrum symposia=symposium
bacilli=bacillus stimuli=stimulus alumni=alumnus alumnae=alumna colossi=colossus cumuli=cumulus calculi=calculus foci=focus loci=locus gladioli=gladiolus sarcophagi=sarcophagus syllabi=syllabus octopi=octopus hippopotami=hippopotamus humeri=humerus tori=torus
atria=atrium corpora=corpus genera=genus cerebra=cerebrum consortia=consortium curricula=curriculum memoranda=memorandum millennia=millennium moratoria=moratorium quanta=quantum gymnasia=gymnasium aquaria=aquarium stadia=stadium emporia=emporium ganglia=ganglion automata=automaton
antennae=antenna amoebae=amoeba formulae=formula vertebrae=vertebra nebulae=nebula lacunae=lacuna fibulae=fibula tibiae=tibia personae=persona cochleae=cochlea labia=labium cilia=cilium flagella=flagellum sterna=sternum sera=serum media=medium maxima=maximum minima=minimum optima=optimum
indices=index vertices=vertex vortices=vortex apices=apex matrices=matrix codices=codex cortices=cortex helices=helix larynges=larynx pharynges=pharynx phalanges=phalanx analyses=analysis theses=thesis synopses=synopsis hypotheses=hypothesis neuroses=neurosis psychoses=psychosis diagnoses=diagnosis
emphases=emphasis geneses=genesis bases=base axises=axis ellipses=ellipse testes=testis cherubim=cherub seraphim=seraph kibbutzim=kibbutz antipasti=antipasto graffiti=graffito bureaux=bureau chateaux=chateau plateaux=plateau gateaux=gateau tableaux=tableau beaux=beau trousseaux=trousseau
brethren=brother beeves=beef hooves=hoof turves=turf behalves=behalf bookshelves=bookshelf midwives=midwife fishwives=fishwife housewives=housewife penknives=penknife werewolves=werewolf ourselves=ourself passersby=passerby fezzes=fez quizzes=quiz quizzed=quiz quizzing=quiz buses=bus gases=gas
hying=hie vying=vie belying=belie untying=untie underlay=underlie lain=lie bade=bid wed=wed clothed=clothe leaned=lean dove=dive pled=plead knit=knit
farther=far further=far furthest=far`.trim().split(/\s+/).map((p) => p.toUpperCase().split('=')));

/** Is this a verb (or noun, or adjective) in real use, and not just a rare sense of another word? */
const common = (w, pos) => w.length > 2 && !SKIP.has(w.toLowerCase()) && (senses.get(w) || []).some((s) => pos.includes(s.pos) && s.count && !s.proper);
/** Meanings that follow from how a word is built: REHEAT is to heat again. */
function derived(w, only) {
  const say = (pos, text) => (only && !only.includes(pos) ? [] : [text]);
  for (const [front, pos, text] of [
    ['RE', 'v', '$ again'], ['OUT', 'v', '$ more or better than'], ['OVER', 'v', '$ too much'], ['MIS', 'v', '$ badly or wrongly'], ['PRE', 'v', '$ beforehand'],
    ['OVER', 'a', 'too $'], ['UN', 'a', 'not $'], ['NON', 'a', 'not $'], ['ANTI', 'n', 'against $'],
  ]) {
    const rest = w.slice(front.length);
    if (w.startsWith(front) && common(rest, pos)) return say(pos === 'n' ? 'a' : pos, text.replace('$', rest.toLowerCase()));
  }
  if (w.startsWith('UN') && w.endsWith('ED')) { const [b, pos] = base(w.slice(2)); if (b && pos !== 'n' && common(b, 'v')) return say('a', `not ${w.slice(2).toLowerCase()}`); }
  for (const [end, text] of [['LESS', 'without $'], ['LIKE', 'like $']]) {
    const rest = w.slice(0, -end.length);
    if (w.endsWith(end) && common(rest, 'n')) return say('a', text.replace('$', rest.toLowerCase()));
  }
  return [];
}

for (const [, w, root] of fs.readFileSync(path.join(ROOT, 'tools/definitions.txt'), 'utf8').matchAll(/\b([A-Z]+)=([A-Z]+)\b/g)) IRREGULAR.set(w, root);

/** The word this one is a regular form of, and the parts of speech that allows. */
function base(w) {
  if (IRREGULAR.has(w)) return [IRREGULAR.get(w)];
  for (const front of ['RE', 'UN', 'OUT', 'OVER', 'MIS']) { // REGREW is from REGROW, as GREW is from GROW
    const verb = w.startsWith(front) && IRREGULAR.get(w.slice(front.length));
    if (verb && meanings(front + verb, 'v').length) return [front + verb, 'v'];
  }
  const tries = [];
  const cut = (end, put, pos) => { if (w.endsWith(end) && w.length - end.length + put.length >= 2) tries.push([w.slice(0, -end.length) + put, pos]); };
  cut('IES', 'Y', 'nv'); cut('S', '', 'nv'); if (/(S|X|Z|CH|SH|O)ES$/.test(w)) cut('ES', '', 'nv');
  if (w.endsWith('MEN')) cut('MEN', 'MAN', 'n');
  for (const [end, pos] of [['ED', 'v'], ['ING', 'v'], ['ER', 'a'], ['EST', 'a']]) {
    if (!w.endsWith(end)) continue;
    const stem = w.slice(0, -end.length);
    if (stem.at(-1) === stem.at(-2)) tries.push([stem.slice(0, -1), pos], [stem, pos]);
    if (stem.endsWith('I')) tries.push([stem.slice(0, -1) + 'Y', pos]);
    // HOPED is from HOPE, and JUMPED from JUMP: whichever is the more used of the two.
    tries.push(...[[stem + 'E', pos], [stem, pos]].sort((a, b) => used(b[0], pos) - used(a[0], pos)));
  }
  const hit = tries.find(([t, pos]) => meanings(t, pos).length);
  if (hit) return hit;
  // Looser links, only between words people know: BRICKED from the noun BRICK, QUICKLY from QUICK, BAKER from BAKE.
  const loose = [];
  const from = (end, put, pos) => { if (w.endsWith(end) && w.length - end.length + put.length > 2) loose.push([w.slice(0, -end.length) + put, pos]); };
  const verbish = (end, pos) => {
    if (!w.endsWith(end)) return;
    const stem = w.slice(0, -end.length);
    if (stem.at(-1) === stem.at(-2)) loose.push([stem.slice(0, -1), pos]);
    loose.push([stem, pos], [stem + 'E', pos]);
    if (stem.endsWith('I')) loose.push([stem.slice(0, -1) + 'Y', pos]);
  };
  if (ordinary.has(w)) { verbish('ED', 'n'); verbish('ING', 'n'); from('S', '', 'ar'); }
  for (const end of ['ERS', 'ER', 'ORS', 'OR', 'ABLE', 'INGS']) verbish(end, 'v');
  from('ILY', 'Y', 'a'); from('LY', '', 'a'); from('LY', 'LE', 'a'); from('LLY', 'LL', 'a'); from('INESS', 'Y', 'a'); from('NESS', '', 'a');
  if (ordinary.has(w)) for (const end of ['Y', 'IER', 'IEST', 'ISH']) verbish(end, 'nv');
  const real = ordinary.has(w) ? (t) => OURS.has(t) || (senses.get(t) || []).some((s) => !s.proper) : common;
  const found = loose.find(([t, pos]) => real(t, pos) && meanings(t, pos).length);
  return found ? [...found, 'loose'] : [];
}
const used = (w, pos) => (senses.get(w) || []).filter((s) => !pos || pos.includes(s.pos)).reduce((n, s) => n + 1 + s.count, 0);

/** Never to be accepted, whichever word list is chosen. */
export function isSlur(w) {
  return [w, w.replace(/(ED|ING)$/, ''), w.replace(/(.)\1(ED|ING)$/, '$1'), w.replace(/S$/, ''), w.replace(/ES$/, ''), w.replace(/IES$/, 'Y'), base(w)[0]].some((t) => t && (SLURS.has(t) || (!OURS.has(t) && (senses.get(t) || []).some((s) => s.slur))));
}

/**
 * Writes the meanings of as many of `words` as it can, and returns those words.
 * `themed` words were chosen by hand, and `usual` ones are in everyday use: both get the benefit of the doubt.
 */
export function writeDefinitions(words, themed, usual) {
  themeWords = themed;
  ordinary = usual;
  const files = {};
  const entries = new Map();
  const forms = [];
  for (const w of words) {
    if (SLURS.has(w) && !themeWords.has(w)) continue;
    const [root, , loose] = base(w);
    const mine = meanings(w);
    // Its own entry wins unless that is a rare one: SWINGING is a rare adjective, but GLASSES are for reading.
    const rare = !(senses.get(w) || []).some((s) => s.count && !s.proper);
    if (root && root !== w && !OURS.has(w) && (!mine.length || (rare && !loose)) && meanings(root).length) forms.push([w, root]);
    else if (mine.length) entries.set(w, mine.join('|'));
  }
  const all = new Set(words);
  const rootOf = new Map(forms);
  for (const [w, first] of forms) {
    let root = first;
    for (let i = 0; i < 4 && rootOf.has(root); i++) root = rootOf.get(root); // SWINGERS, from SWINGER, from SWING
    if (!entries.has(root)) { if (all.has(root)) continue; entries.set(root, meanings(root).join('|')); }
    entries.set(w, `=${root}`);
  }
  for (const [w, text] of entries) (files[w[0]] ||= []).push(`${w}\t${text.replaceAll('\\', '\\\\')}`);
  const dir = path.join(ROOT, 'definitions');
  fs.mkdirSync(dir, { recursive: true });
  for (const [l, lines] of Object.entries(files)) fs.writeFileSync(path.join(dir, `${l}.js`), `// From WordNet: see LICENSE.txt.\nexport default \`${lines.sort().join('\n')}\`;\n`);
  // The licence has to travel with every copy.
  const header = fs.readFileSync(path.join(DICT, 'data.noun'), 'utf8').split('\n').filter((l) => l.startsWith('  ')).map((l) => l.replace(/^\s+\d+ ?/, '').trimEnd());
  fs.writeFileSync(path.join(dir, 'LICENSE.txt'), `The definitions in this folder are shortened from WordNet 3.1 (https://wordnet.princeton.edu/).\n\n${header.join('\n').trim()}\n`);
  return new Set(words.filter((w) => entries.has(w)));
}
