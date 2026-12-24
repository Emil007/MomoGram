// Makes the .momopack files of a whole dump folder on the command line, with every CPU core: the same packs the
// app's "Add a folder" makes (all importers, regional versions merged, every mode checked), written to a folder.
// A folder of .momopack files works too: they are brought up to date, without the games.
// In the app they are then added with "Add games or packs" in seconds, without the long checks.
//
//   node tools/momopacks.mjs <dump folder> <output folder> [--jobs N]
//   (or tools/momopacks.sh / tools/momopacks.cmd)
//
// Needs Node 20+ and `npm install` in the repository. .7z and .rar archives need 7-Zip on the PATH (7z, 7za or 7zz;
// on Windows also its usual install folder); .zip needs nothing. The mode checks run on the CPU (one worker per
// core, minus one); a GPU would not help them (they are branching searches, not number crunching).
import { mkdirSync, readFileSync, writeFileSync, statSync, lstatSync, readdirSync, rmSync, mkdtempSync, existsSync } from 'fs';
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
export { mergePacks, slimIcon } from './src/packs/format';
export { puzzleModes, modeGens, staleChecks, applyModes } from './src/game/mode-check';
export { makeZip, unzipAll } from './src/util/files';`, resolveDir: root, loader: 'ts' },
  banner: { js: shim }, bundle: true, platform: 'node', format: 'esm', outfile: core, logLevel: 'error',
  external: ['libarchive.js'], define: { 'import.meta.env': '{}' },
});
if (makeCore >= 0) { console.log('core written: ' + core); process.exit(0); }
const C = await import(pathToFileURL(core).href);
const workerFile = join(work, 'worker.mjs');
writeFileSync(workerFile, `import { parentPort } from 'worker_threads';
const C = await import(${JSON.stringify(pathToFileURL(core).href)});
parentPort.on('message', ({ id, puzzles, only }) => parentPort.postMessage({ id, modes: puzzles.map(z => C.puzzleModes(z, only)) }));`);

// ---- the workers: the mode checks of every puzzle. A worker that fails or hangs is replaced; its part is then
// checked here (the checks are deterministic: the same answer either way)
const PART_WAIT = 10 * 60_000;
let nextId = 1;
const waiting = new Map(); // id → { res, worker }
function spawn() {
  const w = new Worker(workerFile);
  w.on('message', m => { const q = waiting.get(m.id); if (q) { clearTimeout(q.timer); waiting.delete(m.id); q.res(m.modes); } });
  const lost = () => { for (const [id, q] of waiting) if (q.worker === w) { clearTimeout(q.timer); waiting.delete(id); q.res(null); } };
  w.on('error', e => { console.log('\n    (a worker failed: ' + (e?.message || e) + ')'); lost(); });
  w.on('exit', lost);
  return w;
}
const pool = Array.from({ length: jobs }, spawn);
const ask = (slot, puzzles, only) => new Promise(res => {
  const id = nextId++, worker = pool[slot];
  const timer = setTimeout(() => { console.log('\n    (a worker took too long: started again)'); void worker.terminate(); }, PART_WAIT);
  waiting.set(id, { res, worker, timer });
  worker.postMessage({ id, puzzles, only });
}).then(r => {
  if (r) return r;
  pool[slot] = spawn();
  return puzzles.map(z => C.puzzleModes(z, only));
});
async function checkModes(p) {
  // (a .momopack made before keeps its answers: only the checks that are new since then run)
  const only = C.staleChecks(p);
  if (!only.length) return;
  const all = p.levels.flatMap(l => l.puzzles);
  const parts = [];
  for (let i = 0; i < all.length; i += 20) parts.push(all.slice(i, i + 20));
  let next = 0, done = 0;
  const t0 = Date.now();
  await Promise.all(pool.map(async (_, slot) => {
    while (next < parts.length) {
      const part = parts[next++];
      const r = await ask(slot, part.map(z => ({ width: z.width, height: z.height, rows: z.rows, color: z.color, colorGame: z.colorGame, megaOnly: z.megaOnly, colorOnly: z.colorOnly, torus: z.torus, mega: z.mega })), only);
      part.forEach((z, k) => C.applyModes(z, r[k], only));
      done += part.length;
      process.stdout.write(`\r    modes ${done}/${all.length} (${Math.round((Date.now() - t0) / 1000)} s)   `);
    }
  }));
  process.stdout.write('\n');
  p.modeGen = C.modeGens();
}

// ---- reading the folder (as the app's "Add a folder": games that are folders, then every file on its own)
// (real files and folders only: a link could point anywhere, /dev/zero or files outside the folder)
const walk = (d, pre = '') => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name), pre + e.name + '/') : e.isFile() ? [pre + e.name] : []);
const base = resolve(input);
const names = walk(base);
const inside = n => { const full = resolve(base, n); return full.startsWith(base + sep) || full === base ? full : null; };
// every game read goes to disk at once (its music isn't kept in memory until the end); a later file of the same
// game (another region) is merged into it there
const packs = new Map(); // id → file in the work folder
const held = join(work, 'packs');
mkdirSync(held, { recursive: true });
const keep = p => {
  const f = packs.get(p.id) ?? join(held, packs.size + '.zip');
  const { assets, ...rest } = p;
  writeFileSync(f, C.makeZip([{ name: 'pack.json', text: JSON.stringify(rest) }, ...(assets ?? []).map(a => ({ name: 'assets/' + a.name, data: a.data }))]));
  packs.set(p.id, f);
};
const load = f => {
  const es = C.unzipAll(new Uint8Array(readFileSync(f)));
  const p = JSON.parse(new TextDecoder().decode(es.find(e => e.name === 'pack.json').data));
  const assets = es.filter(e => e.name.startsWith('assets/')).map(e => ({ name: e.name.slice(7), data: e.data }));
  if (assets.length) p.assets = assets;
  return p;
};
const add = ps => { for (const p of ps) keep(packs.has(p.id) ? C.mergePacks(load(packs.get(p.id)), p) : p); };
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
    // no more than a game can be: an archive that unpacks to far more (a bomb) is refused
    const files = walk(dir);
    const total = files.reduce((a, m) => a + lstatSync(join(dir, m)).size, 0);
    if (total > Math.max(16 * statSync(full).size, 1 << 30) || total > 16 * 2 ** 30) { rmSync(dir, { recursive: true, force: true }); throw new Error('unpacks to far more than it holds'); }
    const out = files.map(m => ({ name: m, data: new Uint8Array(readFileSync(join(dir, m))) }));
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
for (const [id, f] of packs) {
  const p = load(f);
  const n = p.levels.reduce((a, l) => a + l.puzzles.length, 0);
  console.log(`${id}: ${n} puzzles`);
  await checkModes(p);
  if (p.icon) p.icon = C.slimIcon(p.icon);
  const per = {};
  for (const l of p.levels) for (const z of l.puzzles) for (const k of z.modes ?? '') per[k] = (per[k] ?? 0) + 1;
  console.log('    per mode ' + JSON.stringify(per));
  p.rev = rev;
  const { assets, ...rest } = p;
  const entries = [{ name: 'pack.json', text: JSON.stringify(rest) }, ...(assets ?? []).map(a => ({ name: 'assets/' + a.name, data: a.data }))];
  writeFileSync(join(output, C.momopackName(p)), C.makeZip(entries));
  rmSync(f, { force: true });
}
for (const w of pool) await w.terminate();
rmSync(work, { recursive: true, force: true });
console.log('done: the .momopack files are in ' + resolve(output));
