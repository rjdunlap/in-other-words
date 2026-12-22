// Regenerates src/dictionary.js. Run once after changing words.js or worlds.js:
//   npm i --no-save an-array-of-english-words naughty-words && node tools/build-dictionary.cjs
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..');
const find = (m) => require(require.resolve(m, { paths: [dir, process.cwd()] }));
const words = find('an-array-of-english-words');
const naughty = find('naughty-words').en.filter((w) => /^[a-z]+$/.test(w));
const blocked = new Set(naughty.flatMap((w) => [w, w + 's', w + 'es', w + 'ed', w + 'ing', w + 'y']));

(async () => {
  const load = async (f) => import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(dir, f), 'utf8')));
  const { COMMON } = await load('src/words.js');
  const { WORLDS } = await load('src/worlds.js');
  const keep = new Set(words.filter((w) => /^[a-z]{2,9}$/.test(w) && !blocked.has(w)));
  const all = [...COMMON, ...Object.values(WORLDS).flatMap((w) => [...w.fits, ...w.clues.map((c) => c[0])])].map((w) => w.toLowerCase());
  console.log('added by hand:', all.filter((w) => !keep.has(w)).join(' ') || 'none');
  all.forEach((w) => keep.add(w));
  const text = [...keep].sort().join(' ').toUpperCase();
  fs.writeFileSync(path.join(dir, 'src/dictionary.js'), `export default '${text}';\n`);
  console.log(keep.size, 'words', Math.round(text.length / 1024), 'KB');
})();
