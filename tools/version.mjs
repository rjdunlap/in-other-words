// The version players see. It goes up by itself whenever a file they load has changed.
//   node tools/version.mjs          raise it if needed (the commit hook in tools/hooks does this)
//   node tools/version.mjs --check  only say whether it is up to date
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (f) => path.join(ROOT, f);
const FILE = 'version.json';
const CODE = 'src/version.js';
const LATER = 'src/expanded.js'; // large, and most players never load it, so an update does not fetch it
const inside = (dir) => fs.readdirSync(at(dir)).filter((f) => f.endsWith('.js')).sort().map((f) => `${dir}/${f}`);

/** Whether version.json describes the files as they are, and what it should hold if not. */
export function versionNow() {
  const files = ['index.html', 'style.css', ...inside('src')];
  const hash = createHash('sha256');
  for (const f of [...files, ...inside('definitions')]) if (f !== CODE) hash.update(f).update(fs.readFileSync(at(f)));
  const old = fs.existsSync(at(FILE)) ? JSON.parse(fs.readFileSync(at(FILE), 'utf8')) : { version: 0 };
  const now = hash.digest('hex').slice(0, 16);
  const fresh = old.hash === now && fs.existsSync(at(CODE)) && fs.readFileSync(at(CODE), 'utf8').includes(`VERSION = ${old.version};`);
  return { fresh, next: { version: old.version + 1, hash: now, files: [...new Set([...files, CODE])].filter((f) => f !== LATER).sort() } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { fresh, next } = versionNow();
  if (process.argv.includes('--check')) process.exitCode = fresh ? 0 : 1;
  else if (!fresh) {
    fs.writeFileSync(at(CODE), `// Written by tools/version.mjs.\nexport const VERSION = ${next.version};\n`);
    fs.writeFileSync(at(FILE), `${JSON.stringify(next)}\n`);
    console.log(`version ${next.version}`);
  }
}
