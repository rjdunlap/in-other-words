// Writes definitions/*.js, one file per first letter, from WordNet 3.1.
//   npm i --no-save wordnet-db && npm run definitions   (after npm run build)
// Each line is WORD<tab>meaning, or two meanings with a | between, or WORD<tab>=BASE for a form of another word.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ROOT, readThemes } from './themes.mjs';
import dictionary from '../src/dictionary.js';

const require = createRequire(path.join(process.cwd(), 'x.js'));
const DICT = require('wordnet-db').path;
const words = dictionary.split(' ');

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
    const slur = /offensive|\bslurs?\b|disparaging/i.test(gloss) || data.includes(';u 06731706');
    const text = tidy(gloss);
    for (let i = 0; i < parseInt(f[3], 16); i++) {
      const name = f[4 + i * 2].replace(/\(.*\)$/, '');
      if (!/^[A-Za-z]{2,9}$/.test(name)) continue;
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
const themeWords = new Set(readThemes().flatMap((t) => [...t.clues.map(([w]) => w), ...t.words.map((w) => w.toUpperCase())]));
function meanings(w, only) {
  if (OURS.has(w)) return [OURS.get(w)];
  let list = senses.get(w) || [];
  const wholesome = themeWords.has(w); // chosen by hand, so there is always a clean meaning to show
  if (SKIP.has(w.toLowerCase()) && !wholesome) return [];
  if (!wholesome && list.some((s) => s.slur)) return [];
  if (only) list = list.filter((s) => only.includes(s.pos));
  if (list.some((s) => !s.proper)) list = list.filter((s) => !s.proper);
  // When the everyday meaning is crude, say nothing instead of offering an odd one.
  list = [...list].sort((a, b) => b.count - a.count || a.number - b.number);
  if (list[0]?.crude && !wholesome) return [];
  list = list.filter((s) => !s.crude && s.text);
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
better=good best=good worse=bad worst=bad farther=far further=far furthest=far`.trim().split(/\s+/).map((p) => p.toUpperCase().split('=')));

/** The word this one is a regular form of, and the parts of speech that allows. */
function base(w) {
  if (IRREGULAR.has(w)) return [IRREGULAR.get(w)];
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
  return tries.find(([t, pos]) => meanings(t, pos).length) || [];
}
const used = (w, pos) => (senses.get(w) || []).filter((s) => !pos || pos.includes(s.pos)).reduce((n, s) => n + 1 + s.count, 0);

const files = {};
let own = 0;
let forms = 0;
const put = (w, text) => { (files[w[0]] ||= []).push(`${w}\t${text}`); };
const all = new Set(words);
const pointers = [];
const defined = new Set();
for (const w of words) {
  const [root] = base(w);
  const mine = meanings(w);
  // Its own entry wins unless that is a rare one: SWINGING is a rare adjective, but GLASSES are for reading.
  const rare = !(senses.get(w) || []).some((s) => s.count && !s.proper);
  if (root && root !== w && !OURS.has(w) && (!mine.length || rare) && meanings(root).length) { pointers.push([w, root]); continue; }
  if (mine.length) { put(w, mine.join('|')); defined.add(w); own++; }
}
for (const [w, root] of pointers) {
  if (!defined.has(root)) { if (all.has(root)) continue; put(root, meanings(root).join('|')); defined.add(root); }
  put(w, `=${root}`); defined.add(w); forms++;
}
const dir = path.join(ROOT, 'definitions');
fs.mkdirSync(dir, { recursive: true });
for (const [l, lines] of Object.entries(files)) fs.writeFileSync(path.join(dir, `${l}.js`), `// From WordNet: see LICENSE.txt.\nexport default \`${lines.sort().join('\n')}\`;\n`);
// The licence has to travel with every copy.
const header = fs.readFileSync(path.join(DICT, 'data.noun'), 'utf8').split('\n').filter((l) => l.startsWith('  ')).map((l) => l.replace(/^\s+\d+ ?/, '').trimEnd());
fs.writeFileSync(path.join(dir, 'LICENSE.txt'), `The definitions in this folder are shortened from WordNet 3.1 (https://wordnet.princeton.edu/).\n\n${header.join('\n').trim()}\n`);
const missing = [...themeWords].filter((w) => !defined.has(w)).sort();
if (missing.length) { console.log(`No meaning for these theme words. Add them to tools/definitions.txt: ${missing.join(' ')}`); process.exitCode = 1; }
console.log(`${own} words defined, ${forms} forms of them, ${words.length - own - forms} without`);
