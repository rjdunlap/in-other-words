// Notices when a newer version of the game is online, and loads it when the player asks.
import { VERSION } from './version.js';

const EVERY = 10 * 60 * 1000; // at most this often
let checked = -EVERY;
let newer = null;

/** The newer version's details, or null if there is none or it cannot be told. */
export async function findUpdate() {
  if (newer || performance.now() - checked < EVERY) return newer;
  checked = performance.now();
  try {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    const found = r.ok ? await r.json() : null;
    if (found?.version > VERSION) newer = found;
  } catch { /* offline: ask again later */ }
  return newer;
}
/** Fetch every file again, past the browser's cache, so that reloading cannot bring back old ones. */
export async function fetchUpdate({ files }) {
  const got = await Promise.all(files.map((f) => fetch(f, { cache: 'reload' })));
  if (got.some((r) => !r.ok)) throw new Error('a file is missing');
  await Promise.all(got.map((r) => r.blob()));
}
