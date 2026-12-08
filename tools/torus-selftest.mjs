/** Checks the torus solver (game/torus.ts) against counting by hand on every small picture.
 *  Run: node tools/torus-selftest.mjs */
import * as esbuild from 'esbuild';
import { unlinkSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'tools', '_torus_bundle.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/game/torus.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const { torusCheck, torusClue, torusClues, torusLine } = await import(pathToFileURL(out).href);
unlinkSync(out);

let fails = 0;
const expect = (cond, what) => { if (!cond) { fails++; if (fails < 10) console.log('FAIL', what); } };

// numbers of single lines
expect(torusClue([1, 1, 0, 0, 1, 1]).join() === '4', 'a block over the edge is one block');
expect(torusClue([1, 0, 1, 1, 0, 0]).join() === '2,1', 'shown from the largest on');
expect(torusClue([0, 0, 0]).length === 0, 'empty line');
expect(torusClue([1, 1, 1]).join() === '3', 'full line');

// every picture of a size: which pictures share their numbers; the check may only accept pictures that are alone
for (const [w, h] of [[4, 4], [5, 3], [3, 5]]) {
  const key = new Map(), pics = [];
  for (let m = 0; m < 1 << (w * h); m++) {
    const rows = [...Array(h)].map((_, y) => [...Array(w)].map((__, x) => (m >> (y * w + x)) & 1 ? '#' : '.').join(''));
    const c = torusClues(rows), k = JSON.stringify(c);
    key.set(k, (key.get(k) ?? 0) + 1);
    pics.push([rows, k]);
  }
  let accepted = 0, alone = 0;
  for (const [rows, k] of pics) {
    const ok = torusCheck(rows).ok, one = key.get(k) === 1;
    if (one) alone++;
    if (ok) accepted++;
    expect(!ok || one, `${w}x${h} accepted a picture with several solutions: ${rows.join('/')}`);
  }
  console.log(`${w}x${h}: ${pics.length} pictures, ${alone} with one solution, ${accepted} solvable line by line`);
}

// a line's deductions are true for every arrangement: compare with all arrangements of short lines
for (let n = 1; n <= 9; n++) for (let m = 0; m < 1 << n; m++) {
  const line = [...Array(n)].map((_, i) => (m >> i) & 1), clue = torusClue(line);
  // all lines with these numbers
  const fits = [];
  for (let q = 0; q < 1 << n; q++) { const l = [...Array(n)].map((_, i) => (q >> i) & 1); if (torusClue(l).join() === clue.join()) fits.push(l); }
  const r = torusLine(new Array(n).fill(0), clue);
  for (let i = 0; i < n; i++) {
    const all1 = fits.every(l => l[i]), all0 = fits.every(l => !l[i]);
    expect(r[i] === (all1 ? 1 : all0 ? 2 : 0), `line ${line.join('')} cell ${i}`);
  }
}

console.log(fails ? `${fails} failed` : 'all good');
process.exit(fails ? 1 : 0);
