// The mode checks on their own thread (built as torus.js): checking every picture of a big game takes seconds, which
// must not stop the menus. Gets { id, puzzles } and answers { id, modes: string[] } (game/mode-check.ts); the older
// { id, pictures: rows[] } gets { id, ok: boolean[] } (the Torus check alone).
import { torusCheck } from './torus';
import { puzzleModes, CheckPuzzle } from './mode-check';
import { hasMega } from './mega';

self.onmessage = (e: MessageEvent<{ id: number; pictures?: string[][]; puzzles?: CheckPuzzle[]; only?: string[]; mega?: string[] }>) => {
  const { id, pictures, puzzles, only, mega } = e.data;
  // (does this picture get Mega numbers? The daily asks, mode-check.ts megaPlays)
  if (mega) { (self as unknown as Worker).postMessage({ id, modes: [{ modes: hasMega(mega) ? 'm' : '' }] }); return; }
  if (puzzles) { (self as unknown as Worker).postMessage({ id, modes: puzzles.map(z => puzzleModes(z, only)) }); return; }
  const ok = (pictures ?? []).map(rows => { try { return torusCheck(rows).ok; } catch { return false; } });
  (self as unknown as Worker).postMessage({ id, ok });
};
