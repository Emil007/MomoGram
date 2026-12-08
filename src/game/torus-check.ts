// Which puzzles are played in Torus mode. Every picture is checked once (game/torus.ts: the torus numbers lead to
// it without guessing) and the answer is written into the pack: `PackPuzzle.torus` holds the check's version and a
// hash of the picture, so a changed picture or a newer check is seen as unchecked. A game is checked when it is
// imported; games imported before Torus mode existed are checked in the background, one at a time, on a worker
// thread. A checked game gets a new revision, so it can be uploaded and other players' devices get the answers
// with it instead of checking again.
import type { Pack, PackPuzzle } from '../packs/format';
import { torusCheck } from './torus';

/** version of the check: raised when its rule changes, so every picture is checked again */
export const TORUS_GEN = 1;

/** the picture's hash in the mark (FNV-1a over its rows) */
function pictureHash(rows: string[]): string {
  let h = 2166136261;
  const s = rows.join('/');
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
/** the mark a puzzle gets: check version, the answer, the picture's hash */
export const torusMark = (rows: string[], ok: boolean) => TORUS_GEN + (ok ? '+' : '-') + pictureHash(rows);
const mark = torusMark;

/** puzzles that are checked at all (the games' Mega-only and colour-only puzzles stay in their modes) */
export const torusCandidate = (z: PackPuzzle) => !z.megaOnly && !z.colorOnly;

/** true: played in Torus mode; false: not; undefined: not checked yet (for this picture and this check) */
export function torusState(z: PackPuzzle): boolean | undefined {
  const m = z.torus;
  if (typeof m !== 'string' || !torusCandidate(z)) return torusCandidate(z) ? undefined : false;
  const gen = String(TORUS_GEN);
  if (!m.startsWith(gen) || m.length < gen.length + 2) return undefined;
  const sign = m[gen.length], hash = m.slice(gen.length + 1);
  if ((sign !== '+' && sign !== '-') || hash !== pictureHash(z.rows)) return undefined;
  return sign === '+';
}

/** puzzles of a pack still to check */
export const uncheckedTorus = (p: Pack) => p.levels.flatMap(l => l.puzzles.filter(z => torusCandidate(z) && torusState(z) === undefined));

// ---- the worker (inline when there is none: command-line tools, old browsers)
let worker: Worker | null | undefined;
let nextId = 1;
const waiting = new Map<number, (ok: boolean[]) => void>();
function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = typeof Worker === 'undefined' ? null : new Worker('torus.js');
    worker?.addEventListener('message', (e: MessageEvent<{ id: number; ok: boolean[] }>) => { waiting.get(e.data.id)?.(e.data.ok); waiting.delete(e.data.id); });
    worker?.addEventListener('error', () => { worker = null; for (const [id, done] of waiting) { waiting.delete(id); done([]); } });
  } catch { worker = null; }
  return worker;
}
async function checkMany(pictures: string[][]): Promise<boolean[]> {
  const w = getWorker();
  if (w) {
    const ok = await new Promise<boolean[]>(res => { const id = nextId++; waiting.set(id, res); w.postMessage({ id, pictures }); });
    if (ok.length === pictures.length) return ok;
  }
  // no worker (or it failed): here, a few at a time so the page keeps answering
  const out: boolean[] = [];
  for (const rows of pictures) {
    out.push(torusCheck(rows).ok);
    if (out.length % 20 === 0) await new Promise(r => setTimeout(r, 0));
  }
  return out;
}

/** checks every unchecked puzzle of a pack and writes the marks into it; false when there was nothing to check */
export async function checkPackTorus(p: Pack, stillWanted: () => boolean = () => true): Promise<boolean> {
  const todo = uncheckedTorus(p);
  if (!todo.length) return false;
  for (let i = 0; i < todo.length; i += 100) {
    if (!stillWanted()) return false;
    const part = todo.slice(i, i + 100), ok = await checkMany(part.map(z => z.rows));
    part.forEach((z, k) => { z.torus = mark(z.rows, ok[k]); });
  }
  return true;
}

/** carries the marks of a stored pack over to a newly read version of it (same puzzle, same picture) */
export function keepTorusMarks(fresh: Pack, old: Pack) {
  const had = new Map<string, string>();
  for (const l of old.levels) for (const z of l.puzzles) if (z.torus) had.set(z.id, z.torus);
  for (const l of fresh.levels) for (const z of l.puzzles) {
    const m = had.get(z.id);
    if (m && !z.torus) { z.torus = m; if (torusState(z) === undefined) delete z.torus; }
  }
}

/**
 * The background check of stored games: one game after the other, the first one still unchecked. `packs()` gives
 * the current list (it changes with imports). `decide` says per game what to do: check it and give it a new
 * revision ("bump": a game only this device has, or the player who brings the answers to the server), check it
 * and keep its revision ("keep": the answers are used here, but the server copy stays the one everybody has), or
 * leave it ("skip": the server has a newer version with the answers, to be downloaded instead). `save` stores a
 * checked game; `checked` tells the app to show its Torus puzzles. Started again after an import.
 */
export type TorusPlan = 'bump' | 'keep' | 'skip';
let running = false;
export async function runTorusChecks(packs: () => Pack[], decide: (p: Pack) => Promise<TorusPlan>, save: (p: Pack, bump: boolean) => Promise<void>, checked: (p: Pack) => void) {
  if (running) return;
  running = true;
  const skipped = new Set<Pack>();
  try {
    for (;;) {
      const p = packs().find(x => !skipped.has(x) && uncheckedTorus(x).length);
      if (!p) break;
      const plan = await decide(p);
      if (plan === 'skip') { skipped.add(p); continue; }
      const done = await checkPackTorus(p, () => packs().includes(p));
      // the game was replaced meanwhile (imported again, updated): its new version is checked next round
      if (!done || !packs().includes(p)) continue;
      await save(p, plan === 'bump');
      checked(p);
      await new Promise(r => setTimeout(r, 50));
    }
  } finally { running = false; }
}
