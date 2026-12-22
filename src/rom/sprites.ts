// Cutting single sprites out of a game's texture sheets: the separate pictures on a transparent sheet, and the
// digits of a number sheet. Used by importers that take a game's own board graphics (pack theme "skin").

export interface Img { w: number; h: number; rgba: Uint8Array }
export interface Box { x: number; y: number; w: number; h: number }

const alphaAt = (im: Img, x: number, y: number) => im.rgba[(y * im.w + x) * 4 + 3];

/** the bounding boxes of the separate pictures on a sheet (8-connected opaque pixels), largest first */
export function components(im: Img, minAlpha = 16): Box[] {
  const { w, h } = im, seen = new Uint8Array(w * h), out: Box[] = [];
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || im.rgba[s * 4 + 3] < minAlpha) continue;
    let x0 = w, y0 = h, x1 = -1, y1 = -1, n = 0;
    stack.push(s); seen[s] = 1;
    while (stack.length) {
      const i = stack.pop()!, x = i % w, y = (i - x) / w;
      n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (!seen[j] && im.rgba[j * 4 + 3] >= minAlpha) { seen[j] = 1; stack.push(j); }
      }
    }
    if (n >= 4) out.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
  }
  return out.sort((a, b) => b.w * b.h - a.w * a.h);
}

export function crop(im: Img, b: Box): Img {
  const rgba = new Uint8Array(b.w * b.h * 4);
  for (let y = 0; y < b.h; y++) rgba.set(im.rgba.subarray(((b.y + y) * im.w + b.x) * 4, ((b.y + y) * im.w + b.x + b.w) * 4), y * b.w * 4);
  return { w: b.w, h: b.h, rgba };
}

/** a sheet on an opaque backdrop (its most common colour, covering at least a third): that colour made transparent */
export function keyed(im: Img): Img {
  const p = im.rgba, count = new Map<number, number>();
  for (let i = 0; i < p.length; i += 4) if (p[i + 3] > 200) { const k = (p[i] << 16) | (p[i + 1] << 8) | p[i + 2]; count.set(k, (count.get(k) ?? 0) + 1); }
  let key = -1, most = 0;
  for (const [k, n] of count) if (n > most) { most = n; key = k; }
  if (most < (p.length / 4) / 3) return im;
  const r = key >> 16, g = (key >> 8) & 255, b = key & 255, out = p.slice();
  for (let i = 0; i < out.length; i += 4)
    if (Math.abs(out[i] - r) + Math.abs(out[i + 1] - g) + Math.abs(out[i + 2] - b) < 24) out[i + 3] = 0;
  return { w: im.w, h: im.h, rgba: out };
}

/**
 * The biggest nearly square picture on a sheet that still fits a cell of `cell` pixels (with a little shadow):
 * an animation's last, full frame. Other parts on the same sheet (pressed states, effects) are left alone.
 * `minFill`: how much of its box a part must cover. A filled cell is compact (0.6): Pictlogica Final Fantasy's
 * sheet also holds sparkle frames, a small tile with stars around it, bigger than the tile but mostly empty.
 */
export function biggestSquare(im: Img | null, cell = Infinity, minFill = 0): Img | null {
  if (!im) return null;
  im = keyed(im);
  const k = im;
  const fill = (b: Box) => { let n = 0; for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (k.rgba[(y * k.w + x) * 4 + 3] >= 16) n++; return n / (b.w * b.h); };
  const b = components(im).find(c => Math.min(c.w, c.h) / Math.max(c.w, c.h) > 0.8 && c.w >= 4 && c.w < k.w * 0.9 && Math.max(c.w, c.h) <= cell * 1.4 && (!minFill || fill(c) >= minFill));
  return b ? crop(im, b) : null;
}

/** rows of a sheet that hold something, as [first, last] row ranges */
function bands(im: Img): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let start = -1;
  for (let y = 0; y <= im.h; y++) {
    let any = false;
    if (y < im.h) for (let x = 0; x < im.w && !any; x++) any = alphaAt(im, x, y) > 16;
    if (any && start < 0) start = y;
    if (!any && start >= 0) { out.push([start, y - 1]); start = -1; }
  }
  return out;
}

