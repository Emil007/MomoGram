// A Unity Texture2D as RGBA pixels, top row first, read through the object's type tree (asset bundles carry one).
// Pixels inline ("image data") or in the bundle's .resS (m_StreamData); formats RGB24 (3), RGBA32 (4), DXT1 (10),
// DXT5 (12), BC7 (25). Textures in the Switch GPU's block-linear layout (they carry a platform blob, whose third
// number is the block height: log2 of the GOBs per block) are put back in rows first.
import { UObject, readTyped } from './unity';
import { decodeDxt, deswizzle } from './dxt';
import { decodeBc7 } from './bc7';
import { Img } from './sprites';
import { textureSize } from './unity-texture';

export function textureImage(o: UObject, resources: Map<string, Uint8Array>): Img | null {
  const t: any = readTyped(o);
  if (!t) return null;
  const w = t.m_Width, h = t.m_Height, fmt = t.m_TextureFormat;
  if (!(w > 0 && h > 0 && w <= 4096 && h <= 4096)) return null;
  let data: Uint8Array | undefined = t['image data']?.length ? t['image data'] : undefined;
  const sd = t.m_StreamData;
  if (!data && sd?.size) {
    const res = resources.get(String(sd.path).replace(/^archive:\/[^/]+\//, ''));
    const off = Number(sd.offset);
    if (res && off + sd.size <= res.length) data = res.subarray(off, off + sd.size);
  }
  if (!data) return null;
  const blob: Uint8Array | undefined = t.m_PlatformBlob?.length ? t.m_PlatformBlob : undefined;
  if (blob) {
    if (blob.length < 12) return null;
    const gobs = 1 << new DataView(blob.buffer, blob.byteOffset, blob.byteLength).getUint32(8, true);
    if (gobs > 32) return null;
    // 16-byte units: one BC7 / DXT5 block, two DXT1 blocks, four RGBA32 pixels
    const ux = fmt === 4 ? Math.ceil(w / 4) : fmt === 10 ? Math.ceil(w / 8) : Math.ceil(w / 4);
    const uy = fmt === 4 ? h : Math.ceil(h / 4);
    if (![4, 10, 12, 25].includes(fmt)) return null;
    const ds = deswizzle(data, ux, uy, gobs), padX = Math.ceil(ux / 4) * 4;
    const rowLen = fmt === 10 ? Math.ceil(w / 4) * 8 : ux * 16; // DXT1: an odd block count leaves half a unit
    const rows = new Uint8Array(rowLen * uy);
    for (let y = 0; y < uy; y++) rows.set(ds.subarray(y * padX * 16, y * padX * 16 + rowLen), y * rowLen);
    data = rows;
  }
  let rgba: Uint8Array | null = null;
  if (fmt === 10 || fmt === 12) rgba = decodeDxt(data, w, h, fmt);
  else if (fmt === 25) rgba = decodeBc7(data, w, h);
  else if (fmt === 4 && data.length >= w * h * 4) rgba = data.slice(0, w * h * 4);
  else if (fmt === 3 && data.length >= w * h * 3) {
    rgba = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) { rgba[i * 4] = data[i * 3]; rgba[i * 4 + 1] = data[i * 3 + 1]; rgba[i * 4 + 2] = data[i * 3 + 2]; rgba[i * 4 + 3] = 255; }
  }
  if (!rgba) return null;
  // Unity stores the bottom row first
  const out = new Uint8Array(rgba.length), row = w * 4;
  for (let y = 0; y < h; y++) out.set(rgba.subarray((h - 1 - y) * row, (h - y) * row), y * row);
  return { w, h, rgba: out };
}

/**
 * A Texture2D of a player file without type trees (Unity 2017 / 2018: PICROSS S, S2, Kemono Friends), read from
 * its two ends: name, size and format at the start (see textureSize), the pixels or their place in the .resS at
 * the end (image data, then m_StreamData: offset, size, path). `resource` gives the .resS next to the file.
 */
export function rawTextureImage(o: UObject, resource: (path: string) => Uint8Array | undefined): Img | null {
  const s = textureSize(o);
  if (!s) return null;
  const { w, h, format: fmt } = s;
  const d = o.data, L = d.length, dv = new DataView(d.buffer, d.byteOffset, L);
  const u32 = (p: number) => p >= 0 && p + 4 <= L ? dv.getUint32(p, true) : -1;
  // m_StreamData.path: the last field
  let p = -1;
  for (let n = 0; n < 256; n++) { const q = L - ((n + 3) & ~3) - 4; if (q > 16 && u32(q) === n) { p = q; break; } }
  if (p < 0) return null;
  const path = new TextDecoder().decode(d.subarray(p + 4, p + 4 + u32(p))), size = u32(p - 4), offset = u32(p - 8);
  let data: Uint8Array | undefined;
  if (path && size > 0) {
    const r = resource(path);
    if (r && offset + size <= r.length) data = r.subarray(offset, offset + size);
  } else {
    // inline: image data (u32 length, bytes) right before m_StreamData
    const end = p - 8;
    for (let q = end - 4; q > 16; q -= 4) { const n = u32(q); if (n > 0 && n <= end - q - 4 && q + 4 + Math.ceil(n / 4) * 4 === end) { data = d.subarray(q + 4, q + 4 + n); break; } if (end - q > 64 << 20) break; }
  }
  if (!data) return null;
  let rgba: Uint8Array | null = null;
  if (fmt === 10 || fmt === 12) rgba = decodeDxt(data, w, h, fmt);
  else if (fmt === 25) rgba = decodeBc7(data, w, h);
  else if (fmt === 4 && data.length >= w * h * 4) rgba = data.slice(0, w * h * 4);
  else if (fmt === 1 && data.length >= w * h) { rgba = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) rgba.set([255, 255, 255, data[i]], i * 4); }
  if (!rgba) return null;
  const out = new Uint8Array(rgba.length), row = w * 4;
  for (let y = 0; y < h; y++) out.set(rgba.subarray((h - 1 - y) * row, (h - y) * row), y * row);
  return { w, h, rgba: out };
}
