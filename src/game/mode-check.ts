// Which puzzles a mode plays, decided once per game when it is imported and written into the pack: each puzzle's
// `modes` holds a letter per mode it is played in, the pack's `modeGen` the version of each mode's check. Switching
// modes then only reads these letters; nothing is worked out on the device again (the answers travel with the
// pack to the server). A new mode adds an entry to CHECKS; raising a check's version checks every game again.
/** the build's version (worker and worklet are fetched with it) */
declare const __VERSION__: string;
const APP_VERSION = typeof __VERSION__ === 'string' ? __VERSION__ : 'dev';
import type { Pack, PackPuzzle } from '../packs/format';
import { colorOf, colorSolutionCount, oneColor } from './color';
import { generateMega, hasMega, megaText, MEGA_GEN } from './mega';
import { torusCheck } from './torus';
import { puzzleScore } from './difficulty';
import { TORUS_GEN, torusCandidate, torusMark, torusState } from './torus-check';
import { VARIANT_LETTERS, variantCheck, VMode } from './variants';

/** a puzzle as the checks need it (sent to the worker) */
export type CheckPuzzle = Pick<PackPuzzle, 'width' | 'height' | 'rows' | 'color' | 'colorGame' | 'megaOnly' | 'colorOnly' | 'torus' | 'mega'>;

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
  // Mega: the game's own Mega numbers, else the lines MomoGram joins (kept in the pack, so no device works them out);
  // a picture that gets none has no Mega puzzle
  m: { gen: MEGA_GEN, test: z => {
    if (z.colorOnly) return null;
    if (z.mega) return '';
    const m = generateMega(z.rows);
    return m && megaText(m);
  } },
  // the clue variants (game/variants.ts): Sigma, Shuffle, Zebra, Joker, Duo, Enigma
  // (Enigma 2: the given letters' lengths are ruled out for the others, so more puzzles play and fewer letters are given)
  ...Object.fromEntries(VARIANT_LETTERS.map(k => [k, { gen: k === 'e' ? 2 : 1, test: (z: CheckPuzzle) => (z.megaOnly || z.colorOnly ? null : variantCheck(k as VMode, z.rows)) }])),
};
export const MODE_LETTER = { mega: 'm', color: 'c', torus: 't', sigma: 'g', shuffle: 's', zebra: 'z', joker: 'j', duo: 'd', enigma: 'e' } as const;

/** the checks' versions, as written into a pack */
/** the version of the difficulty numbers (PackPuzzle.dr), kept with the checks' versions */
const DR_GEN = 1;
export const modeGens = (): Record<string, number> => ({ ...Object.fromEntries(Object.entries(CHECKS).map(([k, c]) => [k, c.gen])), dr: DR_GEN });
/** the pack's letters can be read as they are (every check ran in its current version) */
export const modesReady = (p: Pack) => !staleChecks(p).length;
/** the checks a pack still needs: all of them for a game just read, only the new or changed ones for an older pack */
export const staleChecks = (p: Pack): string[] => Object.entries(modeGens()).filter(([k, gen]) => p.modeGen?.[k] !== gen).map(([k]) => k);
/** the pack's letters of this mode can be read (its check ran, in whichever version) */
export const modeChecked = (p: Pack, letter: string) => p.modeGen?.[letter] !== undefined;
/** the letters of one puzzle, and the clue variants' data (used on the worker thread too) */
export function puzzleModes(z: CheckPuzzle, only?: string[]): { modes: string; mx?: Record<string, string>; dr?: number[] } {
  let s = '';
  const mx: Record<string, string> = {};
  for (const [k, c] of Object.entries(CHECKS)) {
    if (only && !only.includes(k)) continue;
    try {
      const r = c.test(z);
      if (r === true) s += k;
      else if (typeof r === 'string') { s += k; if (r) mx[k] = r; }
    } catch { /* a broken picture plays no mode */ }
  }
  // the difficulty's raw numbers (the daily is sorted by them on the server)
  let dr: number[] | undefined;
  if (!only || only.includes('dr') || only.includes('t')) try {
    const sc = puzzleScore(z.rows);
    dr = [sc.passes, sc.solvable ? 1 : 0];
    if (only && !only.includes('t') ? z.torus?.startsWith(TORUS_GEN + '+') : s.includes('t')) { const tc = torusCheck(z.rows); if (tc.ok) dr.push(tc.passes); }
  } catch { dr = undefined; }
  return { modes: s, ...(Object.keys(mx).length ? { mx } : {}), ...(dr ? { dr } : {}) };
}

