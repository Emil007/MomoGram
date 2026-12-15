// Torus nonograms: the board has no edges. A row goes on from its right end at its left end, a column from its
// bottom at its top, so a block of filled cells may run over the edge. A line's numbers are its blocks in order
// around the line; where the list starts says nothing (the numbers are shown from the largest on), so "2 3" and
// "3 2" are the same clue.
//
// A picture is played as a torus puzzle only when the numbers alone lead to it line by line, without guessing
// (`torusCheck`). That also means it has exactly one solution. Most pictures made for flat boards don't: without
// edges a line has no fixed start, and a picture shifted around fits the same numbers. The check is done once per
// picture (when a game is imported, or in the background for games imported before; game/torus-check.ts).

/** cell states, as on the board: unknown, filled, empty (crossed) */
const U = 0, F = 1, E = 2;

/** a line's numbers on a torus: the blocks around the line, from the largest on (an empty line: [], a full one: [n]) */
export function torusClue(line: ArrayLike<number | boolean>): number[] {
  const n = line.length;
  let e = -1;
  for (let i = 0; i < n; i++) if (!line[i]) { e = i; break; }
  if (e < 0) return n ? [n] : [];
  const out: number[] = [];
  let run = 0;
  for (let t = 1; t <= n; t++) {
    if (line[(e + t) % n]) run++;
    else { if (run) out.push(run); run = 0; }
  }
  return canonical(out);
}

/** the rotation of a cyclic list that is shown: the one that is largest when read as a list ("5 1 3", not "1 3 5") */
export function canonical(b: number[]): number[] {
  const k = b.length;
  let best = 0;
  for (let r = 1; r < k; r++) {
    for (let j = 0; j < k; j++) {
      const x = b[(r + j) % k], y = b[(best + j) % k];
      if (x !== y) { if (x > y) best = r; break; }
    }
  }
  return b.slice(best).concat(b.slice(0, best));
}

/** the clue's distinct rotations: the orders the blocks can have when the line is read from one of its empty cells */
function rotations(b: number[]): number[][] {
  const out: number[][] = [], seen = new Set<string>();
  for (let r = 0; r < b.length; r++) {
    const v = b.slice(r).concat(b.slice(0, r)), key = v.join(',');
    if (!seen.has(key)) { seen.add(key); out.push(v); }
  }
  return out;
}

/**
 * Linear line (flat, with edges): for cells c[0..n) and blocks cl, marks in canF / canE (at (off + i) % N) which
 * cells can be filled or empty in some arrangement. False when none fits.
 */
function linear(c: Uint8Array, n: number, cl: number[], canF: Uint8Array, canE: Uint8Array, off: number, N: number): boolean {
  const k = cl.length, W = n + 1;
  const pe = new Int32Array(n + 1); // empty cells before i
  for (let i = 0; i < n; i++) pe[i + 1] = pe[i] + (c[i] === E ? 1 : 0);
  const fits = (i: number, L: number) => i + L <= n && pe[i + L] === pe[i] && (i + L === n || c[i + L] !== F);
  // fw[j*W+i]: cells before i hold blocks 0..j-1, and a block may start at i; bw[j*W+i]: cells from i on hold blocks j..k-1
  const fw = new Uint8Array((k + 1) * W), bw = new Uint8Array((k + 1) * W);
  fw[0] = 1;
  for (let i = 0; i < n; i++) for (let j = 0; j <= k; j++) {
    if (!fw[j * W + i]) continue;
    if (c[i] !== F) fw[j * W + i + 1] = 1;
    if (j < k && fits(i, cl[j])) fw[(j + 1) * W + Math.min(i + cl[j] + 1, n)] = 1;
  }
  if (!fw[k * W + n]) return false;
  bw[k * W + n] = 1;
  for (let i = n - 1; i >= 0; i--) for (let j = k; j >= 0; j--) {
    if (c[i] !== F && bw[j * W + i + 1]) { bw[j * W + i] = 1; continue; }
    if (j < k && fits(i, cl[j]) && bw[(j + 1) * W + Math.min(i + cl[j] + 1, n)]) bw[j * W + i] = 1;
  }
  const diff = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) for (let j = 0; j <= k; j++) {
    if (!fw[j * W + i]) continue;
    if (c[i] !== F && bw[j * W + i + 1]) canE[(off + i) % N] = 1;
    if (j < k && fits(i, cl[j]) && bw[(j + 1) * W + Math.min(i + cl[j] + 1, n)]) {
      diff[i]++; diff[i + cl[j]]--;
      if (i + cl[j] < n) canE[(off + i + cl[j]) % N] = 1;
    }
  }
  let run = 0;
  for (let i = 0; i < n; i++) { run += diff[i]; if (run > 0) canF[(off + i) % N] = 1; }
  return true;
}

