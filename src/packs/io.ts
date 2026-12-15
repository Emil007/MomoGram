// Reading and writing packs: the .momopack file (one zip with the pack and all its files) and the user's game
// files, from loose files or archives.
import { Pack, PackAsset, packProblem, pickAny, Lang } from './format';
import { alreadyRead, importGameFile, importFileSet } from './importers/index';
import './importers/all';
import { storage } from '../store';
import { makeZip, unzipAll } from '../util/files';

/**
 * A .momopack is a zip:
 *   pack.json        the pack, with "rev": when this version of it was made (ms since 1970)
 *   assets/<name>    its music, pictures and other files
 * Packs without "rev" (older pack files, packs stored before revisions) count as revision 1.
 */
export const packRev = (p: Pack) => p.rev ?? 1;
export const momopackName = (p: Pack) => p.id.replace(/[^a-z0-9._-]+/gi, '_') + '.momopack';

/** a new revision: newer than every earlier one made on any device (and never 1, which means "old format") */
export const newRev = () => Date.now();

/** the stored pack with all its files, as one .momopack */
export async function momopackOf(p: Pack): Promise<Uint8Array> {
  const { assets: _, ...rest } = p;
  const entries: Array<{ name: string; text?: string; data?: Uint8Array }> = [{ name: 'pack.json', text: JSON.stringify(rest) }];
  for (const a of await storage.assetNames(p.id).catch(() => [] as string[])) {
    const data = await storage.loadAsset(p.id, a);
    if (data) entries.push({ name: 'assets/' + a, data });
  }
  return makeZip(entries);
}

export interface ReadResult { made: Pack[]; msgs: string[]; fromPackFiles: number; /** the packs that came from pack files (not read from a game here) */ packFiles: Pack[] }

/** an export zip holds .momopack files; deeper nesting than this is ignored */
const MOMOPACK_NEST = 3;

/** the packs in a set of files: every pack.json with the assets/ beside it */
function readPackFiles(entries: Array<{ name: string; data: Uint8Array }>, lang: Lang): { made: Pack[]; msgs: string[]; used: Set<string> } {
  const out = { made: [] as Pack[], msgs: [] as string[] };
  const count = (p: Pack) => p.levels.reduce((a, l) => a + l.puzzles.length, 0);
  const used = new Set<string>();
  for (const e of entries) {
    if (!/(^|\/)pack\.json$/i.test(e.name)) continue;
    let p: any;
    try { p = JSON.parse(new TextDecoder().decode(e.data)); } catch { continue; }
    // a pack file from anywhere: one that would break the pack list or later imports is left out, with the reason
    // (a game's own file of that name is no pack and stays quiet)
    const why = packProblem(p);
    if (why) { if (p?.format === 'momogram-pack') out.msgs.push(`✕ ${e.name}: ${why}`); continue; }
    used.add(e.name);
    const base = e.name.replace(/[^/]*$/, '');
    const dir = base + 'assets/';
    const assets: PackAsset[] = [];
    for (const x of entries) {
      if (!x.name.startsWith(dir)) continue;
      const rel = x.name.slice(dir.length).replace(/\\/g, '/');
      if (!rel || rel.split('/').some(p => !p || p === '.' || p === '..')) continue;
      used.add(x.name);
      assets.push({ name: rel, data: x.data });
    }
    if (assets.length) p.assets = assets;
    out.made.push(p);
    out.msgs.push(`✓ ${pickAny(p.title, lang)} (${count(p)})`);
  }
  return { ...out, used };
}

/**
 * What's in a set of files (already taken out of an archive): MomoGram packs (pack.json + assets/), with their
 * files, and games. .momopack files inside are opened too (an "export all" zip holds one per pack).
 */
export async function readEntries(entries: Array<{ name: string; data: Uint8Array }>, lang: Lang, t: (k: string) => string, known: Pack[] = [], depth = 0): Promise<ReadResult> {
  const out: ReadResult = { made: [], msgs: [], fromPackFiles: 0, packFiles: [] };
  const count = (p: Pack) => p.levels.reduce((a, l) => a + l.puzzles.length, 0);
  // (system clutter goes; pictures and texts only where games are looked for: a pack's assets/ may hold such files)
  entries = entries.filter(e => !/(^|\/)(__MACOSX|\.)/.test(e.name));
  const all = entries;
  for (const e of entries.filter(e => /\.momopack$/i.test(e.name))) {
    if (depth >= MOMOPACK_NEST) { out.msgs.push(`✕ ${e.name}`); continue; }
    let inner: Array<{ name: string; data: Uint8Array }>;
    try { inner = unzipAll(e.data); } catch { out.msgs.push(`✕ ${e.name}`); continue; }
    // a .momopack is pack.json and its assets/, nothing else: nothing in it is read as a game (a file from someone
    // else must not run through every importer, or bring in more packs than the one it says it is)
    const r = readPackFiles(inner.filter(x => x.name === 'pack.json' || x.name.startsWith('assets/')), lang);
    out.made.push(...r.made); out.msgs.push(...r.msgs); out.fromPackFiles += r.made.length; out.packFiles.push(...r.made);
  }
  const r = readPackFiles(all, lang);
  out.made.push(...r.made); out.msgs.push(...r.msgs); out.fromPackFiles += r.made.length; out.packFiles.push(...r.made);
  const used = r.used;
  entries = entries.filter(e => !used.has(e.name) && !/\.(url|txt|nfo|jpg|png|md)$/i.test(e.name));
  // games that are folders (Switch): handed over as a whole
  const byName = new Map(entries.map(e => [e.name, e]));
  const sets = await importFileSet({
    names: entries.map(e => e.name),
    get: async n => byName.get(n)?.data,
    size: n => byName.get(n)?.data.length,
  }, undefined, known);
  for (const r of sets.results) {
    if (r.ok) {
      const rev = newRev();
      for (const p of r.packs) { p.source.file = r.file; p.rev = rev; out.made.push(p); }
      out.msgs.push(`✓ ${r.packs.map(p => `${pickAny(p.title, lang)} (${count(p)})`).join(', ')}`);
    } else out.msgs.push(r.message === 'uptodate' ? `= ${r.file}: ${t('upToDate')}` : `✕ ${r.file}: ${r.message === 'unsupported' ? t('unsupported') : r.message}`);
  }
  for (const e of entries) if (sets.used(e.name)) used.add(e.name);
  // everything else is read as a game
  for (const e of entries) {
    if (used.has(e.name) || /\.(json|momopack)$/i.test(e.name)) continue;
    // read before by the same version of its importer: nothing new can come out of it
    const seen = alreadyRead(known, e.name, e.data.length, e.data);
    if (seen) { out.msgs.push(`= ${pickAny(seen.title, lang)}: ${t('upToDate')}`); continue; }
    const r = await importGameFile(e.name, e.data);
    if (r.ok) {
      // read from the game just now: a new revision of this pack
      const rev = newRev();
      for (const p of r.packs) { p.source.file = e.name; p.rev = rev; out.made.push(p); }
      out.msgs.push(`✓ ${r.packs.map(p => `${pickAny(p.title, lang)} (${count(p)})`).join(', ')}`);
    } else {
      out.msgs.push(`✕ ${e.name}: ${r.message === 'encrypted' ? t('encrypted') : r.message === 'unsupported' ? t('unsupported') : r.message === 'cancelled' ? t('importCancelled') : r.message}`);
    }
  }
  return out;
}
