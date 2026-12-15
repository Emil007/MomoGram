// Pack creation: identify a game file the user owns and read its puzzles into a MomoGram pack.
// Every other file in this folder is one import method and registers itself; all.ts (written by build.mjs)
// loads them. To support a new game, add its details to the file of the method it uses, or add a new file.
import { Pack, scansOf, packProblem, fileMark, ScanStamp } from '../format';
import { loadVorbisSetups } from '../../audio/fsb5';

export interface ImportResult { file: string; ok: boolean; packs: Pack[]; message: string }

export interface Importer {
  name: string;
  /** raised whenever the importer reads more or differently: packs made by an older version can be updated */
  version?: number;
  /** cheap check on the bytes (may be async when the marker needs a nested look) */
  detect(data: Uint8Array, fileName: string): boolean | Promise<boolean>;
  read(data: Uint8Array, fileName: string): Pack[] | Promise<Pack[]>;
  /** brings a pack stored by an older MomoGram up to date (without the game file); true when it changed it */
  upgrade?(pack: Pack): boolean;
  /** older pack ids this importer's pack replaces (old id → new id): the server list hides an old one when the new one is there too */
  replaces?: Record<string, string>;
  /** short codes of the packs it makes (pack id → three characters, starting with a letter), for the puzzle ids
   * players see ("PE1#245", packs/short-id.ts). Never change or reuse one: players quote them. */
  codes?: Record<string, string>;
}

const importers: Importer[] = [];
export function registerImporter(i: Importer) { importers.push(i); }

/** a question an importer asks the player while reading (the file is another version of the game than it knows) */
export interface ImportQuestion { kind: 'version'; game: string; have: string; want: string }
let ask: (q: ImportQuestion) => Promise<boolean> = async () => true;
/** how the app asks (without one, every question is answered yes: the command-line tools) */
export function setImportAsk(fn: (q: ImportQuestion) => Promise<boolean>) { ask = fn; }
/** asks the player; an importer that gets "no" throws ImportCancelled */
export function importAsk(q: ImportQuestion): Promise<boolean> { return ask(q); }
export class ImportCancelled extends Error { constructor() { super('cancelled'); } }
/** every importer's upgrade for a stored pack (see Importer.upgrade); true when the pack changed */
export function upgradeStoredPack(p: Pack): boolean {
  let changed = false;
  for (const i of [...importers, ...setImporters]) if (i.upgrade?.(p)) changed = true;
  return changed;
}

/** the files of a game that is a folder rather than one file (Switch RomFS), from a picked folder or an archive */
export interface GameFiles {
  /** paths relative to what the player picked, with "/" */
  names: string[];
  get(name: string): Promise<Uint8Array | undefined>;
  /** byte length when the caller already knows it, so a folder reimport can see a replaced file */
  size?(name: string): number | undefined;
}
export interface SetImporter {
  name: string;
  version?: number;
  /** the games among the paths: a root folder each (every file under it is the game's) */
  find(names: string[]): string[];
  read(files: GameFiles, root: string): Promise<Pack[]>;
  upgrade?(pack: Pack): boolean;
  /** older pack ids this importer's pack replaces (old id → new id): the server list hides an old one when the new one is there too */
  replaces?: Record<string, string>;
  /** short codes of the packs it makes (pack id → three characters, starting with a letter), for the puzzle ids
   * players see ("PE1#245", packs/short-id.ts). Never change or reuse one: players quote them. */
  codes?: Record<string, string>;
}
const setImporters: SetImporter[] = [];
export function registerSetImporter(i: SetImporter) { setImporters.push(i); }

/** old pack id → the id of the pack that replaces it, as the importers declare it (see Importer.replaces) */
export function replacedPackIds(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of [...importers, ...setImporters]) Object.assign(out, i.replaces);
  return out;
}

/** pack id → short code, as the importers declare them (see Importer.codes); a code declared twice is reported */
let codeCache: Record<string, string> | null = null;
export function packCodes(): Record<string, string> {
  if (codeCache) return codeCache;
  const out: Record<string, string> = {}, owner: Record<string, string> = {};
  for (const i of [...importers, ...setImporters]) for (const [id, c] of Object.entries(i.codes ?? {})) {
    if (owner[c] && owner[c] !== id) console.warn(`pack code ${c} is used for ${owner[c]} and ${id}`);
    owner[c] = id; out[id] = c;
  }
  // the importers register themselves when all.ts is loaded: only keep the list once they have
  if (importers.length) codeCache = out;
  return out;
}

