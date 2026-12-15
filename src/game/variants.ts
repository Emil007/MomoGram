// The clue variants of the modes Sigma, Shuffle, Zebra, Joker, Duo and Enigma. They all play the same black-and-white
// picture; what changes is what the numbers beside a line tell:
//
//   Sigma (g)    one number per line: how many cells are filled. Plain: one block, in a circle: two blocks, in a
//                square: three or more.
//   Shuffle (s)  the line's block lengths, but sorted (their order along the line is not given). Marked with ⇅.
//   Zebra (z)    a line of three or more blocks shows its first and its last block, and between them only the gaps
//                (the empty runs between the blocks, drawn inverted); the blocks in between have no number.
//   Joker (j)    some numbers are a "?": one block of any length.
//   Duo (d)      two neighbouring lines share one pool of numbers (sorted, in a bracket over both lines): which
//                blocks lie in which of the two lines is for the player to find. Blocks don't join across lines.
//   Enigma (e)   every length is a letter (the same letter, the same length, in the whole puzzle). The player finds
//                the code; a few letters may be given.
//
// Which puzzles a mode plays and how (game/mode-check.ts) is decided when a game is imported: the puzzle must be
// solvable line by line without guessing. Sigma, Shuffle and Zebra may show some lines with their plain numbers
// instead (a "mixed" puzzle, marked in the list) when that is what it takes; Enigma may give some letters. The
// choice is kept in the pack (PackPuzzle.mx), so every device shows the same puzzle.
import { lineClues, FILL, CROSS } from './board';

export type VMode = 'g' | 's' | 'z' | 'j' | 'd' | 'e';
export const VARIANT_LETTERS: VMode[] = ['g', 's', 'z', 'j', 'd', 'e'];

/** a clue token as drawn: n number, o number in a circle, q number in a square, g gap (inverted), ? joker,
 *  e letter, x the "sorted" mark */
export interface Tok { v: string; s: 'n' | 'o' | 'q' | 'g' | '?' | 'e' | 'x' }

export type Rule =
  | { k: 'n'; c: number[] }
  | { k: 'g'; sum: number; cls: number }
  | { k: 's'; c: number[] }
  | { k: 'z'; a: number; b: number; gaps: number[] }
  | { k: 'j'; c: number[] } // 0 = "?"
  | { k: 'e'; c: number[] }; // letter ids

export interface Variant {
  mode: VMode;
  w: number; h: number;
  rows: Rule[]; cols: Rule[];
  /** Duo: per line, the first line of its pair (-1: a line on its own) */
  rowPair: Int32Array; colPair: Int32Array;
  /** Duo: a pair's pool of block lengths (sorted), by its first line ("r3", "c0") */
  pools: Map<string, number[]>;
  rowTok: Tok[][]; colTok: Tok[][];
  /** Enigma: per letter id its length, its name and whether it is given */
  letters?: { len: number[]; name: string[]; given: boolean[] };
  /** some lines show their plain numbers (Sigma, Shuffle, Zebra) or letters are given (Enigma) */
  mixed: boolean;
}

// ---------------------------------------------------------------- building