/**
 * What a torus line's numbers say about its cells: every cell that is the same in all arrangements around the line
 * that fit the cells known so far. `cells` (unknown 0 / filled 1 / empty 2) is not changed; the result is a new
 * line, or null when nothing fits.
 */
/** work done by torusLine (counted, not timed: a check must decide the same on every device) */
let work = 0;
export function torusLine(cells: ArrayLike<number>, clue: number[]): Uint8Array | null {
  const n = cells.length, out = Uint8Array.from(cells as ArrayLike<number>, v => (v === F ? F : v === E ? E : U));
  const sum = clue.reduce((a, b) => a + b, 0);
  if (!clue.length || sum >= n) {
    const v = clue.length ? F : E;
    for (let i = 0; i < n; i++) { if (out[i] === 3 - v) return null; out[i] = v; }
    return out;
  }
  // some cell is empty: read from there, the rest of the line is a flat line with the blocks in one of their orders.
  // When an empty cell is known, reading from it covers every arrangement; else every cell that may be empty is tried.
  const canF = new Uint8Array(n), canE = new Uint8Array(n), rot = rotations(clue), lin = new Uint8Array(n - 1);
  let known = -1;
  for (let i = 0; i < n; i++) if (out[i] === E) { known = i; break; }
  let any = false;
  for (let e = known >= 0 ? known : 0; e < n; e++) {
    if (out[e] === F) continue;
    for (let t = 0; t < n - 1; t++) lin[t] = out[(e + 1 + t) % n];
    work += rot.length * n * (clue.length + 1);
    for (const r of rot) if (linear(lin, n - 1, r, canF, canE, e + 1, n)) { any = true; canE[e] = 1; }
    if (known >= 0) break;
  }
  if (!any) return null;
  for (let i = 0; i < n; i++) {
    if (!canF[i] && !canE[i]) return null;
    if (canF[i] && !canE[i]) { if (out[i] === E) return null; out[i] = F; }
    else if (!canF[i] && canE[i]) { if (out[i] === F) return null; out[i] = E; }
  }
  return out;
}

/** the numbers of every row and column of a picture ('#' filled) on a torus */
export function torusClues(rows: string[]): { rows: number[][]; cols: number[][] } {
  const h = rows.length, w = rows[0]?.length ?? 0;
  const cell = (x: number, y: number) => rows[y][x] === '#';
  return {
    rows: rows.map((_, y) => torusClue([...Array(w)].map((__, x) => cell(x, y)))),
    cols: [...Array(w)].map((_, x) => torusClue([...Array(h)].map((__, y) => cell(x, y)))),
  };
}

/**
 * Solves a picture as a torus puzzle line by line (no guessing). `ok`: the numbers lead to the whole picture (so it
 * has one solution and is played in Torus mode). `steps`: lines looked at until then, a measure of the work.
 */
/** the most work a check may take (some seconds): a 50×50 needs an eighth of it, but a huge picture
 *  from a foreign pack ends as "not for Torus" instead of keeping the import busy for minutes */
export const TORUS_WORK = 3e8;
export function torusCheck(rows: string[]): { ok: boolean; steps: number; passes: number } {
  const h = rows.length, w = rows[0]?.length ?? 0;
  if (!w || !h || rows.some(r => r.length !== w)) return { ok: false, steps: 0, passes: 0 };
  work = 0;
  const cl = torusClues(rows);
  const g = new Uint8Array(w * h);
  const dr = new Uint8Array(h).fill(1), dc = new Uint8Array(w).fill(1);
  let steps = 0, passes = 0, changed = true;
  const row = new Uint8Array(w), col = new Uint8Array(h);
  while (changed) {
    changed = false; passes++;
    for (let y = 0; y < h; y++) {
      if (!dr[y]) continue;
      dr[y] = 0; steps++;
      for (let x = 0; x < w; x++) row[x] = g[y * w + x];
      const r = torusLine(row, cl.rows[y]);
      if (!r || work > TORUS_WORK) return { ok: false, steps, passes };
      for (let x = 0; x < w; x++) if (r[x] !== g[y * w + x]) { g[y * w + x] = r[x]; dc[x] = 1; changed = true; }
    }
    for (let x = 0; x < w; x++) {
      if (!dc[x]) continue;
      dc[x] = 0; steps++;
      for (let y = 0; y < h; y++) col[y] = g[y * w + x];
      const r = torusLine(col, cl.cols[x]);
      if (!r || work > TORUS_WORK) return { ok: false, steps, passes };
      for (let y = 0; y < h; y++) if (r[y] !== g[y * w + x]) { g[y * w + x] = r[y]; dr[y] = 1; changed = true; }
    }
  }
  for (let i = 0; i < w * h; i++) if (!g[i]) return { ok: false, steps, passes };
  return { ok: true, steps, passes };
}