/** the current version of an importer (by name) */
export function importerVersion(name: string): number { return ([...importers, ...setImporters].find(i => i.name === name)?.version ?? 1); }

/** which importer (and version) read a pack, from which file: lets a later import of the same file be skipped */
function stamp(packs: Pack[], imp: { name: string; version?: number }, file: string, size: number, fp?: string) {
  const id = file.replace(/\\/g, '/');
  for (const p of packs) { delete p.source.scan; p.source.scans = [{ by: imp.name, v: imp.version ?? 1, file: id, size, ...(fp ? { fp } : {}) }]; }
}

/** a file read before by the same version of its importer: nothing new can come out of it.
 *  A newer stamp is not final — the importer in this build is what gets to read the file. */
export function alreadyRead(packs: Pack[], file: string, size: number, data?: Uint8Array): Pack | null {
  const id = file.replace(/\\/g, '/').replace(/\/$/, '');
  const base = id.split('/').pop() ?? id;
  // the same name and size isn't enough (two regions' dumps): where the stamp has a fingerprint, it must match too
  let fp: string | undefined;
  const same = (s: ScanStamp) => !s.fp || !data || s.fp === (fp ??= fileMark(data));
  return packs.find(p => scansOf(p).some(s => (s.file === id || s.file === base) && s.size === size && s.v === importerVersion(s.by) && same(s))) ?? null;
}

/** '' / '.' is a game sitting at the top of the pick, not a prefix of every path in the folder */
const blankRoot = (r: string) => r === '' || r === '.' || r === '/';
function topLevelGame(path: string): boolean {
  return path === 'resources.assets' || path === 'puzzledata' || path === 'puzzledata.unity3d'
    || path.startsWith('StreamingAssets/') || path.startsWith('Data/');
}
function underRoot(root: string, path: string): boolean {
  // '.' is the picked folder itself being the game (an unpacked APK): every file in it is the game's, so none is
  // handed to the single-file importers again and a changed file anywhere in it makes the game new
  if (root === '.') return true;
  if (blankRoot(root)) return topLevelGame(path);
  return path.startsWith(root);
}

/** identity of a folder import: the full root, plus a hash of each file's path and byte length.
 *  Null when lengths are unknown — a same file-count patch must be read again, not skipped. */
function folderStamp(root: string, files: GameFiles, impName: string): { file: string; size: number } | null {
  if (!files.size) return null;
  const mine = files.names.filter(n => underRoot(root, n)).sort();
  let h = 2166136261;
  for (const n of mine) {
    const sz = files.size(n);
    if (sz == null || !Number.isFinite(sz) || sz < 0) return null;
    const token = n + '\0' + sz;
    for (let i = 0; i < token.length; i++) h = Math.imul(h ^ token.charCodeAt(i), 16777619);
  }
  return { file: root.replace(/\/$/, '') || impName, size: (h >>> 0) || 1 };
}

