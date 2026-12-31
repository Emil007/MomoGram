/** Checks the clue variants (game/variants.ts): the line engine against brute force, and that every 4×4 / 5×5 puzzle
 *  a mode accepts has exactly one picture with its clues. node tools/variant-selftest.mjs */
import * as esbuild from 'esbuild';
import { unlinkSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(tmpdir(), `momogram-variants-${process.pid}.mjs`);
await esbuild.build({ stdin: { contents: `export * from './src/game/variants'; export { STARTER } from './src/packs/starter'; export { Board } from './src/game/board'; export { bandItems, bandKey, analyzeBand, analyzeBandSeen } from './src/game/mega';`, resolveDir: root, loader: 'ts' }, bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent', absWorkingDir: root });
const V = await import(pathToFileURL(out).href);
unlinkSync(out);
let bad = 0;
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
// 1) line engine vs brute force (random lines, random known cells)
const runs = a => { const o = []; let r = 0; for (const v of a) { if (v) r++; else if (r) { o.push(r); r = 0; } } if (r) o.push(r); return o; };
const gaps = a => { const g = []; let i = 0, seen = false; while (i < a.length) { if (a[i]) { seen = true; while (i < a.length && a[i]) i++; continue; } let r = 0; while (i < a.length && !a[i]) { r++; i++; } if (seen && i < a.length) g.push(r); } return g; };
const fits = {
  g: (r, a) => { const rs = runs(a); return rs.reduce((x, y) => x + y, 0) === r.sum && Math.min(3, rs.length) === r.cls; },
  s: (r, a) => runs(a).sort((x, y) => x - y).join() === r.c.join(),
  z: (r, a) => { const rs = runs(a); return rs.length >= 3 && rs[0] === r.a && rs[rs.length - 1] === r.b && gaps(a).join() === r.gaps.join(); },
  j: (r, a) => { const rs = runs(a); return rs.length === r.c.length && rs.every((x, i) => !r.c[i] || r.c[i] === x); },
};
for (let t = 0; t < 3000; t++) {
  const n = 3 + Math.floor(rnd() * 8), sol = Array.from({ length: n }, () => (rnd() < 0.5 ? 1 : 0));
  const rs = runs(sol);
  const rules = [
    { k: 'g', sum: rs.reduce((a, b) => a + b, 0), cls: Math.min(3, rs.length) },
    { k: 's', c: [...rs].sort((a, b) => a - b) },
    ...(rs.length >= 3 ? [{ k: 'z', a: rs[0], b: rs[rs.length - 1], gaps: gaps(sol) }] : []),
    { k: 'j', c: rs.map(x => (rnd() < 0.4 ? 0 : x)) },
  ];
  const cells = sol.map(v => (rnd() < 0.3 ? (v ? 1 : 2) : 0));
  for (const r of rules) {
    const res = V.analyzeRule(r, cells);
    const cf = new Array(n).fill(0), ce = new Array(n).fill(0); let any = false;
    for (let m = 0; m < 1 << n; m++) {
      const a = Array.from({ length: n }, (_, i) => (m >> i) & 1);
      if (a.some((v, i) => (cells[i] === 1 && !v) || (cells[i] === 2 && v))) continue;
      if (!fits[r.k](r, a)) continue;
      any = true; a.forEach((v, i) => { if (v) cf[i] = 1; else ce[i] = 1; });
    }
    if (any !== res.feasible || (any && (cf.join() !== Array.from(res.canFill).join() || ce.join() !== Array.from(res.canEmpty).join()))) { bad++; if (bad < 5) console.log('line mismatch', r, cells, sol); }
  }
}
// 2) accepted puzzles: exactly one picture fits the clues as shown (Enigma: with the code to find, and the given
// letters' lengths shown). 3×4 for every mode; 5×3 for Zebra too (it needs lines with three blocks)
const toks = v => JSON.stringify([v.rowTok, v.colTok]);
// Enigma: letters are named by a code from the picture; the pattern of letters, and the length behind each
const enigma = v => {
  const map = new Map(), lens = [];
  const pattern = JSON.stringify([v.rowTok, v.colTok].map(a => a.map(l => l.map(tk => {
    if (tk.s !== 'e') return tk.v;
    if (!map.has(tk.v)) { map.set(tk.v, map.size); lens.push(v.letters.len[v.letters.name.indexOf(tk.v)]); }
    return map.get(tk.v);
  }))));
  return { pattern, lens };
};
let tried = 0; const acc = {};
for (const [W, H, modes, n] of [[4, 3, ['g', 's', 'z', 'j', 'd', 'e'], 120], [5, 3, ['z'], 150], [5, 3, ['e'], 20]]) {
  const all = [];
  for (let m = 1; m < 1 << (W * H); m++) all.push(Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => ((m >> (y * W + x)) & 1 ? '#' : '.')).join('')));
  for (let t = 0; t < n; t++) {
    // (5×3: pictures with a row of three blocks, so Zebra has something to show)
    const rows = W === 5 ? (() => { let r; do r = all[Math.floor(rnd() * all.length)]; while (!r.some(x => x === '#.#.#')); return r; })() : all[Math.floor(rnd() * all.length)];
    for (const mode of modes) {
      const data = V.variantCheck(mode, rows);
      if (data === null) continue;
      acc[mode + (W === 5 ? '5x3' : '')] = (acc[mode + (W === 5 ? '5x3' : '')] ?? 0) + 1;
      const key = toks(V.buildVariant(mode, rows, data));
      const mine = mode === 'e' ? enigma(V.buildVariant(mode, rows, '')) : null;
      const given = new Set(mode === 'e' && data ? data.split(',').map(Number) : []);
      let count = 0;
      for (const r2 of all) {
        if (mode === 'e') {
          const o = enigma(V.buildVariant(mode, r2, ''));
          if (o.pattern !== mine.pattern) continue;
          // a given letter shows its length: a picture with another length there looks different
          if (mine.lens.every((l, i) => !given.has(l) || o.lens[i] === l)) count++;
          continue;
        }
        if (toks(V.buildVariant(mode, r2, data)) === key) count++;
      }
      tried++;
      if (count !== 1) { bad++; if (bad < 10) console.log('not unique', mode, rows, data, count); }
    }
  }
}
// 3) the starter puzzles per mode, with the time it takes
const t0 = Date.now(), per = {};
for (const lv of (process.env.STARTER ? V.STARTER.levels : [])) for (const z of lv.puzzles.slice(0, +process.env.STARTER)) {
  if (z.colorOnly || z.megaOnly) continue;
  for (const mode of ['g', 's', 'z', 'j', 'd', 'e']) {
    const d = V.variantCheck(mode, z.rows);
    if (d !== null) { per[mode] ??= [0, 0]; per[mode][0]++; if (d && mode !== 'j' && mode !== 'd') per[mode][1]++; }
  }
}
// 4) Zebra: a gap's number greys out once the gap is crossed, not while it is blank (lazy mode still finishes the line)
{
  const rows = ['##.#..###.', '##########'], want = (b, w, what) => { const g = b.rowDone(0).map(Number).join(''); if (g !== w) { bad++; console.log('zebra', what, g, 'not', w); } };
  const board = m => { const b = new V.Board(rows, 'free', undefined, undefined, false, V.buildVariant('z', rows, '')); for (const [i, v] of Object.entries(m)) b.cells[i] = v; b.touch(); return b; };
  const full = { 0: 1, 1: 1, 3: 1, 6: 1, 7: 1, 8: 1 };
  want(board({}), '0000', 'blank'); want(board(full), '1001', 'filled'); want(board({ ...full, 2: 2, 4: 2 }), '1101', 'one gap'); want(board({ ...full, 2: 2, 4: 2, 5: 2 }), '1111', 'all gaps');
  const lazy = board(full); lazy.lazy = true; lazy.crossSolvedLines(); want(lazy, '1111', 'lazy');
}
// 5) Mega pairs: what the numbers of both lines allow, against brute force (their order between the lines isn't shown)
for (let k = 0; k < 250; k++) {
  const n = 6, bits = m => [...Array(n)].map((_, i) => (m >> i) & 1), A = bits(Math.floor(rnd() * 64)), B = bits(Math.floor(rnd() * 64)), items = V.bandItems(A, B), want = V.bandKey(items);
  // (some cells known: rightly, or now and then at random)
  const mark = l => l.map(v => { const r = rnd(); return r < .3 ? v : r < .34 ? 1 - v : -1; }), a = mark(A), b = mark(B);
  const fill = new Uint8Array(12), free = new Uint8Array(12); let any = 0;
  for (let m = 0; m < 4096; m++) {
    const x = bits(m & 63), y = bits(m >> 6);
    if (x.some((v, i) => a[i] >= 0 && a[i] !== v) || y.some((v, i) => b[i] >= 0 && b[i] !== v) || V.bandKey(V.bandItems(x, y)) !== want) continue;
    any++; [...x, ...y].forEach((v, i) => { (v ? fill : free)[i] = 1; });
  }
  const r = V.analyzeBandSeen(items, a, b, v => v === 1, v => v === 0);
  if (r.feasible !== any > 0 || r.canFill.join() !== fill.join() || r.canEmpty.join() !== free.join()) { bad++; console.log('mega pair', A.join(''), B.join(''), a.join(), b.join()); }
}
// 6) Try it: undo reaches back before it, a kept try is one step
{
  const b = new V.Board(['##', '#.'], 'free'), st = () => [...b.cells].join('') + (b.trial ? 't' : ''), want = (w, what) => { if (st() !== w) { bad++; console.log('try it:', what, st(), 'not', w); } };
  const put = (x, y, v) => { b.pushUndo(); b.set(x, y, v); };
  put(0, 0, 1); b.startTrial(); if (!b.trialEmpty()) bad++; b.discardTrial(); want('1000', 'on and off'); b.undo(); want('0000', 'undo after on and off');
  put(0, 0, 1); b.startTrial(); put(1, 0, 1); put(1, 1, 2); b.undo(); b.undo(); want('1000t', 'undo inside'); b.undo(); want('1000', 'undo switches it off'); b.undo(); want('0000', 'and goes on');
  put(0, 0, 1); b.startTrial(); put(1, 0, 1); put(1, 1, 2); b.commitTrial(); want('1102', 'kept'); b.undo(); want('1000', 'kept try is one step'); b.undo(); want('0000', 'before the try');
  put(0, 0, 1); b.startTrial(); put(1, 0, 1); b.discardTrial(); want('1000', 'dropped'); b.undo(); want('0000', 'undo after dropping');
}
console.log('4x4 accepted', acc, 'checked', tried);
console.log('starter per mode [plays, of them mixed]', per, (Date.now() - t0) + ' ms');
console.log(bad ? `${bad} problems` : 'all fine');
