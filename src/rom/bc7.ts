// BC7 block compression (Unity TextureFormat 25) to RGBA. The partition and anchor tables are those of the
// BC7 format; the decoding follows bimg's decoder (BSD-2-Clause, Branimir Karadzic).

const P2 = [0xcccc, 0x8888, 0xeeee, 0xecc8, 0xc880, 0xfeec, 0xfec8, 0xec80, 0xc800, 0xffec, 0xfe80, 0xe800, 0xffe8, 0xff00, 0xfff0, 0xf000, 0xf710, 0x8e, 0x7100, 0x8ce, 0x8c, 0x7310, 0x3100, 0x8cce, 0x88c, 0x3110, 0x6666, 0x366c, 0x17e8, 0xff0, 0x718e, 0x399c, 0xaaaa, 0xf0f0, 0x5a5a, 0x33cc, 0x3c3c, 0x55aa, 0x9696, 0xa55a, 0x73ce, 0x13c8, 0x324c, 0x3bdc, 0x6996, 0xc33c, 0x9966, 0x660, 0x272, 0x4e4, 0x4e40, 0x2720, 0xc936, 0x936c, 0x39c6, 0x639c, 0x9336, 0x9cc6, 0x817e, 0xe718, 0xccf0, 0xfcc, 0x7744, 0xee22];
const A2 = [15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 2, 8, 2, 2, 8, 8, 15, 2, 8, 2, 2, 8, 8, 2, 2, 15, 15, 6, 8, 2, 8, 15, 15, 2, 8, 2, 2, 2, 15, 15, 6, 6, 2, 6, 8, 15, 15, 2, 2, 15, 15, 15, 15, 15, 2, 2, 15];
const P3 = [0xaa685050, 0x6a5a5040, 0x5a5a4200, 0x5450a0a8, 0xa5a50000, 0xa0a05050, 0x5555a0a0, 0x5a5a5050, 0xaa550000, 0xaa555500, 0xaaaa5500, 0x90909090, 0x94949494, 0xa4a4a4a4, 0xa9a59450, 0x2a0a4250, 0xa5945040, 0xa425054, 0xa5a5a500, 0x55a0a0a0, 0xa8a85454, 0x6a6a4040, 0xa4a45000, 0x1a1a0500, 0x50a4a4, 0xaaa59090, 0x14696914, 0x69691400, 0xa08585a0, 0xaa821414, 0x50a4a450, 0x6a5a0200, 0xa9a58000, 0x5090a0a8, 0xa8a09050, 0x24242424, 0xaa5500, 0x24924924, 0x24499224, 0x50a50a50, 0x500aa550, 0xaaaa4444, 0x66660000, 0xa5a0a5a0, 0x50a050a0, 0x69286928, 0x44aaaa44, 0x66666600, 0xaa444444, 0x54a854a8, 0x95809580, 0x96969600, 0xa85454a8, 0x80959580, 0xaa141414, 0x96960000, 0xaaaa1414, 0xa05050a0, 0xa0a5a5a0, 0x96000000, 0x40804080, 0xa9a8a9a8, 0xaaaaaa44, 0x2a4a5254];
const A3 = [[3, 3, 15, 15, 8, 3, 15, 15, 8, 8, 6, 6, 6, 5, 3, 3, 3, 3, 8, 15, 3, 3, 6, 10, 5, 8, 8, 6, 8, 5, 15, 15, 8, 15, 3, 5, 6, 10, 8, 15, 15, 3, 15, 5, 15, 15, 15, 15, 3, 15, 5, 5, 5, 8, 5, 10, 5, 10, 8, 13, 15, 12, 3, 3], [15, 8, 8, 3, 15, 15, 3, 8, 15, 15, 15, 15, 15, 15, 15, 8, 15, 8, 15, 3, 15, 8, 15, 8, 3, 15, 6, 10, 15, 15, 10, 8, 15, 3, 15, 10, 10, 8, 9, 10, 6, 15, 8, 15, 3, 6, 6, 8, 15, 3, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 3, 15, 15, 8]];
const FACTORS = [[0, 21, 43, 64], [0, 9, 18, 27, 37, 46, 55, 64], [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64]];
// subsets, partition bits, rotation bits, index selection bits, colour bits, alpha bits, endpoint P-bits, shared P-bits, index bits ×2
const MODES = [
  [3, 4, 0, 0, 4, 0, 1, 0, 3, 0], [2, 6, 0, 0, 6, 0, 0, 1, 3, 0], [3, 6, 0, 0, 5, 0, 0, 0, 2, 0], [2, 6, 0, 0, 7, 0, 1, 0, 2, 0],
  [1, 0, 2, 1, 5, 6, 0, 0, 2, 3], [1, 0, 2, 0, 7, 8, 0, 0, 2, 2], [1, 0, 0, 0, 7, 7, 1, 0, 4, 0], [2, 6, 0, 0, 5, 5, 1, 0, 2, 0],
];

