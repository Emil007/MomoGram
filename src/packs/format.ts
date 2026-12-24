// MomoGram pack format. A pack is plain JSON (pack.json), optionally zipped together with
// other packs. Packs are generated locally by the user from games they own; none ship with MomoGram.

export type Lang = 'en' | 'de' | 'fr' | 'it' | 'es' | 'ja' | 'ko';
export type Text = Partial<Record<Lang, string>>;
export type Rules = 'normal' | 'free';

/**
 * A solved-picture animation in the 4bpp sprite format of the DS (see rom/dsgfx.ts): the files of the pack's
 * animation asset (`Pack.anims`) with its 16-colour palette and tiles, and the script of sprite cells per frame.
 */
export interface AnimRef {
  palette: number;
  tiles: number;
  /** list of [sprite cells (attr0, attr1, attr2)[], frames] */
  script: Array<{ cells: Array<[number, number, number]>; frames: number }>;
  loopTo: number;
}

export interface PackPuzzle {
  /** an animated solved picture (in the files of `Pack.anims`) */
  anim?: AnimRef;
  /** where a puzzle comes from when it is shown outside its game (daily, random) */
  from?: string;
  /** the same puzzle in its game ("<pack id>/<puzzle id>"): solving it here counts there too (daily puzzles) */
  origin?: string;
  /** only in this region's release of the game (set when regions are merged) */
  exclusive?: string;
  /** stable id within the pack, e.g. "n01-03" */
  id: string;
  width: number;
  height: number;
  /** one string per row, '#' = filled, '.' = empty */
  rows: string[];
  name?: Text;
  /** optional full-colour solved picture: one string per row of palette indices (base36), '.' = use default */
  color?: { palette: string[]; rows: string[] };
  /** Mega version from the game: which lines are paired (the first line of each pair); see game/mega.ts */
  mega?: { rows: number[]; cols: number[] };
  /** a puzzle the game has only as a Mega puzzle: shown in Mega mode only */
  megaOnly?: boolean;
  /** the colour picture is the game's own colour puzzle (played in Colour mode as it is) */
  colorGame?: boolean;
  /** a puzzle the game has only as a colour puzzle: shown in Colour mode only */
  colorOnly?: boolean;
  /**
   * Torus check (game/torus-check.ts): "<check version>+<picture hash>" when the picture is played in Torus mode,
   * "<check version>-<picture hash>" when not. Set when a game is imported or later in the background; it travels
   * with the pack to the server, so other players' devices need not check again. A mark for another picture or
   * another check version counts as not checked.
   */
  torus?: string;
  /**
   * The modes beyond normal this puzzle is played in, one letter each ("m" Mega, "c" Color, "t" Torus, …), as the
   * checks of game/mode-check.ts found when the game was imported. Valid while the pack's `modeGen` matches.
   */
  modes?: string;
  /** the clue variants' data per mode letter (game/variants.ts buildVariant; m: the lines Mega joins, game/mega.ts megaText): lines shown plain, hidden numbers, … */
  mx?: Record<string, string>;
  /** how hard the picture is, as measured on import (game/mode-check.ts puzzleModes): [line-solver passes, 1 when
   *  lines alone solve it, torus-solver passes (Torus puzzles only)]. Raw numbers: the par times are worked out from
   *  them by the app and the server (a new formula needs no new import) */
  dr?: number[];
}

export interface PackLevel {
  id: string;
  title: Text;
  /** name of the level's group (mode), shown when a pack has several */
  groupTitle?: Text;
  rules: Rules;
  puzzles: PackPuzzle[];
  /** puzzles solved (across the pack) needed to unlock; 0 = open */
  unlockAfter?: number;
  /** unlocked when every other level in the same group is cleared under the time limit */
  extra?: boolean;
  group?: string;
}