/** writes a puzzle's answers into it; with `only`, the other checks' letters and data stay as they are */
export function applyModes(z: PackPuzzle, r: ReturnType<typeof puzzleModes> | undefined, only?: string[]) {
  const got = r?.modes ?? '', was = only ? z.modes ?? '' : '';
  const m = Object.keys(CHECKS).filter(k => (!only || only.includes(k) ? got : was).includes(k)
    // (a colour picture in one colour only is no Color puzzle: packs made before 0.69.2 may still say so)
    && !(k === 'c' && z.color && !z.colorOnly && oneColor(z))).join('');
  const mx: Record<string, string> = {};
  for (const k of Object.keys(CHECKS)) { const v = (!only || only.includes(k) ? r?.mx : z.mx)?.[k]; if (v) mx[k] = v; }
  if (m) z.modes = m; else delete z.modes;
  if (Object.keys(mx).length) z.mx = mx; else delete z.mx;
  if (r?.dr) z.dr = r.dr; else if (!only) delete z.dr;
  if (torusCandidate(z)) z.torus = torusMark(z.rows, m.includes('t'));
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
      const w = new Worker('torus.js?v=' + APP_VERSION);
      w.addEventListener('message', (e: MessageEvent<{ id: number; modes?: Answer[] }>) => { if (e.data.modes) { waiting.get(e.data.id)?.(e.data.modes); waiting.delete(e.data.id); } });
      // a worker that failed: all of them go (made again for the next pack), what they had is checked here
      w.addEventListener('error', () => dropPool());
      return w;
    });
  } catch { pool = null; }
  return pool;
}
function dropPool() {
  for (const w of pool ?? []) w.terminate();
  pool = undefined;
  for (const [id, done] of waiting) { waiting.delete(id); done([]); }
}
/** a part of 20 puzzles a worker hasn't answered in this time: it is stuck, the part is checked here (the result
 *  is the same: every check is deterministic) */
const PART_WAIT = 5 * 60_000;
const slim = (z: PackPuzzle): CheckPuzzle => ({ width: z.width, height: z.height, rows: z.rows, color: z.color, colorGame: z.colorGame, megaOnly: z.megaOnly, colorOnly: z.colorOnly, torus: z.torus, mega: z.mega });
async function checkMany(zs: PackPuzzle[], slot: number, only: string[]): Promise<Answer[]> {
  const ws = getPool();
  if (ws?.length) {
    const w = ws[slot % ws.length];
    const r = await new Promise<Answer[]>(res => {
      const id = nextId++;
      const timer = setTimeout(() => { if (waiting.has(id)) dropPool(); }, PART_WAIT);
      waiting.set(id, a => { clearTimeout(timer); res(a); });
      w.postMessage({ id, puzzles: zs.map(slim), only });
    });
    if (r.length === zs.length) return r;
  }
  const out: Answer[] = [];
  for (const z of zs) {
    out.push(puzzleModes(z, only));
    if (out.length % 5 === 0) await new Promise(r => setTimeout(r, 0));
  }
  return out;
}
const megaKnown = new Map<string, Promise<boolean>>();
/** whether a puzzle has Mega numbers: the game's own, or some MomoGram finds (worked out on a worker) */
export function megaPlays(z: Pick<PackPuzzle, 'rows' | 'mega' | 'mx'>): Promise<boolean> {
  if (z.mega || z.mx?.m) return Promise.resolve(true);
  const key = z.rows.join('/');
  let p = megaKnown.get(key);
  if (!p) {
    p = (async () => {
      const w = getPool()?.[0];
      if (w) {
        const r = await new Promise<Answer[]>(res => { const id = nextId++; waiting.set(id, res); w.postMessage({ id, mega: z.rows }); });
        if (r.length) return r[0].modes === 'm';
      }
      return hasMega(z.rows);
    })();
    megaKnown.set(key, p);
  }
  return p;
}
/** how far the checks of the pack being imported are (packs.ts shows it) */
export let modeProgress: { done: number; total: number } | null = null;

/**
 * Checks a pack's puzzles for every mode and writes the letters, the clue variants' data and the Torus marks older
 * versions of MomoGram read into it. false when the pack was ready already or `stillWanted` said stop.
 */
export async function checkPackModes(p: Pack, stillWanted: () => boolean = () => true, onProgress?: (done: number, total: number) => void): Promise<boolean> {
  const only = staleChecks(p);
  if (!only.length) return false;
  const all = p.levels.flatMap(l => l.puzzles);
  const parts: PackPuzzle[][] = [];
  for (let i = 0; i < all.length; i += 20) parts.push(all.slice(i, i + 20));
  let next = 0, done = 0, stop = false;
  modeProgress = { done: 0, total: all.length };
  const lane = async (slot: number) => {
    while (!stop && next < parts.length) {
      if (!stillWanted()) { stop = true; return; }
      const part = parts[next++], r = await checkMany(part, slot, only);
      part.forEach((z, k) => applyModes(z, r[k], only));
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
