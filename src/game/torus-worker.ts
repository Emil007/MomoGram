// The torus check on its own thread (built as torus.js): checking every picture of a big game takes seconds, which
// must not stop the menus. Gets { id, pictures: rows[] }, answers { id, ok: boolean[] }.
import { torusCheck } from './torus';

self.onmessage = (e: MessageEvent<{ id: number; pictures: string[][] }>) => {
  const { id, pictures } = e.data;
  const ok = pictures.map(rows => { try { return torusCheck(rows).ok; } catch { return false; } });
  (self as unknown as Worker).postMessage({ id, ok });
};
