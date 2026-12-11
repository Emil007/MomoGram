// Which puzzles a mode plays, decided once per game when it is imported and written into the pack: each puzzle's
// `modes` holds a letter per mode it is played in, the pack's `modeGen` the version of each mode's check. Switching
// modes then only reads these letters; nothing is worked out on the device again (the answers travel with the
// pack to the server). A new mode adds an entry to CHECKS; raising a check's version checks every game again.
import type { Pack, PackPuzzle } from '../packs/format';
import { colorOf, colorSolutionCount } from './color';
import { torusCheck } from './torus';
import { TORUS_GEN, torusCandidate, torusMark, torusState } from './torus-check';

/** a puzzle as the checks need it (sent to the worker) */
export type CheckPuzzle = Pick<PackPuzzle, 'width' | 'height' | 'rows' | 'color' | 'colorGame' | 'megaOnly' | 'colorOnly' | 'torus'>;

interface Check { gen: number; test: (z: CheckPuzzle) => boolean }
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
};
export const MODE_LETTER = { color: 'c', torus: 't' } as const;

/** the checks' versions, as written into a pack */
export const modeGens = (): Record<string, number> => Object.fromEntries(Object.entries(CHECKS).map(([k, c]) => [k, c.gen]));
/** the pack's letters can be read as they are (every check ran in its current version) */
export const modesReady = (p: Pack) => !!p.modeGen && Object.entries(CHECKS).every(([k, c]) => p.modeGen![k] === c.gen);
/** the letters of one puzzle (used on the worker thread too) */
export function puzzleModes(z: CheckPuzzle): string {
  let s = '';
  for (const [k, c] of Object.entries(CHECKS)) { try { if (c.test(z)) s += k; } catch { /* a broken picture plays no mode */ } }
  return s;
}

// ---- the worker (inline when there is none: command-line tools, old browsers)
let worker: Worker | null | undefined;
let nextId = 1;
const waiting = new Map<number, (r: string[]) => void>();
function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = typeof Worker === 'undefined' ? null : new Worker('torus.js');
    worker?.addEventListener('message', (e: MessageEvent<{ id: number; modes?: string[] }>) => { if (e.data.modes) { waiting.get(e.data.id)?.(e.data.modes); waiting.delete(e.data.id); } });
    worker?.addEventListener('error', () => { worker = null; for (const [id, done] of waiting) { waiting.delete(id); done([]); } });
  } catch { worker = null; }
  return worker;
}
const slim = (z: PackPuzzle): CheckPuzzle => ({ width: z.width, height: z.height, rows: z.rows, color: z.color, colorGame: z.colorGame, megaOnly: z.megaOnly, colorOnly: z.colorOnly, torus: z.torus });
async function checkMany(zs: PackPuzzle[]): Promise<string[]> {
  const w = getWorker();
  if (w) {
    const r = await new Promise<string[]>(res => { const id = nextId++; waiting.set(id, res); w.postMessage({ id, puzzles: zs.map(slim) }); });
    if (r.length === zs.length) return r;
  }
  const out: string[] = [];
  for (const z of zs) {
    out.push(puzzleModes(z));
    if (out.length % 20 === 0) await new Promise(r => setTimeout(r, 0));
  }
  return out;
}

/**
 * Checks a pack's puzzles for every mode and writes the letters (and the Torus marks older versions of MomoGram
 * read) into it. false when the pack was ready already or `stillWanted` said stop.
 */
export async function checkPackModes(p: Pack, stillWanted: () => boolean = () => true): Promise<boolean> {
  if (modesReady(p)) return false;
  const all = p.levels.flatMap(l => l.puzzles);
  for (let i = 0; i < all.length; i += 200) {
    if (!stillWanted()) return false;
    const part = all.slice(i, i + 200), r = await checkMany(part);
    part.forEach((z, k) => {
      const m = r[k] ?? '';
      if (m) z.modes = m; else delete z.modes;
      if (torusCandidate(z)) z.torus = torusMark(z.rows, m.includes('t'));
    });
  }
  p.modeGen = modeGens();
  return true;
}
