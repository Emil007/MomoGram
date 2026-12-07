// A Unity Texture2D as RGBA pixels, top row first, read through the object's type tree (asset bundles carry one).
// Pixels inline ("image data") or in the bundle's .resS (m_StreamData); formats RGB24 (3), RGBA32 (4), DXT1 (10),
// DXT5 (12). Swizzled textures (a platform blob) are not read.
import { UObject, readTyped } from './unity';
import { decodeDxt } from './dxt';
import { Img } from './sprites';

export function textureImage(o: UObject, resources: Map<string, Uint8Array>): Img | null {
  const t: any = readTyped(o);
  if (!t) return null;
  const w = t.m_Width, h = t.m_Height, fmt = t.m_TextureFormat;
  if (!(w > 0 && h > 0 && w <= 4096 && h <= 4096)) return null;
  if (t.m_PlatformBlob?.length) return null;
  let data: Uint8Array | undefined = t['image data']?.length ? t['image data'] : undefined;
  const sd = t.m_StreamData;
  if (!data && sd?.size) {
    const res = resources.get(String(sd.path).replace(/^archive:\/[^/]+\//, ''));
    const off = Number(sd.offset);
    if (res && off + sd.size <= res.length) data = res.subarray(off, off + sd.size);
  }
  if (!data) return null;
  let rgba: Uint8Array | null = null;
  if (fmt === 10 || fmt === 12) rgba = decodeDxt(data, w, h, fmt);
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