const runsOf = (line: ArrayLike<number | boolean>) => lineClues(line);
/** the empty runs between the blocks of a line */
function gapsOf(line: ArrayLike<number>): number[] {
  const g: number[] = [];
  let i = 0, n = line.length, seen = false;
  while (i < n) {
    if (line[i]) { seen = true; while (i < n && line[i]) i++; continue; }
    let r = 0; while (i < n && !line[i]) { r++; i++; }
    if (seen && i < n) g.push(r);
  }
  return g;
}
/** a stable number from the picture (Enigma's code, Joker's order of trying): the same on every device */
export function pictureSeed(rows: string[]): number {
  let h = 2166136261;
  for (const ch of rows.join('/')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
export function seededRandom(seed: number): () => number {
  let a = seed || 1;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** does a line say more in the mode than its plain numbers hide (the lines a mixed puzzle may give back) */
export function informative(mode: VMode, runs: number[]): boolean {
  if (mode === 'g') return runs.length >= 2;
  if (mode === 's') return runs.length >= 2 && runs.some(r => r !== runs[0]);
  if (mode === 'z') return runs.length >= 3;
  return runs.length >= 1;
}

/** parse "r3,c0" */
const lineSet = (s: string) => new Set(s ? s.split(',') : []);

/**
 * The variant of a picture in a mode. `data` is the mode's entry in PackPuzzle.mx: the lines shown plain (Sigma,
 * Shuffle, Zebra: "r3,c0"), the hidden numbers (Joker: "r3.1,c0.0"), the pairs (Duo: "r0,c4", the first line of
 * each), the given letters' lengths (Enigma: "2,5").
 */
export function buildVariant(mode: VMode, rows: string[], data = ''): Variant {
  const h = rows.length, w = rows[0].length;
  const sol = (x: number, y: number) => (rows[y][x] === '#' ? 1 : 0);
  const rowLine = (y: number) => [...Array(w)].map((_, x) => sol(x, y));
  const colLine = (x: number) => [...Array(h)].map((_, y) => sol(x, y));
  const rowPair = new Int32Array(h).fill(-1), colPair = new Int32Array(w).fill(-1);
  const pools = new Map<string, number[]>();
  const plain = mode === 'g' || mode === 's' || mode === 'z' ? lineSet(data) : new Set<string>();
  const masked = mode === 'j' ? lineSet(data) : new Set<string>();
  let letters: Variant['letters'];
  let mixed = false;
  if (mode === 'e') {
    // the code: every length that occurs gets a letter, in an order from the picture (A is not always 1)
    const lens = new Set<number>();
    for (let y = 0; y < h; y++) for (const r of runsOf(rowLine(y))) lens.add(r);
    for (let x = 0; x < w; x++) for (const r of runsOf(colLine(x))) lens.add(r);
    const order = [...lens].sort((a, b) => a - b);
    const rnd = seededRandom(pictureSeed(rows) ^ 0x9e3779b9);
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    const given = new Set(data ? data.split(',').map(Number) : []);
    letters = { len: order, name: order.map((_, i) => String.fromCharCode(65 + i)), given: order.map(l => given.has(l)) };
    mixed = given.size > 0;
  }
  const letterOf = (len: number) => letters!.len.indexOf(len);
  const ruleFor = (key: string, line: number[]): Rule => {
    const runs = runsOf(line);
    if (plain.has(key)) { mixed = true; return { k: 'n', c: runs }; }
    switch (mode) {
      case 'g': return { k: 'g', sum: runs.reduce((a, b) => a + b, 0), cls: Math.min(3, runs.length) };
      case 's': return runs.length >= 2 ? { k: 's', c: [...runs].sort((a, b) => a - b) } : { k: 'n', c: runs };
      case 'z': return runs.length >= 3 ? { k: 'z', a: runs[0], b: runs[runs.length - 1], gaps: gapsOf(line) } : { k: 'n', c: runs };
      case 'j': return { k: 'j', c: runs.map((r, i) => (masked.has(key + '.' + i) ? 0 : r)) };
      case 'e': return { k: 'e', c: runs.map(letterOf) };
      default: return { k: 'n', c: runs };
    }
  };
  const rowsR = [...Array(h)].map((_, y) => ruleFor('r' + y, rowLine(y)));
  const colsR = [...Array(w)].map((_, x) => ruleFor('c' + x, colLine(x)));
  if (mode === 'd') {
    for (const p of lineSet(data)) {
      const k = +p.slice(1), isRow = p[0] === 'r';
      const pa = isRow ? rowPair : colPair, n = isRow ? h : w;
      if (k + 1 >= n || pa[k] >= 0 || pa[k + 1] >= 0) continue;
      pa[k] = k; pa[k + 1] = k;
      const a = isRow ? rowLine(k) : colLine(k), b = isRow ? rowLine(k + 1) : colLine(k + 1);
      pools.set(p, [...runsOf(a), ...runsOf(b)].sort((x, y) => x - y));
    }
  }
  const v: Variant = { mode, w, h, rows: rowsR, cols: colsR, rowPair, colPair, pools, rowTok: [], colTok: [], letters, mixed };
  v.rowTok = rowsR.map((r, y) => (rowPair[y] >= 0 ? (rowPair[y] === y ? poolTokens(pools.get('r' + y)!) : []) : tokensOf(r, v)));
  v.colTok = colsR.map((r, x) => (colPair[x] >= 0 ? (colPair[x] === x ? poolTokens(pools.get('c' + x)!) : []) : tokensOf(r, v)));
  return v;
}
const poolTokens = (p: number[]): Tok[] => (p.length ? p.map(n => ({ v: String(n), s: 'n' as const })) : [{ v: '0', s: 'n' }]);
function tokensOf(r: Rule, v: Variant): Tok[] {
  const num = (n: number): Tok => ({ v: String(n), s: 'n' });
  switch (r.k) {
    case 'n': return r.c.length ? r.c.map(num) : [num(0)];
    case 'g': return [{ v: String(r.sum), s: r.cls === 2 ? 'o' : r.cls >= 3 ? 'q' : 'n' }];
    case 's': return [{ v: '⇅', s: 'x' }, ...r.c.map(num)];
    case 'z': return [num(r.a), ...r.gaps.map(g => ({ v: String(g), s: 'g' as const })), num(r.b)];
    case 'j': return r.c.length ? r.c.map(n => (n ? num(n) : { v: '?', s: '?' as const })) : [num(0)];
    case 'e': return r.c.length ? r.c.map(id => ({ v: v.letters!.name[id], s: 'e' as const })) : [num(0)];
  }
}

// ---------------------------------------------------------------- the line engine
//
// Every rule is a small automaton over the blocks of a line: from a state it offers block lengths (with the state
// after the block, and for Zebra the exact gap that must follow). One search over (position, state) finds every
// placement that agrees with the cells (FILL filled, CROSS empty, anything else open) and which cells some placement
// fills / leaves empty. The lines are short (at most a few dozen cells), the states few.

type Opt = [len: number, next: string, gap: number, letter: number];
interface Auto { start: string; opts(s: string, room: number): Opt[]; accept(s: string): boolean }

export interface LineResult {
  feasible: boolean;
  canFill: Uint8Array; canEmpty: Uint8Array;
  /** Enigma: per letter id, the lengths some placement gives it */
  lens?: Map<number, Set<number>>;
}

/** the lengths a letter may still have: given ones their length, else what `dom` allows */
export type Domains = (letter: number) => number[];

function autoOf(r: Rule, dom?: Domains): Auto {
  switch (r.k) {
    case 'n': {
      const c = r.c.filter(x => x > 0), K = c.length;
      return { start: '0', opts: s => (+s < K ? [[c[+s], String(+s + 1), -1, -1]] : []), accept: s => +s === K };
    }
    case 'j': {
      const c = r.c, K = c.length;
      return {
        start: '0',
        opts: (s, room) => { const k = +s; if (k >= K) return []; if (c[k]) return [[c[k], String(k + 1), -1, -1]]; const o: Opt[] = []; for (let l = 1; l <= room; l++) o.push([l, String(k + 1), -1, -1]); return o; },
        accept: s => +s === K,
      };
    }
    case 's': {
      if (!r.c.length) return autoOf({ k: 'n', c: [] });
      const L = [...new Set(r.c)].sort((a, b) => a - b), C = L.map(l => r.c.filter(x => x === l).length);
      return {
        start: C.join(','),
        opts: s => { const cs = s.split(',').map(Number), o: Opt[] = []; cs.forEach((n, i) => { if (n) { const nx = cs.slice(); nx[i]--; o.push([L[i], nx.join(','), -1, -1]); } }); return o; },
        accept: s => s.split(',').every(x => x === '0'),
      };
    }
    case 'g': {
      const { sum, cls } = r;
      return {
        start: `${sum},0`,
        opts: (s, room) => {
          const [rem, cnt] = s.split(',').map(Number), o: Opt[] = [];
          if (rem <= 0 || (cls < 3 && cnt >= cls)) return o;
          // with blocks still to come (two blocks: exactly one more after this one) the block must leave room
          for (let l = 1; l <= Math.min(rem, room); l++) {
            if (cls === 2 && cnt === 0 && l === rem) continue; // a lone block is not two
            if (cls === 1 && l !== rem) continue;
            if (cls === 2 && cnt === 1 && l !== rem) continue;
            o.push([l, `${rem - l},${Math.min(3, cnt + 1)}`, -1, -1]);
          }
          return o;
        },
        accept: s => { const [rem, cnt] = s.split(',').map(Number); return rem === 0 && (cls >= 3 ? cnt >= 3 : cnt === cls); },
      };
    }
    case 'z': {
      const m = r.gaps.length + 1;
      return {
        start: '0',
        opts: (s, room) => {
          const j = +s; if (j >= m) return [];
          const gap = j < m - 1 ? r.gaps[j] : -1;
          if (j === 0) return [[r.a, '1', gap, -1]];
          if (j === m - 1) return [[r.b, String(m), -1, -1]];
          const o: Opt[] = []; for (let l = 1; l <= room; l++) o.push([l, String(j + 1), gap, -1]); return o;
        },
        accept: s => +s === m,
      };
    }
    case 'e': {
      const c = r.c, K = c.length;
      const local = [...new Set(c)];
      return {
        // state: block index | the length chosen for each letter of this line so far (0 = not yet)
        start: '0|' + local.map(() => 0).join(','),
        opts: (s, room) => {
          const [ks, as] = s.split('|'), k = +ks; if (k >= K) return [];
          const asg = as.split(',').map(Number), li = local.indexOf(c[k]);
          const mk = (l: number) => { const a = asg.slice(); a[li] = l; return `${k + 1}|${a.join(',')}`; };
          if (asg[li]) return asg[li] <= room ? [[asg[li], mk(asg[li]), -1, c[k]]] : [];
          const used = new Set(asg.filter(Boolean));
          const o: Opt[] = [];
          for (const l of dom ? dom(c[k]) : []) if (l <= room && !used.has(l)) o.push([l, mk(l), -1, c[k]]);
          return o;
        },
        accept: s => +s.split('|')[0] === K,
      };
    }
  }
}

/** every placement of `rule` that agrees with `cells`: whether there is one, and what each cell can be */
export function analyzeRule(rule: Rule, cells: ArrayLike<number>, dom?: Domains): LineResult {
  // the import checks solve the same picture many times over with nearly the same clues: a line's answer depends
  // only on its rule, its cells (and the letters' lengths), so it is kept while one picture is checked
  if (!lineMemo) return runAuto(autoOf(rule, dom), cells, rule.k === 'e');
  let key = ruleKey(rule) + '|' + String.fromCharCode(...Array.from(cells, c => 48 + c));
  if (dom && rule.k === 'e') key += '|' + rule.c.map(id => dom(id).join('.')).join(';');
  let r = lineMemo.get(key);
  if (!r) { r = runAuto(autoOf(rule, dom), cells, rule.k === 'e'); if (lineMemo.size > 400000) lineMemo.clear(); lineMemo.set(key, r); }
  return r;
}
/** the line answers kept during one picture's import check (null: not checking, nothing kept) */
let lineMemo: Map<string, LineResult> | null = null;
const ruleKeys = new WeakMap<Rule, string>();
function ruleKey(r: Rule): string {
  let k = ruleKeys.get(r);
  if (!k) {
    k = r.k === 'g' ? `g${r.sum}.${r.cls}` : r.k === 'z' ? `z${r.a}.${r.b}.${r.gaps.join('.')}` : r.k + (r as { c: number[] }).c.join('.');
    ruleKeys.set(r, k);
  }
  return k;
}

function runAuto(A: Auto, cells: ArrayLike<number>, track = false): LineResult {
  const n = cells.length;
  const isFill = (i: number) => cells[i] === FILL, isCross = (i: number) => cells[i] === CROSS;
  // prefix counts: a block needs no ✕, a gap no filled cell
  const pc = new Int32Array(n + 1), pf = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) { pc[i + 1] = pc[i] + (isCross(i) ? 1 : 0); pf[i + 1] = pf[i] + (isFill(i) ? 1 : 0); }
  const memo = new Map<number, boolean>();
  // a state's number (keys as numbers: much faster than strings), and each state's moves worked out once
  const sids = new Map<string, number>();
  const keyOf = (pos: number, s: string, must: boolean) => { let id = sids.get(s); if (id === undefined) sids.set(s, id = sids.size); return ((id * (n + 1)) + pos) * 2 + (must ? 1 : 0); };
  const moveCache = new Map<number, Move[]>();
  // the moves from (pos, s, must): [cells filled from, to), [empty from, to), the next position, state, must
  type Move = [f0: number, f1: number, e0: number, e1: number, pos: number, s: string, must: boolean, letter: number, len: number];
  const moves = (pos: number, s: string, must: boolean, key: number): Move[] => {
    const had = moveCache.get(key);
    if (had) return had;
    const out: Move[] = [];
    moveCache.set(key, out);
    if (!must && pos < n && !isFill(pos)) out.push([pos, pos, pos, pos + 1, pos + 1, s, false, -1, 0]);
    for (const [l, nx, gap, letter] of A.opts(s, n - pos)) {
      const end = pos + l;
      if (end > n || pc[end] - pc[pos]) continue;
      if (gap >= 0) {
        // Zebra: exactly `gap` empty cells, then the next block
        const g1 = end + gap;
        if (g1 >= n || pf[g1] - pf[end]) continue;
        out.push([pos, end, end, g1, g1, nx, true, letter, l]);
      } else if (end === n) out.push([pos, end, end, end, n, nx, false, letter, l]);
      else if (!isFill(end)) out.push([pos, end, end, end + 1, end + 1, nx, false, letter, l]);
    }
    return out;
  };
  const can = (pos: number, s: string, must: boolean): boolean => {
    const key = keyOf(pos, s, must);
    const m = memo.get(key);
    if (m !== undefined) return m;
    memo.set(key, false); // (no cycles: every move goes forward)
    let ok = pos === n ? !must && A.accept(s) : false;
    if (!ok) for (const mv of moves(pos, s, must, key)) if (can(mv[4], mv[5], mv[6])) { ok = true; break; }
    memo.set(key, ok);
    return ok;
  };
  const canFill = new Uint8Array(n), canEmpty = new Uint8Array(n);
  const feasible = can(0, A.start, false);
  if (!feasible) return { feasible, canFill, canEmpty };
  const lens = track ? new Map<number, Set<number>>() : undefined;
  const seen = new Set<number>();
  const walk = (pos: number, s: string, must: boolean) => {
    const key = keyOf(pos, s, must);
    if (seen.has(key)) return;
    seen.add(key);
    if (pos === n) return;
    for (const [f0, f1, e0, e1, p2, s2, m2, letter, len] of moves(pos, s, must, key)) {
      if (!can(p2, s2, m2)) continue;
      for (let i = f0; i < f1; i++) canFill[i] = 1;
      for (let i = e0; i < e1; i++) canEmpty[i] = 1;
      if (lens && letter >= 0) { let set = lens.get(letter); if (!set) lens.set(letter, set = new Set()); set.add(len); }
      walk(p2, s2, m2);
    }
  };
  walk(0, A.start, false);
  return { feasible, canFill, canEmpty, lens };
}

/** Duo: a pair of lines sharing one pool of block lengths (each line gets some of them, in any order) */
export function analyzePair(pool: number[], a: ArrayLike<number>, b: ArrayLike<number>): { feasible: boolean; ra: LineResult; rb: LineResult } {
  if (!lineMemo) return analyzePairNow(pool, a, b);
  const key = 'P' + pool.join('.') + '|' + String.fromCharCode(...Array.from(a, c => 48 + c)) + '|' + String.fromCharCode(...Array.from(b, c => 48 + c));
  let r = pairMemo.get(key);
  if (!r) { r = analyzePairNow(pool, a, b); if (pairMemo.size > 100000) pairMemo.clear(); pairMemo.set(key, r); }
  return r;
}
const pairMemo = new Map<string, { feasible: boolean; ra: LineResult; rb: LineResult }>();
function analyzePairNow(pool: number[], a: ArrayLike<number>, b: ArrayLike<number>): { feasible: boolean; ra: LineResult; rb: LineResult } {
  const L = [...new Set(pool)].sort((x, y) => x - y), C = L.map(l => pool.filter(x => x === l).length);
  const n = a.length, m = b.length;
  const ra: LineResult = { feasible: false, canFill: new Uint8Array(n), canEmpty: new Uint8Array(n) };
  const rb: LineResult = { feasible: false, canFill: new Uint8Array(m), canEmpty: new Uint8Array(m) };
  const multi = (v: number[]) => L.flatMap((l, i) => Array(v[i]).fill(l) as number[]);
  const rule = (v: number[]): Rule => { const c = multi(v); return c.length ? { k: 's', c } : { k: 'n', c: [] }; };
  const v = C.map(() => 0);
  const ma = new Map<string, LineResult>(), mb = new Map<string, LineResult>();
  // quick limits: a line's blocks must cover its filled cells, fit in its cells without ✕ and hold its longest filled run
  const lim = (c: ArrayLike<number>) => {
    let f = 0, x = 0, run = 0, best = 0;
    for (let i = 0; i < c.length; i++) { if (c[i] === FILL) { f++; run++; best = Math.max(best, run); } else { run = 0; if (c[i] === CROSS) x++; } }
    return { f, room: c.length - x, best };
  };
  const la = lim(a), lb = lim(b);
  const fitsIn = (cnt: number[], l: { f: number; room: number; best: number }) => {
    let sum = 0, k = 0, mx = 0;
    cnt.forEach((c, i) => { sum += c * L[i]; k += c; if (c) mx = L[i]; });
    return sum >= l.f && sum <= l.room && mx >= l.best;
  };
  for (;;) {
    const vbArr = C.map((c, i) => c - v[i]);
    const va = v.join(','), vb = vbArr.join(',');
    const x = fitsIn(v, la) && fitsIn(vbArr, lb) ? ma.get(va) ?? analyzeRule(rule(v), a) : null;
    if (x) ma.set(va, x);
    if (x?.feasible) {
      const y = mb.get(vb) ?? analyzeRule(rule(C.map((c, i) => c - v[i])), b); mb.set(vb, y);
      if (y.feasible) {
        ra.feasible = rb.feasible = true;
        for (let i = 0; i < n; i++) { ra.canFill[i] |= x.canFill[i]; ra.canEmpty[i] |= x.canEmpty[i]; }
        for (let i = 0; i < m; i++) { rb.canFill[i] |= y.canFill[i]; rb.canEmpty[i] |= y.canEmpty[i]; }
      }
    }
    // the next split
    let i = 0;
    while (i < v.length && v[i] === C[i]) { v[i] = 0; i++; }
    if (i === v.length) break;
    v[i]++;
  }
  return { feasible: ra.feasible, ra, rb };
}

// ---------------------------------------------------------------- solving a whole puzzle line by line

/**
 * Line by line, as a player without guessing: true when every cell follows. `grid` (0 open, FILL, CROSS) is worked on
 * and may start with cells already known; `doms` (Enigma) are the lengths each letter can still have.
 */
export function solveLines(v: Variant, grid: Uint8Array, doms?: Array<Set<number>>): boolean {
  const { w, h } = v;
  // units: a line, or a Duo pair
  type Unit = { r: boolean; k: number; pair: boolean };
  const units: Unit[] = [];
  for (let y = 0; y < h; y++) if (v.rowPair[y] < 0 || v.rowPair[y] === y) units.push({ r: true, k: y, pair: v.rowPair[y] === y });
  for (let x = 0; x < w; x++) if (v.colPair[x] < 0 || v.colPair[x] === x) units.push({ r: false, k: x, pair: v.colPair[x] === x });
  const rowUnit = new Int32Array(h), colUnit = new Int32Array(w);
  units.forEach((u, i) => { const pa = u.r ? rowUnit : colUnit; pa[u.k] = i; if (u.pair) pa[u.k + 1] = i; });
  const letterUnits = new Map<number, number[]>();
  if (doms) units.forEach((u, i) => {
    const rs = u.r ? v.rows : v.cols;
    for (const id of rs[u.k].k === 'e' ? (rs[u.k] as { c: number[] }).c : []) { const l = letterUnits.get(id) ?? []; if (!l.includes(i)) l.push(i); letterUnits.set(id, l); }
  });
  const dom: Domains | undefined = doms ? id => [...doms[id]] : undefined;
  const queued = new Uint8Array(units.length).fill(1);
  const queue = units.map((_, i) => i);
  const cellsOf = (r: boolean, k: number) => (r ? grid.subarray(k * w, k * w + w) : Uint8Array.from({ length: h }, (_, y) => grid[y * w + k]));
  const setCell = (r: boolean, k: number, i: number, val: number) => {
    const idx = r ? k * w + i : i * w + k;
    if (grid[idx]) return;
    grid[idx] = val;
    const other = r ? colUnit[i] : rowUnit[i];
    if (!queued[other]) { queued[other] = 1; queue.push(other); }
  };
  const apply = (r: boolean, k: number, res: LineResult) => {
    const n = r ? w : h;
    for (let i = 0; i < n; i++) {
      const idx = r ? k * w + i : i * w + k;
      if (grid[idx]) continue;
      if (!res.canFill[i]) setCell(r, k, i, CROSS);
      else if (!res.canEmpty[i]) setCell(r, k, i, FILL);
    }
  };
  while (queue.length) {
    const ui = queue.shift()!;
    queued[ui] = 0;
    const u = units[ui];
    const rs = u.r ? v.rows : v.cols;
    if (u.pair) {
      const pr = analyzePair(v.pools.get((u.r ? 'r' : 'c') + u.k)!, cellsOf(u.r, u.k), cellsOf(u.r, u.k + 1));
      if (!pr.feasible) return false;
      apply(u.r, u.k, pr.ra); apply(u.r, u.k + 1, pr.rb);
      continue;
    }
    const res = analyzeRule(rs[u.k], cellsOf(u.r, u.k), dom);
    if (!res.feasible) return false;
    apply(u.r, u.k, res);
    // Enigma: a letter's lengths are those every line with it allows; a length one letter must have is no other's
    if (doms && res.lens) {
      const changed: number[] = [];
      for (const [id, ok] of res.lens) {
        const d = doms[id];
        for (const l of [...d]) if (!ok.has(l)) { d.delete(l); if (!changed.includes(id)) changed.push(id); }
        if (!d.size) return false;
      }
      for (let i = 0; i < changed.length; i++) {
        const id = changed[i];
        if (doms[id].size === 1) {
          const l = [...doms[id]][0];
          doms.forEach((d, j) => { if (j !== id && d.delete(l)) { if (!d.size) return; if (!changed.includes(j)) changed.push(j); } });
        }
      }
      if (doms.some(d => !d.size)) return false;
      for (const id of changed) for (const uj of letterUnits.get(id) ?? []) if (!queued[uj]) { queued[uj] = 1; queue.push(uj); }
    }
  }
  return grid.every(c => c !== 0);
}

/** the starting lengths of Enigma's letters: a given letter its own, the others any a line of the puzzle can hold */
export function letterDomains(v: Variant): Array<Set<number>> {
  const max = Math.max(v.w, v.h), L = v.letters!;
  // different letters are different lengths: a given letter's length is no other letter's (a player sees that at once)
  const taken = new Set(L.len.filter((_, i) => L.given[i]));
  return L.len.map((l, i) => (L.given[i] ? new Set([l]) : new Set(Array.from({ length: max }, (_, k) => k + 1).filter(k => !taken.has(k)))));
}

/** a puzzle as the mode shows it can be solved line by line (Enigma: with its code still to find) */
export function variantSolvable(v: Variant): boolean {
  return solveLines(v, new Uint8Array(v.w * v.h), v.mode === 'e' ? letterDomains(v) : undefined);
}

// ---------------------------------------------------------------- import: which puzzles a mode plays, and how

/** the biggest side a mode is worked out for (bigger pictures take too long to check, Enigma's code especially) */
export const VARIANT_MAX: Record<VMode, number> = { g: 30, s: 30, z: 30, j: 20, d: 20, e: 15 };
/** a mixed puzzle keeps at least this share of its telling lines in the mode */
const KEEP = 0.6;

const lineKeys = (w: number, h: number) => [...[...Array(h)].map((_, y) => 'r' + y), ...[...Array(w)].map((_, x) => 'c' + x)];
function runsByKey(rows: string[]): Map<string, number[]> {
  const h = rows.length, w = rows[0].length, m = new Map<string, number[]>();
  for (let y = 0; y < h; y++) m.set('r' + y, runsOf([...rows[y]].map(c => (c === '#' ? 1 : 0))));
  for (let x = 0; x < w; x++) m.set('c' + x, runsOf(rows.map(r => (r[x] === '#' ? 1 : 0))));
  return m;
}

/**
 * Whether a picture plays in a mode, and how: null when it doesn't, else the mode's entry for PackPuzzle.mx ("" when
 * it plays as it is). Line-solvable is the rule (no guessing), like for Torus.
 */
export function variantCheck(mode: VMode, rows: string[]): string | null {
  lineMemo = new Map();
  try { return variantCheckNow(mode, rows); } finally { lineMemo = null; pairMemo.clear(); }
}
function variantCheckNow(mode: VMode, rows: string[]): string | null {
  const h = rows.length, w = rows[0]?.length ?? 0;
  if (!h || !w || Math.max(w, h) > VARIANT_MAX[mode] || Math.min(w, h) < 2) return null;
  if (!rows.some(r => r.includes('#'))) return null;
  const runs = runsByKey(rows);
  const keys = lineKeys(w, h);
  const normalOk = () => variantSolvable(buildVariant('s', rows, keys.join(',')));
  if (mode === 'g' || mode === 's' || mode === 'z') {
    // the lines that say less in this mode than their plain numbers; the puzzle must have enough of them
    const tell = keys.filter(k => informative(mode, runs.get(k)!));
    if (tell.length < Math.max(2, Math.ceil((w + h) * 0.25))) return null;
    const v = buildVariant(mode, rows);
    const grid = new Uint8Array(w * h);
    if (solveLines(v, grid)) return '';
    // a big picture far from solved without help: it would take too many plain lines (and long to find out)
    if (Math.max(w, h) > 20 && grid.reduce((a, c) => a + (c ? 1 : 0), 0) < grid.length * 0.4) return null;
    // mixed: give back plain numbers, the line with the most blocks among the ones still open first, until it solves
    const plain: string[] = [];
    const open = (k: string) => { const r = k[0] === 'r', i = +k.slice(1); for (let j = 0; j < (r ? w : h); j++) if (!grid[r ? i * w + j : j * w + i]) return true; return false; };
    for (;;) {
      if (plain.length + 1 > Math.floor(tell.length * (1 - KEEP))) return null;
      const cand = tell.filter(k => !plain.includes(k)).sort((a, b) => (open(b) ? 1 : 0) - (open(a) ? 1 : 0) || runs.get(b)!.length - runs.get(a)!.length || keys.indexOf(a) - keys.indexOf(b));
      if (!cand.length) return null;
      plain.push(cand[0]);
      // what was worked out stays true with more numbers given: go on from there
      const v2 = buildVariant(mode, rows, plain.join(','));
      if (solveLines(v2, grid)) return plain.join(',');
      if (grid.some((c, i) => c && c !== (rows[Math.floor(i / w)][i % w] === '#' ? FILL : CROSS))) return null; // (cannot happen)
    }
  }
  if (!normalOk()) return null;
  if (mode === 'j') {
    // hide numbers in an order from the picture, keeping each one that leaves the puzzle solvable, up to 30 %
    const spots: string[] = [];
    for (const k of keys) runs.get(k)!.forEach((_, i) => spots.push(k + '.' + i));
    const rnd = seededRandom(pictureSeed(rows));
    for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
    const want = Math.max(1, Math.round(spots.length * 0.3));
    const hidden: string[] = [];
    for (const sp of spots) {
      if (hidden.length >= want) break;
      if (variantSolvable(buildVariant('j', rows, [...hidden, sp].join(',')))) hidden.push(sp);
    }
    return hidden.length >= Math.max(2, Math.round(spots.length * 0.15)) ? hidden.join(',') : null;
  }
  if (mode === 'd') {
    // pairs from the top (rows) and the left (columns), each kept when the puzzle stays solvable (as Mega does);
    // a pool holds at most six numbers (more is hard to read, and slow to check)
    const pairs: string[] = [];
    const tryLines = (r: boolean, n: number) => {
      for (let i = 0; i + 1 < n;) {
        const a = runs.get((r ? 'r' : 'c') + i)!, b = runs.get((r ? 'r' : 'c') + (i + 1))!;
        if (a.length + b.length >= 2 && a.length + b.length <= 6 && variantSolvable(buildVariant('d', rows, [...pairs, (r ? 'r' : 'c') + i].join(',')))) { pairs.push((r ? 'r' : 'c') + i); i += 2; }
        else i++;
      }
    };
    tryLines(true, h); tryLines(false, w);
    return pairs.length * 2 >= Math.ceil((w + h) * 0.5) ? pairs.join(',') : null;
  }
  if (mode === 'e') {
    const v = buildVariant('e', rows);
    if (v.letters!.len.length < 2) return null;
    if (variantSolvable(v)) return '';
    // give letters, the most used one first, while at most 40 % of them are given
    const use = v.letters!.len.map(l => [...runs.values()].reduce((a, r) => a + r.filter(x => x === l).length, 0));
    const order = v.letters!.len.map((l, i) => [l, use[i]]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
    const given: number[] = [];
    for (const l of order) {
      if (given.length + 1 > Math.floor(v.letters!.len.length * 0.4)) return null;
      given.push(l);
      if (variantSolvable(buildVariant('e', rows, given.join(',')))) return given.join(',');
    }
    return null;
  }
  return null;
}