/** Look & sound of the original game. Music lives in separate asset files next to the pack (never in the JSON). */
export interface PackTheme {
  /** colours imitating the original: an accent colour (UI and grid tint), optional explicit fill / background */
  palette?: {
    accent: string; fill?: string; bg?: string; cell?: string; grid?: string; clue?: string; cross?: string; cursor?: string; hint?: string;
    /** the board's design: dmg / gbc (Game Boy), switch / 3ds (the Switch / 3DS games' designs), stone, notebook, ds, logic (see theme.ts), default (MomoGram's look in the game's colours) */
    style?: 'dmg' | 'gbc' | 'switch' | '3ds' | 'stone' | 'notebook' | 'ds' | 'logic' | 'default';
    /** exact board colours and shape settings of the game, over the style's own (see Theme in game/view.ts) */
    board?: Record<string, string | number | boolean | string[]>;
    /** screen colours around the board: page background, panels, top bar */
    screen?: { bg?: string; panel?: string; top?: string };
    /** more board colours (used by the switch style): guide lines every 5, the cursor's line in the clues and on the board, marks, solved clues */
    grid5?: string; clueFocus?: string; hl?: string; mark?: string; done?: string; cursorBox?: string; mistake?: string;
  };
  /**
   * the game's other board designs (an option in the game, like a dark mode), each with its name from the game;
   * `palette` is the game's default design. Same board graphics (skin) for all.
   */
  designs?: Array<{ key: string; name: Text; palette: NonNullable<PackTheme['palette']> }>;
  /** asset names per role; an SDAT asset also names the sequence ("sound.sdat#SEQ_NAME") */
  music?: Partial<Record<'menu' | 'play' | 'play2' | 'clear' | 'title', string>>;
  /** the pack has coloured solved pictures (asset pictures.bin) */
  pictures?: boolean;
  /**
   * the game's own board graphics, in asset skin.bin (packPictures): "fill", "cross", "cursor" as drawn on a cell
   * of `cell` pixels, and the clue digits "n<number>" (normal), "d<number>" (solved), "c<number>" (cursor's line).
   * tint: the pictures are white and take the board's colours; digits are then "w<number>", one for every state
   */
  skin?: { cell: number; tint?: boolean };
  /** every in-game track the game offers (random music picks from these); defaults to play / play2 */
  tracks?: string[];
  /** every song of the game, also those it plays nowhere MomoGram knows of (for the sound test) */
  songs?: string[];
  /** songs the player switched off: never played */
  off?: string[];
  /** several songs for a role (the first is also in `music`, for older versions of MomoGram) */
  roles?: Partial<Record<'title' | 'menu' | 'clear', string[]>>;
  /** when the player last changed where songs are played (sound test): such a pack keeps its tags on a new import */
  edited?: number;
}

/** small picture of the game: width × height RGBA pixels, base64 */
/**
 * A colour from a pack, safe to put into a style attribute: packs come from files and from other players on a
 * server, so anything that isn't a plain colour (hex, rgb()/hsl() with numbers, a colour name) becomes `fallback`.
 */
export function safeColor(c: unknown, fallback = '#202020'): string {
  return typeof c === 'string' && /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\([0-9.,%\s/]+\)|[a-z]{3,20})$/i.test(c.trim()) ? c.trim() : fallback;
}

export interface PackIcon { w: number; h: number; rgba: string }

/** the biggest an icon is kept (it is shown at 26 px, up to three times that in screen pixels) */
const ICON_MAX = 96;
/** a big icon made smaller (each new pixel the average of those it covers); a small one stays as it is */
export function slimIcon(ic: PackIcon): PackIcon {
  const big = Math.max(ic.w, ic.h);
  if (!(big > ICON_MAX)) return ic;
  const src = Uint8Array.from(atob(ic.rgba), c => c.charCodeAt(0));
  if (src.length !== ic.w * ic.h * 4) return ic;
  const w = Math.max(1, Math.round(ic.w * ICON_MAX / big)), h = Math.max(1, Math.round(ic.h * ICON_MAX / big)), out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = x * ic.w / w, x1 = (x + 1) * ic.w / w, y0 = y * ic.h / h, y1 = (y + 1) * ic.h / h;
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let v = Math.floor(y0); v < y1; v++) for (let u = Math.floor(x0); u < x1; u++) {
      const part = (Math.min(u + 1, x1) - Math.max(u, x0)) * (Math.min(v + 1, y1) - Math.max(v, y0)), i = (v * ic.w + u) * 4, al = src[i + 3] * part;
      r += src[i] * al; g += src[i + 1] * al; b += src[i + 2] * al; a += al; n += part;
    }
    const o = (y * w + x) * 4;
    if (a > 0) { out[o] = Math.round(r / a); out[o + 1] = Math.round(g / a); out[o + 2] = Math.round(b / a); }
    out[o + 3] = Math.round(a / n);
  }
  return makeIcon(w, h, out);
}

