// .NET assemblies (Unity's Managed/*.dll): the string literals a method loads, in the order the code loads them.
//
// The metadata root ("BSJB") lists the streams; "#US" holds the user strings (UTF-16, length-prefixed). An `ldstr`
// instruction is opcode 0x72 followed by a token 0x70xxxxxx, where xxxxxx is the offset in "#US". Scanning the file
// for that byte pattern finds every literal in code order without a full IL decoder. Some of the hits are not real
// instructions (the same bytes inside other data); callers look for a known run of literals, so a stray hit
// does not matter.

export interface Literal { at: number; text: string }

function streams(d: Uint8Array): Map<string, { off: number; size: number }> | null {
  let m = -1;
  for (let i = 0; i + 4 <= d.length; i++) if (d[i] === 0x42 && d[i + 1] === 0x53 && d[i + 2] === 0x4a && d[i + 3] === 0x42) { m = i; break; }
  if (m < 0 || m + 20 > d.length) return null;
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
  const vl = dv.getUint32(m + 12, true);
  let p = m + 16 + vl;
  if (p + 4 > d.length) return null;
  const n = dv.getUint16(p + 2, true);
  p += 4;
  const out = new Map<string, { off: number; size: number }>();
  for (let k = 0; k < n && p + 8 < d.length; k++) {
    const off = dv.getUint32(p, true), size = dv.getUint32(p + 4, true);
    p += 8;
    let e = p;
    while (e < d.length && d[e]) e++;
    out.set(String.fromCharCode(...d.subarray(p, e)), { off: m + off, size });
    p = (e + 4) & ~3;
  }
  return out;
}

/** every `ldstr` literal in the assembly, in file order (empty when it is not a .NET assembly) */
export function ldstrLiterals(d: Uint8Array): Literal[] {
  const us = streams(d)?.get('#US');
  if (!us) return [];
  const dec = new TextDecoder('utf-16le');
  const str = (tok: number): string | null => {
    let i = us.off + tok;
    if (tok <= 0 || tok >= us.size || i >= d.length) return null;
    const b = d[i];
    let n: number;
    if (!(b & 0x80)) { n = b; i += 1; }
    else if ((b & 0xc0) === 0x80) { n = ((b & 0x3f) << 8) | d[i + 1]; i += 2; }
    else { n = ((b & 0x1f) << 24) | (d[i + 1] << 16) | (d[i + 2] << 8) | d[i + 3]; i += 4; }
    if (n < 1 || i + n > us.off + us.size) return null;
    return dec.decode(d.subarray(i, i + n - 1)); // the last byte is a flag, not text
  };
  const out: Literal[] = [];
  for (let i = 0; i + 5 <= d.length; i++) {
    if (d[i] !== 0x72 || d[i + 4] !== 0x70) continue;
    const s = str(d[i + 1] | (d[i + 2] << 8) | (d[i + 3] << 16));
    if (s !== null) out.push({ at: i, text: s });
  }
  return out;
}
