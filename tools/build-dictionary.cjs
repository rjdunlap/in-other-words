// Regenerates src/dictionary.js. Run once after changing the vocabulary:
//   npm i --no-save an-array-of-english-words naughty-words && node tools/build-dictionary.cjs
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..');
const find = (m) => require(require.resolve(m, { paths: [dir, process.cwd()] }));
const words = find('an-array-of-english-words');
const naughty = find('naughty-words').en.filter((w) => /^[a-z]+$/.test(w));
const blocked = new Set(naughty.flatMap((w) => [w, w + 's', w + 'es', w + 'ed', w + 'ing', w + 'y']));

(async () => {
  const src = fs.readFileSync(path.join(dir, 'src/words.js'), 'utf8');
  const { VOCAB } = await import('data:text/javascript,' + encodeURIComponent(src));
  const keep = new Set(words.filter((w) => /^[a-z]{2,9}$/.test(w) && !blocked.has(w)));
  const all = Object.values(VOCAB).flat();
  console.log('added by hand:', all.filter((w) => !keep.has(w)).join(' ') || 'none');
  all.forEach((w) => keep.add(w));
  const text = [...keep].sort().join(' ').toUpperCase();
  fs.writeFileSync(path.join(dir, 'src/dictionary.js'), `export default '${text}';\n`);
  console.log(keep.size, 'words', Math.round(text.length / 1024), 'KB');
})();