/**
 * The digit sheet of a number font: rows of glyphs "0 1 2 … n" on a fixed pitch, one row per state (normal, solved,
 * …), the numbers past n possibly in further rows of the same states. Returns per state row (0 = first) the glyph
 * of each number, or null when the sheet doesn't look like that.
 */
export function digitRows(im: Img, states: number): Array<Map<number, Img>> | null {
  const bs = bands(im);
  if (bs.length < states) return null;
  // the pitch: from the left edge of the "0" to that of the "1" in the first row
  const [y0, y1] = bs[0];
  const cols: number[] = [];
  for (let x = 0; x < im.w; x++) { let any = false; for (let y = y0; y <= y1 && !any; y++) any = alphaAt(im, x, y) > 16; cols.push(any ? 1 : 0); }
  const starts: number[] = [];
  for (let x = 0; x < cols.length; x++) if (cols[x] && !cols[x - 1]) starts.push(x);
  if (starts.length < 3) return null;
  // (from "0" to "2": a "1" may stand right in its place)
  const pitch = Math.round((starts[2] - starts[0]) / 2);
  if (pitch < 4 || starts[0] > pitch) return null;
  return readRows(im, bs, pitch, states);
}

function lastOpaqueX(im: Img, a: number, b: number): number {
  for (let x = im.w - 1; x >= 0; x--) for (let y = a; y <= b; y++) if (alphaAt(im, x, y) > 16) return x + 1;
  return 0;
}

/** rows of glyphs until something that isn't one (a solid marker, the boxed numbers of Mega) */
function readRows(im: Img, bs: Array<[number, number]>, pitch: number, states: number): Array<Map<number, Img>> | null {
  const out: Array<Map<number, Img>> = Array.from({ length: states }, () => new Map());
  let base = 0, row = 0;
  // rows of glyphs that touch each other form one tall band: cut it at the pitch (the glyph cells are square)
  const rows: Array<[number, number]> = [];
  for (const [a, b] of bs) {
    if (b - a + 1 <= pitch * 1.6) { rows.push([a, b]); continue; }
    for (let y = a; y <= b; y += pitch) rows.push([y, Math.min(b, y + pitch - 1)]);
  }
  for (const [a, b] of rows) {
    const hgt = b - a + 1;
    if (hgt > pitch * 1.6) break;
    const count = Math.ceil(lastOpaqueX(im, a, b) / pitch);
    let opaque = 0;
    for (let y = a; y <= b; y++) for (let x = 0; x < count * pitch && x < im.w; x++) if (alphaAt(im, x, y) > 16) opaque++;
    if (!count || opaque / (count * pitch * hgt) > 0.75) break;
    const state = row % states;
    if (state === 0 && row > 0) base = out[0].size;
    for (let g = 0; g < count; g++) {
      const box: Box = { x: g * pitch, y: a, w: Math.min(pitch, im.w - g * pitch), h: hgt };
      // trimmed to the glyph's own columns (the row's height stays, so all digits share one baseline)
      let lo = -1, hi = -1;
      for (let x = box.x; x < box.x + box.w; x++) for (let y = box.y; y < box.y + box.h; y++) if (alphaAt(im, x, y) > 16) { if (lo < 0) lo = x; hi = x; break; }
      if (lo >= 0) out[state].set(base + g, crop(im, { x: lo, y: box.y, w: hi - lo + 1, h: box.h }));
    }
    row++;
  }
  return out[0].size >= 2 ? out : null;
}

/** a picture in one single colour: a filled box, not a number (some games' numbers have no gap, but an outline) */
export const isSolid = (p: { w: number; h: number; rgba: ArrayLike<number> }): boolean => {
  for (let i = 4; i < p.w * p.h * 4; i++) if (p.rgba[i] !== p.rgba[i % 4]) return false;
  return true;
};
