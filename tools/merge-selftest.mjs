/** Checks mergePacks (packs/format.ts): the ids of the stored copy never change, whatever the new import numbers
 *  its puzzles, and in which order. node tools/merge-selftest.mjs */
import * as esbuild from 'esbuild';
import { unlinkSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'tools', '_merge_bundle.mjs');
await esbuild.build({ stdin: { contents: `export { mergePacks, matchPuzzles } from './src/packs/format';`, resolveDir: root, loader: 'ts' }, bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const F = await import(pathToFileURL(out).href);
unlinkSync(out);
let bad = 0;
const ok = (cond, what) => { if (!cond) { bad++; console.log('FAIL', what); } };
const pz = (id, rows) => ({ id, width: rows[0].length, height: rows.length, rows });
const pack = (region, levels) => ({ format: 'momogram-pack', version: 1, id: 'g', title: { en: 'G' }, source: { game: 'G', platform: 'X', region }, levels });
const A = ['#.', '.#'], B = ['##', '..'], C = ['#.', '#.'], D = ['.#', '.#'];
const idOf = (p, rows) => p.levels.flatMap(l => l.puzzles).filter(z => z.rows.join('/') === rows.join('/')).map(z => z.id);

// 1) stored (US): n01 = A, n02 = B (US only). New import (EU): n01 = C (EU only), n02 = A.
const stored = pack('US', [{ id: 'l1', title: { en: '1' }, puzzles: [pz('n01', A), pz('n02', B)] }]);
const fresh = pack('EU', [{ id: 'l1', title: { en: '1' }, puzzles: [pz('n01', C), pz('n02', A)] }]);
const m = F.mergePacks(JSON.parse(JSON.stringify(fresh)), JSON.parse(JSON.stringify(stored)));
ok(idOf(m, A).join() === 'n01', 'A keeps the stored id n01, got ' + idOf(m, A));
ok(idOf(m, B).join() === 'n02', 'B (stored, US only) keeps n02, got ' + idOf(m, B));
ok(idOf(m, C).length === 1 && !['n01', 'n02'].includes(idOf(m, C)[0]), 'C (new) gets a new id, got ' + idOf(m, C));
const ids = m.levels.flatMap(l => l.puzzles.map(z => z.id));
ok(new Set(ids).size === ids.length, 'ids are unique: ' + ids);

// 2) reading it again (same EU import onto the merged copy): nothing moves
const again = F.mergePacks(JSON.parse(JSON.stringify(fresh)), JSON.parse(JSON.stringify(m)));
for (const rows of [A, B, C]) ok(idOf(again, rows).join() === idOf(m, rows).join(), 'read again: ' + rows + ' ' + idOf(again, rows) + ' vs ' + idOf(m, rows));

// 3) the same picture twice: matched by id first, then in order
const s2 = pack('US', [{ id: 'l1', title: { en: '1' }, puzzles: [pz('a', D), pz('b', D)] }]);
const f2 = pack('US', [{ id: 'l1', title: { en: '1' }, puzzles: [pz('b', D), pz('x', D)] }]);
const m2 = F.mergePacks(JSON.parse(JSON.stringify(f2)), JSON.parse(JSON.stringify(s2)));
ok(idOf(m2, D).sort().join() === 'a,b', 'twice the same picture keeps a,b, got ' + idOf(m2, D));

// 4) nothing in common: the stored n01 (US only) must stay n01, the new one (EU only) moves
const s4 = pack('US', [{ id: 'l1', title: { en: '1' }, puzzles: [pz('n01', A)] }]);
const f4 = pack('EU', [{ id: 'l1', title: { en: '1' }, puzzles: [pz('n01', C)] }]);
const m4 = F.mergePacks(JSON.parse(JSON.stringify(f4)), JSON.parse(JSON.stringify(s4)));
ok(idOf(m4, A).join() === 'n01', 'stored exclusive keeps n01, got ' + idOf(m4, A));
ok(idOf(m4, C).length === 1 && idOf(m4, C)[0] !== 'n01', 'new exclusive moves, got ' + idOf(m4, C));

console.log(bad ? `${bad} failed` : 'merge: all ok');
process.exit(bad ? 1 : 0);
