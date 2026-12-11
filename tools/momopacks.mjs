// Makes the .momopack files of a whole dump folder on the command line, with every CPU core: the same packs the
// app's "Add a folder" makes (all importers, regional versions merged, every mode checked), written to a folder.
// In the app they are then added with "Add games or packs" in seconds, without the long checks.
//
//   node tools/momopacks.mjs <dump folder> <output folder> [--jobs N]
//   (or tools/momopacks.sh / tools/momopacks.cmd)
//
// Needs Node 20+ and `npm install` in the repository. .7z and .rar archives need 7-Zip on the PATH (7z, 7za or 7zz;
// on Windows also its usual install folder); .zip needs nothing. The mode checks run on the CPU (one worker per
// core, minus one); a GPU would not help them (they are branching searches, not number crunching).
import { mkdirSync, readFileSync, writeFileSync, statSync, readdirSync, rmSync, mkdtempSync, existsSync } from 'fs';
import { basename, dirname, join, relative, resolve, sep } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { tmpdir, cpus } from 'os';
import { Worker } from 'worker_threads';
import { spawnSync } from 'child_process';

const args = process.argv.slice(2);
const ji = args.indexOf('--jobs');
const jobs = ji >= 0 ? Math.max(1, +args.splice(ji, 2)[1] || 1) : Math.max(1, cpus().length - 1);
const makeCore = args.indexOf('--make-core');
const coreOut = makeCore >= 0 ? args.splice(makeCore, 2)[1] : null;
const [input, output] = args;
if (makeCore < 0 && (!input || !output)) { console.log('usage: node tools/momopacks.mjs <dump folder> <output folder> [--jobs N]'); process.exit(1); }
if (output) mkdirSync(output, { recursive: true });

// ---- the app's code, bundled for Node (with the little a browser has that it touches on loading)
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shim = `
const mem = new Map();
globalThis.localStorage ??= { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k), key: i => [...mem.keys()][i] ?? null, get length() { return mem.size; }, clear: () => mem.clear() };
globalThis.window ??= globalThis;
globalThis.addEventListener ??= () => {};
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {}, addListener() {} });
`;
const work = mkdtempSync(join(tmpdir(), 'momopacks-'));
// A ready-made core next to this script (the packaged tool) is used as it is; otherwise the app's code is bundled now.
const ready = join(dirname(fileURLToPath(import.meta.url)), 'momopacks-core.mjs');
const core = makeCore >= 0 ? resolve(coreOut) : existsSync(ready) ? ready : join(work, 'core.mjs');
if (core !== ready) await (await import('esbuild')).build({
  stdin: { contents: `import './src/packs/importers/all';
export { importFileSet } from './src/packs/importers/index';
export { readEntries, momopackName } from './src/packs/io';
export { mergePacks } from './src/packs/format';
export { puzzleModes, modeGens } from './src/game/mode-check';
export { torusMark, torusCandidate } from './src/game/torus-check';
export { makeZip, unzipAll } from './src/util/files';`, resolveDir: root, loader: 'ts' },
  banner: { js: shim }, bundle: true, platform: 'node', format: 'esm', outfile: core, logLevel: 'error',
  external: ['libarchive.js'], define: { 'import.meta.env': '{}' },
});
if (makeCore >= 0) { console.log('core written: ' + core); process.exit(0); }
const C = await import(pathToFileURL(core).href);
const workerFile = join(work, 'worker.mjs');
writeFileSync(workerFile, `import { parentPort } from 'worker_threads';
const C = await import(${JSON.stringify(pathToFileURL(core).href)});
parentPort.on('message', ({ id, puzzles }) => parentPort.postMessage({ id, modes: puzzles.map(z => C.puzzleModes(z)) }));`);

// ---- the workers: the mode checks of every puzzle
const pool = Array.from({ length: jobs }, () => new Worker(workerFile));
let nextId = 1;
const waiting = new Map();
for (const w of pool) w.on('message', m => { waiting.get(m.id)?.(m.modes); waiting.delete(m.id); });
const ask = (w, puzzles) => new Promise(res => { const id = nextId++; waiting.set(id, res); w.postMessage({ id, puzzles }); });
async function checkModes(p) {
  const all = p.levels.flatMap(l => l.puzzles);
  const parts = [];
  for (let i = 0; i < all.length; i += 20) parts.push(all.slice(i, i + 20));
  let next = 0, done = 0;
  const t0 = Date.now();
  await Promise.all(pool.map(async w => {
    while (next < parts.length) {
      const part = parts[next++];
      const r = await ask(w, part.map(z => ({ width: z.width, height: z.height, rows: z.rows, color: z.color, colorGame: z.colorGame, megaOnly: z.megaOnly, colorOnly: z.colorOnly, torus: z.torus })));
      part.forEach((z, k) => {
        const m = r[k]?.modes ?? '';
        if (m) z.modes = m; else delete z.modes;
        if (r[k]?.mx) z.mx = r[k].mx; else delete z.mx;
        if (C.torusCandidate(z)) z.torus = C.torusMark(z.rows, m.includes('t'));
      });
      done += part.length;
      process.stdout.write(`\r    modes ${done}/${all.length} (${Math.round((Date.now() - t0) / 1000)} s)   `);
    }
  }));
  process.stdout.write('\n');
  p.modeGen = C.modeGens();
}