/** read the folder games among the files; returns the results and which files they took */
export async function importFileSet(files: GameFiles, each?: (r: ImportResult) => Promise<void>, known: Pack[] = []): Promise<{ results: ImportResult[]; used: (name: string) => boolean }> {
  await loadVorbisSetups();
  const results: ImportResult[] = [], roots: string[] = [];
  const failed: Array<{ root: string; file: string; message: string }> = [];
  // with `each`, every game is handed over as soon as it is read (and its packs are dropped from the result), so a
  // folder with many games never holds all of them in memory
  const push = async (r: ImportResult) => { if (each) { await each(r); r = { ...r, packs: [] }; } results.push(r); };
  for (const imp of setImporters) {
    for (const root of imp.find(files.names)) {
      // a blank root must not hide every later game, and must not be treated as already covered by "" 
      if (!blankRoot(root) && roots.some(r => !blankRoot(r) && root.startsWith(r))) continue;
      // the picked folder itself is a game another importer already took: it is no other game as well
      if (root === '.' && roots.includes('.')) continue;
      const label = root.replace(/\/$/, '') || imp.name;
      const token = folderStamp(root, files, imp.name);
      // only this importer's own stamp counts: every '.' game has the same file name ('.')
      if (token && known.some(p => scansOf(p).some(s => s.by === imp.name && s.file === token.file && s.size === token.size && s.v === importerVersion(s.by)))) {
        roots.push(root);
        await push({ file: label, ok: false, packs: [], message: 'uptodate' }); continue;
      }
      try {
        const { packs, problems } = checked(await imp.read(files, root));
        // only claim the root when this importer actually produced a pack — a speculative find
        // (e.g. every .apk) must not block later importers for the same file
        if (!packs.length) { if (problems.length) failed.push({ root, file: label, message: `${imp.name}: ${problems.join('; ')}` }); continue; }
        roots.push(root);
        stamp(packs, imp, token?.file ?? label, token?.size ?? 0);
        await push({ file: label, ok: true, packs, message: imp.name + (problems.length ? ` (${problems.join('; ')})` : '') });
      } catch (e: any) {
        // wrong game for this importer: leave the files for the next one (do not mark used)
        if (e instanceof ImportCancelled) await push({ file: label, ok: false, packs: [], message: 'cancelled' });
        else failed.push({ root, file: label, message: `${imp.name}: ${e?.message || e}` });
      }
    }
  }
  // a folder no importer could read: say why (the first importer's reason), instead of nothing at all. A root that
  // another importer read after all was just the wrong game for this one.
  const told = new Set<string>();
  for (const f of failed) {
    if (told.has(f.file) || roots.some(r => r === f.root || (!blankRoot(r) && f.root.startsWith(r)))) continue;
    told.add(f.file);
    await push({ file: f.file, ok: false, packs: [], message: f.message });
  }
  return { results, used: n => roots.some(r => underRoot(r, n)) };
}

/** an importer's packs that can be stored, and what is wrong with the others (a broken pack is left out, not saved) */
function checked(packs: Pack[]): { packs: Pack[]; problems: string[] } {
  const ok: Pack[] = [], problems: string[] = [];
  for (const p of packs ?? []) {
    const why = packProblem(p);
    if (why) problems.push(`pack ${typeof p?.id === 'string' ? p.id : '?'} left out: ${why}`); else ok.push(p);
  }
  return { packs: ok, problems };
}

export function is3dsEncrypted(d: Uint8Array): boolean | null {
  // look for an NCCH header and test the NoCrypto flag
  for (let i = 0; i < Math.min(d.length - 0x200, 0x40000); i += 0x40) {
    if (d[i + 0x100] === 0x4e && d[i + 0x101] === 0x43 && d[i + 0x102] === 0x43 && d[i + 0x103] === 0x48) {
      return (d[i + 0x18f] & 4) === 0;
    }
  }
  return null;
}

export async function importGameFile(name: string, data: Uint8Array): Promise<ImportResult> {
  await loadVorbisSetups();
  // an importer that recognises the file but fails on it doesn't end the search: a broader one may have claimed a
  // file that is another's (its error is told only if no importer reads it)
  let first: ImportResult | null = null;
  for (const imp of importers) {
    let ok = false;
    try { ok = !!(await imp.detect(data, name)); } catch { ok = false; }
    if (!ok) continue;
    try {
      const { packs, problems } = checked(await imp.read(data, name));
      if (!packs.length && problems.length) { first ??= { file: name, ok: false, packs: [], message: `${imp.name}: ${problems.join('; ')}` }; continue; }
      stamp(packs, imp, name, data.length, fileMark(data));
      if (packs.length) return { file: name, ok: true, packs, message: imp.name + (problems.length ? ` (${problems.join('; ')})` : '') };
    } catch (e: any) {
      if (e instanceof ImportCancelled) return { file: name, ok: false, packs: [], message: 'cancelled' };
      first ??= { file: name, ok: false, packs: [], message: `${imp.name}: ${e.message || e}` };
    }
  }
  if (first) return first;
  if (/\.(cia|3ds|cci|cxi)$/i.test(name) && is3dsEncrypted(data)) return { file: name, ok: false, packs: [], message: 'encrypted' };
  return { file: name, ok: false, packs: [], message: 'unsupported' };
}
