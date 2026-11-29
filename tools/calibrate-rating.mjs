#!/usr/bin/env node
/**
 * PixELO calibration check, with the real game/rating.ts.
 *
 *   node tools/calibrate-rating.mjs solves.json puzzles.json
 *
 * solves.json: [{ user, pack, puzzle, mode, times: { <rules>: ms } }, …]  (solves taken from server saves)
 * puzzles.json: [{ pack, id, rows: ['#..#', …] }, …]                       (the solutions of those puzzles)
 * Neither file belongs in the repo: both are made from players' saves and their games.
 *
 * Fair means: one player's mean score (0.5 = par) is about the same for every kind of puzzle. The script prints it
 * per player for size bands, sparse/dense pictures and line-solver sweeps, and fits the par model again by least
 * squares (log time = player + a·ln filled + b·ln empty + c·ln passes + d·notLogic), to compare with RATING.
 */
import * as esbuild from 'esbuild';
import { readFileSync, unlinkSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'tools', '_rating_bundle.mjs');
const [solvesPath, puzzlesPath] = process.argv.slice(2);
if (!solvesPath || !puzzlesPath) { console.error('usage: node tools/calibrate-rating.mjs solves.json puzzles.json'); process.exit(2); }

await esbuild.build({ stdin: { contents: "export * from './src/game/rating'; export { puzzleScore } from './src/game/difficulty';", resolveDir: root, loader: 'ts' }, bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const { puzzleRating, performance, puzzleScore, RATING } = await import(pathToFileURL(out).href);
unlinkSync(out);

const rows = new Map(JSON.parse(readFileSync(puzzlesPath, 'utf8')).map(p => [p.pack + '/' + p.id, p.rows]));
const samples = [];
for (const s of JSON.parse(readFileSync(solvesPath, 'utf8'))) {
  if ((s.mode ?? 'normal') !== 'normal') continue;
  const r = rows.get(s.pack + '/' + String(s.puzzle).replace(/@(mega|color)$/, ''));
  if (!r) continue;
  for (const [rules, ms] of Object.entries(s.times ?? {})) {
    if (!(ms > 500)) continue;
    const sc = puzzleScore(r), { par } = puzzleRating(r, false);
    samples.push({ user: s.user, ms, rules, par, area: sc.area, filled: sc.filled, passes: sc.passes, logic: sc.solvable, s: performance(ms, par, rules) });
  }
}
console.log(`RATING v${RATING.version}: ${samples.length} timed solves with a known solution`);

const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const table = (title, key) => {
  console.log('\n' + title);
  const users = [...new Set(samples.map(x => x.user))];
  for (const u of users) {
    const by = new Map();
    for (const x of samples.filter(x => x.user === u)) { const k = key(x); by.set(k, [...(by.get(k) ?? []), x.s]); }
    console.log('  ' + u.padEnd(14) + [...by].sort().map(([k, v]) => `${k}: ${mean(v).toFixed(2)} (${v.length})`).join('   '));
  }
};
table('mean score by size', x => x.area <= 30 ? '5x5' : x.area <= 110 ? '10x10' : x.area <= 230 ? '15x15' : 'big');
table('mean score by density', x => x.filled / x.area < 0.25 ? 'sparse' : 'dense');
table('mean score by line-solver sweeps', x => x.passes <= 2 ? '≤2' : x.passes <= 4 ? '3-4' : x.passes <= 7 ? '5-7' : '8+');

// least squares fit of the par model (normal equations, tiny)
const users = [...new Set(samples.map(x => x.user))];
const X = samples.map(x => [...users.map(u => (x.user === u ? 1 : 0)), Math.log(Math.max(1, x.filled)), Math.log(Math.max(1, x.area - x.filled)), Math.log(x.passes), x.logic ? 0 : 1]);
const y = samples.map(x => Math.log(x.ms / 1000));
const n = X[0].length, A = [...Array(n)].map(() => Array(n + 1).fill(0));
X.forEach((row, i) => { for (let a = 0; a < n; a++) { for (let b = 0; b < n; b++) A[a][b] += row[a] * row[b]; A[a][n] += row[a] * y[i]; } });
for (let c = 0; c < n; c++) {
  let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
  [A[c], A[p]] = [A[p], A[c]];
  if (Math.abs(A[c][c]) < 1e-12) continue;
  for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; }
}
const b = A.map((r, i) => r[n] / r[i]);
console.log('\nfit: ln t = player + ' + ['ln filled', 'ln empty', 'ln passes', 'notLogic'].map((k, i) => `${b[users.length + i].toFixed(3)}·${k}`).join(' + '));
console.log('     player speed (e^player): ' + users.map((u, i) => `${u} ${Math.exp(b[i]).toFixed(3)}`).join(', '));
console.log(`     in RATING: parScale ${RATING.parScale}, filled ${RATING.parFilled}, empty ${RATING.parEmpty}, passes ${RATING.parPass}, notLogic ×${RATING.parNotLogic}`);
