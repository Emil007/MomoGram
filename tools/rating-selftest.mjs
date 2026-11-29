/** Quick checks of the PixELO formulas (game/rating.ts). Run: node tools/rating-selftest.mjs (after esbuild bundle below). */
import * as esbuild from 'esbuild';
import { mkdirSync, writeFileSync, unlinkSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'tools', '_rating_bundle.mjs');
await esbuild.build({
  entryPoints: [join(root, 'src/game/rating.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outfile: out,
  logLevel: 'silent',
});
const { puzzleRating, points, performance, replay, RATING, clearRatingCache } = await import(pathToFileURL(out).href);

function grid(w, h, fillFn) {
  return Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => (fillFn(x, y) ? '#' : '.')).join(''));
}

clearRatingCache();
const sparse = grid(20, 16, (x, y) => (x + y * 3) % 19 === 0); // ~5%
// a dense picture that takes some thinking (fixed pseudo-random fill, about 60 %)
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const dense10 = grid(10, 10, () => rnd() < 0.6);
const mid15 = grid(15, 15, (x, y) => x % 3 !== 0 && y % 3 !== 0);

const a = puzzleRating(sparse, false);
const b = puzzleRating(dense10, false);
const c = puzzleRating(mid15, false);
console.log('start', RATING.start, 'version', RATING.version, 'opponent', RATING.opponent);
console.log('sparse20x16', a, 'dense10', b, 'mid15', c);

const fail = [];
if (a.pr !== RATING.opponent || b.pr !== RATING.opponent) fail.push('every rated solve is a game against RATING.opponent');
if (a.par > b.par) fail.push(`a sparse 20×16 should not take longer than a dense 10×10 (${a.par} vs ${b.par})`);
if (c.par < b.par) fail.push(`15x15 par should exceed 10x10 (${c.par} vs ${b.par})`);
if (RATING.start !== 500) fail.push('start !== 500');
const ptsSparse = points(sparse, false, 'platinum', 2000, a.par);
const ptsDense = points(dense10, false, 'platinum', 2000, b.par);
console.log('pts sparse@2s', ptsSparse, 'dense@2s', ptsDense);
if (ptsSparse > ptsDense) fail.push('a sparse picture should not pay more than a dense 10×10');
// at par the score is 0.5, which is what a player of the opponent's rating expects
const sPar = performance(b.par * 1000, b.par, 'free');
if (Math.abs(sPar - 0.5) > 1e-9) fail.push('score at par must be 0.5');
// solves of an older formula don't count until they are worked out again
const r = replay([{ at: '1', pr: 1000, s: 1 }, { at: '2', pr: 1000, s: 1, v: RATING.version }]);
if (r.n !== 1) fail.push('replay must skip solves of other rating versions');

try { unlinkSync(out); } catch { /* */ }
if (fail.length) {
  console.error('FAIL', fail);
  process.exit(1);
}
console.log('OK');