// ---- reading the folder (as the app's "Add a folder": games that are folders, then every file on its own)
const walk = (d, pre = '') => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name), pre + e.name + '/') : [pre + e.name]);
const base = resolve(input);
const names = walk(base);
const inside = n => { const full = resolve(base, n); return full.startsWith(base + sep) || full === base ? full : null; };
const packs = new Map();
const add = ps => { for (const p of ps) packs.set(p.id, packs.has(p.id) ? C.mergePacks(packs.get(p.id), p) : p); };
const log = (n, msg) => console.log(`${n}: ${msg}`);
console.log(`${names.length} files in ${base}, ${jobs} workers`);
const set = await C.importFileSet({ names, get: async n => { const f = inside(n); return f ? new Uint8Array(readFileSync(f)) : undefined; }, size: n => { const f = inside(n); return f ? statSync(f).size : undefined; } },
  async r => { log(r.file, r.ok ? '✓ ' + r.packs.map(p => p.id).join(', ') : '✕ ' + r.message); if (r.ok) add(r.packs); }, []);
const loose = names.filter(n => /\.(gb|gbc|gba|sfc|smc|bs|nds|srl|3ds|cci|cxi|cia|app|hex|apk|xapk|apkm|apks|zip|7z|rar|momopack)$/i.test(n) && !set.used(n));

// 7-Zip for .7z / .rar
const sevenZip = [join(dirname(fileURLToPath(import.meta.url)), '7za.exe'), '7z', '7za', '7zz', 'C:\\Program Files\\7-Zip\\7z.exe', 'C:\\Program Files (x86)\\7-Zip\\7z.exe'].find(b => { try { return spawnSync(b, ['i'], { stdio: 'ignore' }).status === 0; } catch { return false; } });
function entriesOf(n) {
  const full = inside(n), data = new Uint8Array(readFileSync(full));
  if (/\.zip$/i.test(n)) { try { return C.unzipAll(data); } catch { /* not a plain zip: 7-Zip below */ } }
  if (/\.(zip|7z|rar)$/i.test(n)) {
    if (!sevenZip) throw new Error('needs 7-Zip (7z) on the PATH');
    const dir = mkdtempSync(join(work, 'x-'));
    const r = spawnSync(sevenZip, ['x', '-y', '-o' + dir, full], { stdio: 'ignore' });
    if (r.status !== 0) { rmSync(dir, { recursive: true, force: true }); throw new Error('7-Zip could not open it'); }
    const out = walk(dir).map(m => ({ name: m, data: new Uint8Array(readFileSync(join(dir, m))) }));
    rmSync(dir, { recursive: true, force: true });
    return out;
  }
  return [{ name: basename(n), data }];
}
for (const n of loose) {
  try {
    const r = await C.readEntries(entriesOf(n), 'en', k => k, []);
    if (r.made.length) { add(r.made); log(n, '✓ ' + r.made.map(p => p.id).join(', ')); }
    else log(n, r.msgs.join(' · ') || '✕ not supported');
  } catch (e) { log(n, '✕ ' + (e.message || e)); }
}

// ---- checks and files: one .momopack per game
const rev = Date.now();
for (const [id, p] of packs) {
  const n = p.levels.reduce((a, l) => a + l.puzzles.length, 0);
  console.log(`${id}: ${n} puzzles`);
  await checkModes(p);
  const per = {};
  for (const l of p.levels) for (const z of l.puzzles) for (const k of z.modes ?? '') per[k] = (per[k] ?? 0) + 1;
  console.log('    per mode ' + JSON.stringify(per));
  p.rev = rev;
  const { assets, ...rest } = p;
  const entries = [{ name: 'pack.json', text: JSON.stringify(rest) }, ...(assets ?? []).map(a => ({ name: 'assets/' + a.name, data: a.data }))];
  writeFileSync(join(output, C.momopackName(p)), C.makeZip(entries));
  packs.delete(id);
}
for (const w of pool) await w.terminate();
rmSync(work, { recursive: true, force: true });
console.log('done: the .momopack files are in ' + resolve(output));
