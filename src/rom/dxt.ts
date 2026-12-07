// S3TC / DXT block compression (Unity TextureFormat 10 = DXT1 / BC1, 12 = DXT5 / BC3) to RGBA, and the
// block-linear layout of the Switch's GPU (Tegra X1) that some games keep their textures in.

const c565 = (v: number): [number, number, number] =>
  [((v >> 11) & 31) * 255 / 31 | 0, ((v >> 5) & 63) * 255 / 63 | 0, (v & 31) * 255 / 31 | 0];

/** one DXT1 colour block (8 bytes at `o`) into the 4×4 pixels at bx, by of `out` (w pixels wide) */
function colorBlock(d: Uint8Array, o: number, out: Uint8Array, w: number, h: number, bx: number, by: number, dxt1: boolean) {
  const a = d[o] | (d[o + 1] << 8), b = d[o + 2] | (d[o + 3] << 8);
  const ca = c565(a), cb = c565(b);
  const pal: number[][] = [[...ca, 255], [...cb, 255]];
  if (!dxt1 || a > b) {
    pal.push([0, 1, 2].map(k => (2 * ca[k] + cb[k]) / 3 | 0).concat(255));
    pal.push([0, 1, 2].map(k => (ca[k] + 2 * cb[k]) / 3 | 0).concat(255));
  } else {
    pal.push([0, 1, 2].map(k => (ca[k] + cb[k]) / 2 | 0).concat(255));
    pal.push([0, 0, 0, 0]);
  }
  const bits = d[o + 4] | (d[o + 5] << 8) | (d[o + 6] << 16) | (d[o + 7] << 24);
  for (let i = 0; i < 16; i++) {
    const x = bx + (i & 3), y = by + (i >> 2);
    if (x >= w || y >= h) continue;
    const p = pal[(bits >>> (2 * i)) & 3], q = (y * w + x) * 4;
    out[q] = p[0]; out[q + 1] = p[1]; out[q + 2] = p[2]; if (dxt1) out[q + 3] = p[3];
  }
}

/** DXT5 alpha block (8 bytes at `o`) */
function alphaBlock(d: Uint8Array, o: number, out: Uint8Array, w: number, h: number, bx: number, by: number) {
  const a0 = d[o], a1 = d[o + 1], pal = [a0, a1];
  if (a0 > a1) for (let k = 1; k < 7; k++) pal.push(((7 - k) * a0 + k * a1) / 7 | 0);
  else { for (let k = 1; k < 5; k++) pal.push(((5 - k) * a0 + k * a1) / 5 | 0); pal.push(0, 255); }
  // 48 bits of 3-bit indices
  let lo = d[o + 2] | (d[o + 3] << 8) | (d[o + 4] << 16), hi = d[o + 5] | (d[o + 6] << 8) | (d[o + 7] << 16);
  for (let i = 0; i < 16; i++) {
    const idx = i < 8 ? (lo >> (3 * i)) & 7 : (hi >> (3 * (i - 8))) & 7;
    const x = bx + (i & 3), y = by + (i >> 2);
    if (x < w && y < h) out[(y * w + x) * 4 + 3] = pal[idx];
  }
}

/** DXT1 (fmt 10) or DXT5 (fmt 12) data, blocks in rows, to RGBA (w × h) */
export function decodeDxt(d: Uint8Array, w: number, h: number, fmt: 10 | 12): Uint8Array | null {
  const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4), size = fmt === 10 ? 8 : 16;
  if (d.length < bw * bh * size) return null;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const o = (y * bw + x) * size;
    if (fmt === 12) { alphaBlock(d, o, out, w, h, x * 4, y * 4); colorBlock(d, o + 8, out, w, h, x * 4, y * 4, false); }
    else colorBlock(d, o, out, w, h, x * 4, y * 4, true);
  }
  return out;
}

/**
 * Undo the Switch GPU's block-linear layout: 16-byte units in GOBs of 4 × 8 units (512 bytes), `gobsPerBlock`
 * GOBs stacked per block. `unitsX`, `unitsY`: the texture's size in 16-byte units (a DXT5 block is one unit, two
 * DXT1 blocks side by side are one).
 */
export function deswizzle(d: Uint8Array, unitsX: number, unitsY: number, gobsPerBlock: number): Uint8Array {
  const gx = Math.ceil(unitsX / 4), gy = Math.ceil(unitsY / 8 / gobsPerBlock) * gobsPerBlock;
  const padX = gx * 4, out = new Uint8Array(padX * gy * 8 * 16);
  let src = 0;
  for (let i = 0; i < gy / gobsPerBlock; i++) for (let j = 0; j < gx; j++) for (let k = 0; k < gobsPerBlock; k++)
    for (let l = 0; l < 32; l++) {
      const x = j * 4 + (((l >> 3) & 2) | ((l >> 1) & 1)), y = (i * gobsPerBlock + k) * 8 + (((l >> 1) & 6) | (l & 1));
      if (src + 16 > d.length) return out;
      out.set(d.subarray(src, src + 16), (y * padX + x) * 16);
      src += 16;
    }
  return out;
}