export function makeIcon(w: number, h: number, px: Uint8Array): PackIcon {
  let bin = '';
  for (let i = 0; i < px.length; i++) bin += String.fromCharCode(px[i]);
  return { w, h, rgba: btoa(bin) };
}

/** Binary file belonging to a pack (music), kept in IndexedDB and written next to the pack in zip exports. */
export interface PackAsset { name: string; data: Uint8Array }

export interface ScanStamp { by: string; v: number; file: string; size: number; /** a quick fingerprint of the file's content (fileMark) */ fp?: string }
/** a quick fingerprint of a file: its first and last 64 KB (two dumps of one size, e.g. two regions, differ there) */
export function fileMark(d: Uint8Array): string {
  let a = 0x811c9dc5, b = 0x9e3779b1 ^ d.length;
  const step = (c: number) => { a = Math.imul(a ^ c, 0x01000193) >>> 0; b = Math.imul(b ^ c, 0x5bd1e995) >>> 0; };
  for (let i = 0, n = Math.min(d.length, 65536); i < n; i++) step(d[i]);
  for (let i = Math.max(65536, d.length - 65536); i < d.length; i++) step(d[i]);
  return a.toString(36) + b.toString(36);
}
/** the files a pack was read from (older packs only remember the last one) */
export function scansOf(p: Pack): ScanStamp[] { return p.source.scans ?? (p.source.scan ? [p.source.scan] : []); }
/** both lists of files, one entry per file (the newer importer version wins) */
export function joinScans(a: ScanStamp[], b: ScanStamp[]): ScanStamp[] {
  const m = new Map<string, ScanStamp>();
  for (const s of [...a, ...b]) { const k = s.file + '|' + s.size + '|' + (s.fp ?? ''), o = m.get(k); if (!o || s.v >= o.v) m.set(k, s); }
  return [...m.values()];
}

export interface Pack {
  format: 'momogram-pack';
  version: 1;
  id: string;
  title: Text;
  /** where the puzzles came from, shown in the pack manager */
  source: {
    game: string; platform: string; region?: string; developer?: string; year?: number; file?: string; sha1?: string;
    /** older packs: the last import only (see scans) */
    scan?: ScanStamp;
    /** every file this pack was read from (a game can come from several: regions, revisions, copies in an archive):
     * importer, its version, the file (name and size), so reading one of them again can be skipped */
    scans?: ScanStamp[];
  };
  levels: PackLevel[];
  createdBy?: string;
  theme?: PackTheme;
  /** solved-picture animations: one asset holding many small files, split at these offsets (`PackPuzzle.anim`) */
  anims?: { asset: string; offsets: number[] };
  /** the game's own icon, read from the user's file (RGBA, base64) */
  icon?: PackIcon;
  /** revision: when this version of the pack was made (ms since 1970); missing = 1, older pack files */
  rev?: number;
  /** the versions of the mode checks its puzzles' `modes` come from (game/mode-check.ts) */
  modeGen?: Record<string, number>;
  /** only while importing: assets the importer extracted (stored separately, stripped before saving) */
  assets?: PackAsset[];
}

export function rowsFromBits(w: number, h: number, bit: (x: number, y: number) => boolean): string[] {
  const rows: string[] = [];
  for (let y = 0; y < h; y++) {
    let s = '';
    for (let x = 0; x < w; x++) s += bit(x, y) ? '#' : '.';
    rows.push(s);
  }
  return rows;
}

export function validatePack(p: any): p is Pack { return packProblem(p) === null; }

/**
 * What is wrong with a pack, or null when it can be stored and played. Packs come from files, other players and
 * importers, so nothing is taken on trust: a pack without id, title or source, a null level or puzzle, an empty
 * board or two puzzles with one id (progress is kept per id) would break the pack list or every later import.
 */
