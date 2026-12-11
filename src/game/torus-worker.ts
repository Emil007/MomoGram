// The mode checks on their own thread (built as torus.js): checking every picture of a big game takes seconds, which
// must not stop the menus. Gets { id, puzzles } and answers { id, modes: string[] } (game/mode-check.ts); the older
// { id, pictures: rows[] } gets { id, ok: boolean[] } (the Torus check alone).
import { torusCheck } from './torus';
import { puzzleModes, CheckPuzzle } from './mode-check';

self.onmessage = (e: MessageEvent<{ id: number; pictures?: string[][]; puzzles?: CheckPuzzle[] }>) => {
  const { id, pictures, puzzles } = e.data;
  if (puzzles) { (self as unknown as Worker).postMessage({ id, modes: puzzles.map(puzzleModes) }); return; }
  const ok = (pictures ?? []).map(rows => { try { return torusCheck(rows).ok; } catch { return false; } });
  (self as unknown as Worker).postMessage({ id, ok });
};
