// Which puzzles a mode plays, decided once per game when it is imported and written into the pack: each puzzle's
// `modes` holds a letter per mode it is played in, the pack's `modeGen` the version of each mode's check. Switching
// modes then only reads these letters; nothing is worked out on the device again (the answers travel with the
// pack to the server). A new mode adds an entry to CHECKS; raising a check's version checks every game again.
import type { Pack, PackPuzzle } from '../packs/format';
import { colorOf, colorSolutionCount } from './color';
import { torusCheck } from './torus';
import { TORUS_GEN, torusCandidate, torusMark, torusState } from './torus-check';
import { VARIANT_LETTERS, variantCheck, VMode } from './variants';

/** a puzzle as the checks need it (sent to the worker) */
export type CheckPuzzle = Pick<PackPuzzle, 'width' | 'height' | 'rows' | 'color' | 'colorGame' | 'megaOnly' | 'colorOnly' | 'torus'>;

/** true / false, or for the clue variants the mode's data for PackPuzzle.mx (null: not played; "" played as it is) */
interface Check { gen: number; test: (z: CheckPuzzle) => boolean | string | null }
export const CHECKS: Record<string, Check> = {
  // Color: the game's own colour puzzles; a colour picture of a game (few colours) when it has exactly one solution
  // as a colour puzzle (the solver's step budget makes every device decide the same)
  c: { gen: 1, test: z => {
    if (z.megaOnly) return false;
    const cp = colorOf(z as PackPuzzle);
    if (!cp) return false;
    return !!z.colorGame || colorSolutionCount(cp, 30000) === 1;
  } },
  // Torus: the torus numbers lead to the picture without guessing (an answer already in the pack is kept)
  t: { gen: TORUS_GEN, test: z => {
    if (!torusCandidate(z as PackPuzzle)) return false;
    const known = torusState(z as PackPuzzle);
    return known ?? torusCheck(z.rows).ok;
  } },
  // the clue variants (game/variants.ts): Sigma, Shuffle, Zebra, Joker, Duo, Enigma
  ...Object.fromEntries(VARIANT_LETTERS.map(k => [k, { gen: 1, test: (z: CheckPuzzle) => (z.megaOnly || z.colorOnly ? null : variantCheck(k as VMode, z.rows)) }])),
};
export const MODE_LETTER = { color: 'c', torus: 't', sigma: 'g', shuffle: 's', zebra: 'z', joker: 'j', duo: 'd', enigma: 'e' } as const;

/** the checks' versions, as written into a pack */
export const modeGens = (): Record<string, number> => Object.fromEntries(Object.entries(CHECKS).map(([k, c]) => [k, c.gen]));
/** the pack's letters can be read as they are (every check ran in its current version) */
export const modesReady = (p: Pack) => !!p.modeGen && Object.entries(CHECKS).every(([k, c]) => p.modeGen![k] === c.gen);
/** the letters of one puzzle, and the clue variants' data (used on the worker thread too) */
export function puzzleModes(z: CheckPuzzle): { modes: string; mx?: Record<string, string> } {
  let s = '';
  const mx: Record<string, string> = {};
  for (const [k, c] of Object.entries(CHECKS)) {
    try {
      const r = c.test(z);
      if (r === true) s += k;
      else if (typeof r === 'string') { s += k; if (r) mx[k] = r; }
    } catch { /* a broken picture plays no mode */ }
  }
  return Object.keys(mx).length ? { modes: s, mx } : { modes: s };
}

// ---- the workers (several: checking every mode of every puzzle of a big game takes a while; inline when there are
// none: command-line tools, old browsers)
type Answer = ReturnType<typeof puzzleModes>;
let pool: Worker[] | null | undefined;
let nextId = 1;
const waiting = new Map<number, (r: Answer[]) => void>();
function getPool(): Worker[] | null {
  if (pool !== undefined) return pool;
  try {
    if (typeof Worker === 'undefined') return (pool = null);
    const n = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 1));
    pool = Array.from({ length: n }, () => {
      const w = new Worker('torus.js');
      w.addEventListener('message', (e: MessageEvent<{ id: number; modes?: Answer[] }>) => { if (e.data.modes) { waiting.get(e.data.id)?.(e.data.modes); waiting.delete(e.data.id); } });
      w.addEventListener('error', () => { pool = null; for (const [id, done] of waiting) { waiting.delete(id); done([]); } });
      return w;
    });
  } catch { pool = null; }
  return pool;
}
const slim = (z: PackPuzzle): CheckPuzzle => ({ width: z.width, height: z.height, rows: z.rows, color: z.color, colorGame: z.colorGame, megaOnly: z.megaOnly, colorOnly: z.colorOnly, torus: z.torus });
async function checkMany(zs: PackPuzzle[], slot: number): Promise<Answer[]> {
  const ws = getPool();
  if (ws?.length) {
    const w = ws[slot % ws.length];
    const r = await new Promise<Answer[]>(res => { const id = nextId++; waiting.set(id, res); w.postMessage({ id, puzzles: zs.map(slim) }); });
    if (r.length === zs.length) return r;
  }
  const out: Answer[] = [];
  for (const z of zs) {
    out.push(puzzleModes(z));
    if (out.length % 5 === 0) await new Promise(r => setTimeout(r, 0));
  }
  return out;
}
/** how far the checks of the pack being imported are (packs.ts shows it) */
export let modeProgress: { done: number; total: number } | null = null;

/**
 * Checks a pack's puzzles for every mode and writes the letters, the clue variants' data and the Torus marks older
 * versions of MomoGram read into it. false when the pack was ready already or `stillWanted` said stop.
 */
export async function checkPackModes(p: Pack, stillWanted: () => boolean = () => true, onProgress?: (done: number, total: number) => void): Promise<boolean> {
  if (modesReady(p)) return false;
  const all = p.levels.flatMap(l => l.puzzles);
  const parts: PackPuzzle[][] = [];
  for (let i = 0; i < all.length; i += 20) parts.push(all.slice(i, i + 20));
  let next = 0, done = 0, stop = false;
  modeProgress = { done: 0, total: all.length };
  const lane = async (slot: number) => {
    while (!stop && next < parts.length) {
      if (!stillWanted()) { stop = true; return; }
      const part = parts[next++], r = await checkMany(part, slot);
      part.forEach((z, k) => {
        const m = r[k]?.modes ?? '';
        if (m) z.modes = m; else delete z.modes;
        if (r[k]?.mx) z.mx = r[k].mx; else delete z.mx;
        if (torusCandidate(z)) z.torus = torusMark(z.rows, m.includes('t'));
      });
      done += part.length;
      modeProgress = { done, total: all.length };
      onProgress?.(done, all.length);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, getPool()?.length ?? 1) }, (_, i) => lane(i)));
  modeProgress = null;
  if (stop) return false;
  p.modeGen = modeGens();
  return true;
}