export function packProblem(p: any): string | null {
  const obj = (x: any) => !!x && typeof x === 'object' && !Array.isArray(x);
  // texts (titles, names) are { language: text }: only strings, of a sane length (sorting and drawing a pack list
  // would throw on anything else, and the pack could then not even be deleted)
  const clean = (t: any, max: number) => { if (obj(t)) for (const [k, v] of Object.entries(t)) if (k.length > 12 || typeof v !== 'string' || v.length > max || /[\u0000-\u0008\u000e-\u001f]/.test(v)) delete t[k]; };
  const text = (t: any, max: number) => obj(t) && Object.keys(t).length <= 40 && Object.entries(t).every(([k, v]) => k.length <= 12 && typeof v === 'string' && v.length <= max);
  // ids go into keys like "pack/puzzle@mode" and "pack|level|puzzle": no separators, no control characters
  const idOk = (x: any) => typeof x === 'string' && x.length > 0 && x.length <= 100 && !/[|\u0000-\u001f\u007f]/.test(x) && !MODE_END.test(x);
  if (!obj(p) || p.format !== 'momogram-pack' || p.version !== 1) return 'not a MomoGram pack';
  // (a pack id also goes into "pack/puzzle" and "pack#design")
  if (!idOk(p.id) || /[/#]/.test(p.id)) return 'no id';
  if (!text(p.title, 200) || !Object.keys(p.title).length) return 'no title';
  if (!obj(p.source)) return 'no source';
  if (!Array.isArray(p.levels) || p.levels.length > 5000) return 'no levels';
  let cells = 0;
  // (two puzzles with the same id are not refused: they share their progress, which an importer may mean)
  for (const l of p.levels) {
    if (!obj(l) || !Array.isArray(l.puzzles)) return 'a broken level';
    if (l.id !== undefined && (typeof l.id !== 'string' || l.id.length > 100 || l.id.includes('|'))) return 'a broken level';
    if (l.title !== undefined) { clean(l.title, 200); if (!obj(l.title)) return 'a broken level'; }
    for (const z of l.puzzles) {
      if (!obj(z)) return 'a broken puzzle';
      if (!idOk(z.id)) return 'a puzzle without id';
      // a puzzle's name that isn't one (an importer read past its end) is left out, the puzzle stays
      if (z.name !== undefined) { clean(z.name, 200); if (!obj(z.name) || !Object.keys(z.name).length) delete z.name; }
      // coerce after a JSON round-trip (some hosts have re-encoded numbers as strings)
      const w = Number(z.width), h = Number(z.height);
      if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1) return `puzzle ${z.id}: no size`;
      // no game has pictures this big; checking one (Torus, the variants) would take minutes
      if (w > PUZZLE_SIDE || h > PUZZLE_SIDE || w * h > PUZZLE_CELLS) return `puzzle ${z.id}: too big`;
      if ((cells += w * h) > 50_000_000) return 'too many puzzles';
      z.width = w; z.height = h;
      if (!Array.isArray(z.rows) || z.rows.length !== h) return `puzzle ${z.id}: rows do not match its size`;
      if (z.rows.some((r: string) => typeof r !== 'string' || r.length !== w)) return `puzzle ${z.id}: rows do not match its size`;
    }
  }
  return null;
}
/** the biggest picture a pack may hold (a side, and all its cells) */
export const PUZZLE_SIDE = 200, PUZZLE_CELLS = 100_000;
const MODE_END = /@(mega|color|torus|sigma|shuffle|zebra|joker|duo|enigma)$/;

/** the order in which languages are tried for a puzzle's or game's own texts (set by the interface language) */
let textOrder: string[] = ['en', 'ja'];
export function setTextOrder(order: string[]) { textOrder = order; }
export function pickText(t: Text | undefined, lang: Lang, fallback = ''): string {
  if (!t) return fallback;
  // the interface language first, then the language file's order (e.g. English, then Japanese), then anything
  for (const l of [lang, ...textOrder]) if ((t as any)[l]) return (t as any)[l];
  return Object.values(t).find(Boolean) ?? fallback;
}

/** Combine regional versions of the same game: same pack id → one pack with every language's names. */
/**
 * Which puzzle of `b` is which of `a`, by picture (the same picture twice, in two levels: by id first, then in
 * order). Returns b's puzzle → a's.
 */
export function matchPuzzles(a: PackPuzzle[], b: PackPuzzle[]): Map<PackPuzzle, PackPuzzle> {
  const byRows = new Map<string, PackPuzzle[]>();
  for (const p of a) { const k = p.rows.join('/'); byRows.set(k, [...(byRows.get(k) ?? []), p]); }
  const matched = new Map<PackPuzzle, PackPuzzle>();
  const used = new Set<PackPuzzle>();
  for (const pass of [0, 1]) for (const p of b) {
    if (matched.has(p)) continue;
    const c = (byRows.get(p.rows.join('/')) ?? []).filter(q => !used.has(q));
    const q = pass === 0 ? c.find(q => q.id === p.id) : c[0];
    if (q) { matched.set(p, q); used.add(q); }
  }
  return matched;
}

export function mergePacks(a: Pack, b: Pack): Pack {
  const { assets: aa, ...aj } = a;
  const out: Pack = JSON.parse(JSON.stringify(aj));
  // keep the theme (and its music) of whichever version has one; the songs of both (a game read from its 3DS and
  // its Switch release has the music of both), and where songs are played as the player set it
  out.theme = mergeThemes(out.theme, b.theme);
  const assets = [...(aa ?? []), ...(b.assets ?? []).filter(x => !aa?.some(y => y.name === x.name))];
  if (assets.length) out.assets = assets;
  out.title = { ...b.title, ...a.title };
  const regions = new Set([a.source.region, b.source.region].flatMap(r => (r ?? '').split('/')).filter(Boolean));
  out.source.region = [...regions].join('/');
  const platforms = new Set([a.source.platform, b.source.platform].flatMap(r => (r ?? '').split(/\s*\/\s*/)).filter(Boolean));
  if (platforms.size) out.source.platform = [...platforms].join(' / ');
  // remember every file both were read from, so none of them is read again needlessly
  const scans = joinScans(scansOf(a), scansOf(b));
  delete out.source.scan;
  if (scans.length) out.source.scans = scans;
  // puzzles are matched by their pattern, not their id: regions number some puzzles differently and some
  // puzzles exist in one region only
  const all = out.levels.flatMap(l => l.puzzles);
  const matched = matchPuzzles(all, b.levels.flatMap(l => l.puzzles)); // b's puzzle → out's
  // The ids of b (the copy stored so far) never change: progress is saved under them. A puzzle both versions have
  // takes b's id (a game read again, another region or the Switch release of a 3DS game numbers it differently);
  // a new puzzle whose id b already uses for another picture gets a new one (never b's exclusive puzzle).
  const keep = new Map<PackPuzzle, string>();
  for (const [p, q] of matched) keep.set(q, p.id);
  const taken = new Set(b.levels.flatMap(l => l.puzzles.map(p => p.id)));
  for (const q of all) {
    if (keep.has(q)) { q.id = keep.get(q)!; continue; }
    if (taken.has(q.id)) { let n = 2; while (taken.has(`${q.id}~${n}`)) n++; q.id = `${q.id}~${n}`; }
    taken.add(q.id);
  }
  const ids = new Set(all.map(p => p.id));
  const region = b.source.region || 'other';
  for (const l of b.levels) for (const p of l.puzzles) {
    const q = matched.get(p);
    // the Mega version of a puzzle may come from the other release (a later release of a series can carry one for every puzzle of an earlier one)
    if (q) { const n = { ...p.name, ...q.name }; if (Object.keys(n).length) q.name = n; else delete q.name; if (!q.mega && p.mega) q.mega = p.mega; if (p.color && (!q.color || (p.colorGame && !q.colorGame))) { q.color = p.color; if (p.colorGame) q.colorGame = true; } continue; }
    // exclusive to the other version: into the level it has there, or a level of its own
    const x: PackPuzzle = JSON.parse(JSON.stringify(p));
    delete (x as any).anim; // animation data belongs to the other version's files
    // Mega-only puzzles stored before Mega was read are new, not exclusive to a region
    if (!x.megaOnly && !x.colorOnly) x.exclusive = x.exclusive ?? region;
    let id = x.id;
    for (let n = 2; ids.has(id); n++) id = `${x.id}~${region.toLowerCase()}${n > 2 ? n : ''}`;
    x.id = id; ids.add(id);
    const mine = out.levels.find(v => v.id === l.id);
    if (mine) mine.puzzles.push(x);
    else {
      const lid = x.megaOnly || x.colorOnly ? l.id : l.id + "~" + region.toLowerCase();
      let lv = out.levels.find(v => v.id === lid);
      if (!lv) { lv = JSON.parse(JSON.stringify({ ...l, id: lid, puzzles: [] })) as PackLevel; out.levels.push(lv); }
      lv.puzzles.push(x);
    }
  }
  return out;
}

function mergeThemes(a: PackTheme | undefined, b: PackTheme | undefined): PackTheme | undefined {
  if (!a || !b) return JSON.parse(JSON.stringify(a ?? b ?? null)) ?? undefined;
  const out: PackTheme = JSON.parse(JSON.stringify(a));
  // a game read from two systems (the Picross e games from their 3DS files and from PICROSS S+): the design that
  // comes with the game's own board graphics wins, whichever was read last
  if (b.skin && !a.skin) { out.skin = { ...b.skin }; if (b.palette) out.palette = JSON.parse(JSON.stringify(b.palette)); out.designs = b.designs && JSON.parse(JSON.stringify(b.designs)); }
  const songs = [...new Set([...songsOf(a), ...songsOf(b)])];
  if (songs.length) out.songs = songs;
  if (!out.music && b.music) { out.music = { ...b.music }; out.tracks = b.tracks?.slice(); }
  const newer = (b.edited ?? 0) > (a.edited ?? 0) ? b : a;
  if (newer.edited) {
    out.edited = newer.edited;
    out.music = newer.music && { ...newer.music };
    out.tracks = newer.tracks?.slice();
    out.off = newer.off?.slice();
    out.roles = newer.roles && JSON.parse(JSON.stringify(newer.roles));
  }
  return out;
}

/** every song of a theme: its song list, then the songs it plays */
export function songsOf(th: PackTheme | undefined): string[] {
  if (!th) return [];
  const m = th.music ?? {}, r = th.roles ?? {};
  return [...new Set([...(th.songs ?? []), m.title, m.menu, ...(r.title ?? []), ...(r.menu ?? []), ...(th.tracks ?? []), m.play, m.play2, m.clear, ...(r.clear ?? [])].filter((x): x is string => !!x))];
}

export type SongRole = 'title' | 'menu' | 'play' | 'clear';
/** the songs a game plays in a role (puzzle music: the playlist) */
export function roleSongs(th: PackTheme | undefined, role: SongRole): string[] {
  if (!th) return [];
  const m = th.music ?? {};
  if (role === 'play') return th.tracks?.length ? th.tracks : [...new Set([m.play, m.play2].filter((x): x is string => !!x))];
  return th.roles?.[role]?.length ? th.roles[role]! : m[role] ? [m[role]!] : [];
}
/** set the songs of a role (keeps `music` filled for older versions) */
export function setRoleSongs(th: PackTheme, role: SongRole, list: string[]) {
  const m = th.music = { ...(th.music ?? {}) };
  if (role === 'play') { th.tracks = list; m.play = list[0]; delete m.play2; if (!m.play) delete m.play; return; }
  th.roles = { ...(th.roles ?? {}), [role]: list };
  if (!list.length) delete th.roles[role];
  if (list[0]) m[role] = list[0]; else delete m[role];
  if (!Object.keys(th.roles).length) delete th.roles;
}

/** for pack and level titles: any language is better than nothing */
export function pickAny(t: Text | undefined, lang: Lang): string {
  return pickText(t, lang) || (t ? Object.values(t).find(Boolean) ?? '' : '');
}