/** bits of a 16-byte block, little endian */
function bitsAt(d: Uint8Array, o: number, pos: number, n: number): number {
  let v = 0;
  for (let i = 0; i < n; i++) { const p = pos + i; if (p < 128 && (d[o + (p >> 3)] >> (p & 7)) & 1) v |= 1 << i; }
  return v;
}
const expand = (v: number, bits: number) => { v = (v << (8 - bits)) & 255; return v | (v >> bits); };

function block(d: Uint8Array, o: number, out: Uint8Array, w: number, h: number, bx: number, by: number) {
  let pos = 0;
  let mode = 0;
  while (mode < 8 && !bitsAt(d, o, pos, 1)) { mode++; pos++; }
  pos++;
  if (mode === 8) return; // reserved: transparent
  const [ns, pb, rb, isb, cb, ab, epb, spb, ib0, ib1] = MODES[mode];
  const read = (n: number) => { const v = bitsAt(d, o, pos, n); pos += n; return v; };
  const mp = epb || spb;
  const part = read(pb), rot = read(rb), sel = read(isb);
  const ep: number[][] = [[], [], [], []]; // r, g, b, a: 2 per subset
  for (let c = 0; c < 3; c++) for (let i = 0; i < ns * 2; i++) ep[c][i] = read(cb) << mp;
  for (let i = 0; i < ns * 2; i++) ep[3][i] = ab ? read(ab) << mp : 255;
  if (mp) for (let s = 0; s < ns; s++) {
    const pa = read(mp), pbit = spb ? pa : read(mp);
    for (let c = 0; c < 4; c++) { if (c === 3 && !ab) continue; ep[c][s * 2] |= pa; ep[c][s * 2 + 1] |= pbit; }
  }
  for (let c = 0; c < 3; c++) for (let i = 0; i < ns * 2; i++) ep[c][i] = expand(ep[c][i], cb + mp);
  if (ab) for (let i = 0; i < ns * 2; i++) ep[3][i] = expand(ep[3][i], ab + mp);
  const f0 = FACTORS[ib0 - 2], f1 = ib1 ? FACTORS[ib1 - 2] : f0;
  let off0 = pos, off1 = pos + ns * (16 * ib0 - 1);
  for (let i = 0; i < 16; i++) {
    let sub = 0, anchor = 0;
    if (ns === 2) { sub = (P2[part] >> i) & 1; anchor = sub ? A2[part] : 0; }
    else if (ns === 3) { sub = (P3[part] >>> (2 * i)) & 3; anchor = sub ? A3[sub - 1][part] : 0; }
    const an = i === anchor ? 1 : 0;
    const n0 = ib0 - an, n1 = ib1 ? ib1 - an : 0;
    const i0 = bitsAt(d, o, off0, n0), i1 = ib1 ? bitsAt(d, o, off1, n1) : i0;
    off0 += n0; off1 += n1;
    const fc = sel ? f1[i1] : f0[i0], fa = sel ? f0[i0] : f1[i1];
    const s = sub * 2, mix = (c: number, f: number) => (ep[c][s] * (64 - f) + ep[c][s + 1] * f + 32) >> 6;
    const px = [mix(0, fc), mix(1, fc), mix(2, fc), mix(3, fa)];
    if (rot) { const t = px[3]; px[3] = px[rot - 1]; px[rot - 1] = t; }
    const x = bx + (i & 3), y = by + (i >> 2);
    if (x < w && y < h) out.set(px, (y * w + x) * 4);
  }
}

/** BC7 data, blocks in rows, to RGBA (w × h) */
export function decodeBc7(d: Uint8Array, w: number, h: number): Uint8Array | null {
  const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4);
  if (d.length < bw * bh * 16) return null;
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) block(d, (y * bw + x) * 16, out, w, h, x * 4, y * 4);
  return out;
}
