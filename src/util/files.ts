// File helpers: zip in/out (fflate), downloads, hashing.
import { unzipSync, zipSync, strToU8 } from 'fflate';

/**
 * Zip safety for local import / .momopack. One member at a time: skip path traversal, and skip a single absurd
 * member (over 2 GiB). All members together may declare at most 50 times the zip's size plus 256 MiB (a zip of
 * every game still opens: games don't pack that tightly; a few KB pointing 40 times at one stream with 2 GiB
 * each don't).
 */
const UNZIP_MAX_ONE = 2 * 1024 * 1024 * 1024;

function unzipMemberOk(f: { name: string; originalSize: number }): boolean {
  if (f.name.endsWith('/')) return false;
  if (f.name.split('/').some(seg => seg === '..') || f.name.startsWith('/') || f.name.includes('\\') || /^[a-zA-Z]:/.test(f.name)) return false;
  // Compare the real size. `>>> 0` would wrap a 4 GiB+ bomb back under 2 GiB.
  if (!Number.isFinite(f.originalSize) || f.originalSize < 0 || f.originalSize > UNZIP_MAX_ONE) return false;
  return true;
}
/** a filter that also keeps the members' total within the budget for this zip */
function budget(zipSize: number, also: (name: string) => boolean = () => true) {
  let left = zipSize * 50 + 256 * 1024 * 1024;
  return (f: { name: string; originalSize: number }) => {
    if (!unzipMemberOk(f) || !also(f.name)) return false;
    if ((left -= f.originalSize) < 0) throw new Error('This zip unpacks to far more than it holds.');
    return true;
  };
}
/** fflate hands out views of a buffer of the declared size: a member that's smaller is copied, so the rest goes */
const tight = <T extends Uint8Array>(d: T): T => (d.byteLength < d.buffer.byteLength ? d.slice() as T : d);

export async function unzipFirst(data: Uint8Array, name: RegExp): Promise<Uint8Array | null> {
  const files = unzipSync(data, { filter: budget(data.length, n => name.test(n)) });
  const k = Object.keys(files)[0];
  return k ? tight(files[k]) : null;
}

export function unzipAll(data: Uint8Array): Array<{ name: string; data: Uint8Array }> {
  return Object.entries(unzipSafe(data)).map(([name, d]) => ({ name, data: d }));
}
/** every member, by name (the importers' APKs): the same checks as unzipAll */
export function unzipSafe(data: Uint8Array): Record<string, Uint8Array> {
  const files = unzipSync(data, { filter: budget(data.length) });
  for (const k of Object.keys(files)) files[k] = tight(files[k]);
  return files;
}

/** zip entry name with `..` and absolute bits removed, so an export cannot leave the archive */
function zipMemberName(name: string): string | null {
  if (name.includes('\0')) return null;
  const out: string[] = [];
  for (const p of name.replace(/\\/g, '/').split('/')) {
    if (p === '' || p === '.' || p === '..') { if (p === '..') out.pop(); continue; }
    out.push(p);
  }
  return out.length ? out.join('/') : null;
}

/** files that are compressed already (deflating them again only costs time): stored as they are */
const PACKED = /\.(ogg|opus|mp3|m4a|png|jpe?g|webp|gif|zip|7z|rar|gz|momopack|spcsnap)$/i;

export function makeZip(entries: Array<{ name: string; text?: string; data?: Uint8Array }>): Uint8Array {
  const o: Record<string, [Uint8Array, { level: 0 | 6 | 9 }]> = {};
  for (const e of entries) {
    const name = zipMemberName(e.name);
    if (!name) continue;
    const d = e.data ?? strToU8(e.text ?? '');
    // text and small files: the best compression; big binaries (DS sound data, ADPCM streams): a faster level
    o[name] = [d, { level: PACKED.test(name) ? 0 : e.data === undefined || d.length < 1 << 20 ? 9 : 6 }];
  }
  return zipSync(o);
}

export function download(name: string, data: Uint8Array | string, type = 'application/octet-stream') {
  const blob = new Blob([typeof data === 'string' ? data : (data as Uint8Array<ArrayBuffer>)], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export async function sha1(data: Uint8Array): Promise<string> {
  const h = await crypto.subtle.digest('SHA-1', data as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// ---- stored-asset compression: only where it actually saves space ----
// Stored as { z: deflated, n: size } or { r: the file as it is }: whether a file is compressed is kept beside it,
// never guessed from its bytes (a real file may begin like a compressed one). Entries of versions before 0.65 are
// the bytes themselves, compressed ones beginning with "MGZ1": those are still read, with a cap on the size.
import { deflate, inflateSync, Inflate } from 'fflate';

export type StoredAsset = Uint8Array | { z: Uint8Array; n: number } | { r: Uint8Array };
const MGZ = [0x4d, 0x47, 0x5a, 0x31];
/** the biggest file a stored entry may unpack to */
const ASSET_MAX = 256 << 20;

/** compress off the main thread (fflate worker); kept as it is when compression saves < 10 % */
export function compressAsset(d: Uint8Array): Promise<StoredAsset> {
  return new Promise(res => {
    deflate(d, { level: 9, mem: 8 }, (err, z) => res(err || z.length > d.length * 0.9 ? { r: d } : { z, n: d.length }));
  });
}
export function decompressAsset(v: StoredAsset): Uint8Array {
  if (v instanceof Uint8Array) return v.length > 4 && MGZ.every((b, i) => v[i] === b) ? inflateCapped(v.subarray(4), ASSET_MAX) : v;
  if ('r' in v) return v.r;
  if (!(v.n >= 0 && v.n <= ASSET_MAX)) throw new Error('stored file too big');
  const out = inflateSync(v.z, { out: new Uint8Array(v.n) });
  if (out.length !== v.n) throw new Error('stored file broken');
  return out;
}
/** inflate, giving up past `cap` bytes (a small entry must not unpack to gigabytes) */
function inflateCapped(z: Uint8Array, cap: number): Uint8Array {
  const parts: Uint8Array[] = []; let n = 0;
  const inf = new Inflate(c => { n += c.length; if (n > cap) throw new Error('stored file too big'); parts.push(c); });
  for (let i = 0; i < z.length; i += 65536) inf.push(z.subarray(i, i + 65536), i + 65536 >= z.length);
  const out = new Uint8Array(n); let o = 0;
  for (const c of parts) { out.set(c, o); o += c.length; }
  return out;
}

// ---- save files (.momosave): gzip-compressed JSON ----
import { gzipSync, gunzipSync, strFromU8 } from 'fflate';
export function packSave(obj: unknown): Uint8Array { return gzipSync(strToU8(JSON.stringify(obj)), { level: 9 }); }
export function unpackSave(d: Uint8Array): any {
  const raw = d[0] === 0x1f && d[1] === 0x8b ? gunzipSync(d) : d; // also accepts plain JSON
  return JSON.parse(strFromU8(raw));
}
