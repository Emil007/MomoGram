// Jupiter's Picross games for Nintendo Switch (Unity). A game is its decrypted RomFS folder (or a zip of it):
// pick the folder, or add only the puzzle file for the puzzles with their Japanese names. MomoGram decrypts nothing.
//
//  Game                                   Recognised by (puzzle keys)        Packs
//  PICROSS S                              prs_WxH_NNN, no tutorial keys      PICROSS S
//  PICROSS S2                             prs_WxH_NNN and prs_T… tutorials   PICROSS S2
//  PICROSS S3 – S9                        S3_… – S9_…                        PICROSS S3 – S9
//  PICROSS S GENESIS & Master System      SS_…                               one pack
//  PICROSS S Doraemon & F Characters      SF_…                               one pack
//  PICROSS Lord of the Nazarick           OVL_…                              one pack
//  Picross -LogiartGrimoire-              RK_…                               one pack
//  Kemono Friends Picross                 prs_…, product "…Picross_kemo"     one pack
//  Picross Juufuutei Raden's Guide        product "Picross_Vtuber"           one pack (Addressables layout:
//                                                                              StreamingAssets/aa/Switch/*.bundle,
//                                                                              tables as plain StreamingAssets/IdxResData/*.bytes)
//
// The game is told by the product name in Data/globalgamemanagers (after "Jupiter Corporation": "Picross S",
// "PicrossS2" … "PicrossS9", "PicrossSPlus", "Prj_KdPicross_kemo" …), else by the puzzle keys.
//  PICROSS S+                             E1_… – E9_…, DL_…                  the Picross e games (same ids as the 3DS
//                                                                              packs, so they merge with them) + S+
//
// Where the data is (Data/ of the RomFS):
//   puzzles  StreamingAssets/AssetBundles/puzzledata(.unity3d): MonoBehaviours with m_bytes (S3 and later) or
//            TextAssets (S2), one per puzzle; PICROSS S: resources.assets (TextAssets). A puzzle is ".PRS"
//            (normal) or ".DPC" (Mega Picross, the same pictures; not imported): utf16 magic, u16 version,
//            u16 title length, title (utf16, Japanese), a few bytes, width, height, one byte per cell.
//            Colour puzzles (.IPC, Color Picross) are read for Colour mode (parseIpc); clip puzzles (.CLP) not yet.
//   tables   StreamingAssets/AssetBundles/idxresdata/* (PICROSS S: resources.assets), "IdxRes2" tables:
//            IdxRes_PuzzleList_Picross (play order), IdxRes_Text_PuzzleTitle / IdxRes_PuzzleList_Title (names in
//            up to ten languages), IdxRes_SoundDef (which song plays where).
//   colours  idxresdata/IdxRes_PuzzleColorDef: the board's colours (filled, crosses, grid, guide lines every 5,
//            the cursor's line), float RGB(A) lists; the same in every game, so PICROSS S uses these values too
//   music    StreamingAssets/AssetBundles/snd/<song> (one bundle per AudioClip) or resources.assets AudioClips
//            in resources.resource: FSB5 Vorbis, rebuilt as Ogg (src/audio/fsb5.ts).
import { registerSetImporter, GameFiles } from './index';
import { Lang, Pack, PackAsset, PackLevel, PackPuzzle, Text, rowsFromBits } from '../format';
import { parseDpc } from './ctr-picross';
import { serializedFiles, readSerialized, namedBlobs, audioClip } from '../../rom/unity';
import { readFsb5, fsbVorbisToOgg } from '../../audio/fsb5';
import { objectName } from '../../rom/unity-texture';
import { textureImage, rawTextureImage } from '../../rom/unity-image';
import { crop, Img } from '../../rom/sprites';
import { packPictures } from '../../rom/jtex';

interface Game { id: string; title: Text; year?: number }
const GAMES: Record<string, Game> = {
  S1: { id: 'nsw-picross-s', title: { en: 'PICROSS S' }, year: 2017 },
  S2: { id: 'nsw-picross-s2', title: { en: 'PICROSS S2' }, year: 2018 },
  S3: { id: 'nsw-picross-s3', title: { en: 'PICROSS S3' }, year: 2019 },
  S4: { id: 'nsw-picross-s4', title: { en: 'PICROSS S4' }, year: 2020 },
  S5: { id: 'nsw-picross-s5', title: { en: 'PICROSS S5' }, year: 2020 },
  S6: { id: 'nsw-picross-s6', title: { en: 'PICROSS S6' }, year: 2021 },
  S7: { id: 'nsw-picross-s7', title: { en: 'PICROSS S7' }, year: 2021 },
  S8: { id: 'nsw-picross-s8', title: { en: 'PICROSS S8' }, year: 2022 },
  S9: { id: 'nsw-picross-s9', title: { en: 'PICROSS S9' }, year: 2023 },
  SS: { id: 'nsw-picross-s-genesis', title: { en: 'PICROSS S GENESIS & Master System edition' }, year: 2021 },
  SF: { id: 'nsw-picross-s-doraemon', title: { en: 'PICROSS S Doraemon & F Characters Edition' }, year: 2024 },
  OVL: { id: 'nsw-picross-nazarick', title: { en: 'PICROSS Lord of the Nazarick' }, year: 2020 },
  RK: { id: 'nsw-picross-logiart-grimoire', title: { en: 'Picross -LogiartGrimoire-' }, year: 2023 },
  DL: { id: 'nsw-picross-s-plus', title: { en: 'PICROSS S+' }, year: 2025 },
  SC: { id: 'nsw-picross-s-capcom', title: { en: 'PICROSS S CAPCOM CLASSICS edition' }, year: 2025 },
  SSN: { id: 'nsw-picross-s-snk', title: { en: 'PICROSS S SNK CLASSICS & NEOGEO edition' }, year: 2025 },
  KEMONO: { id: 'nsw-picross-kemono-friends', title: { en: 'Kemono Friends Picross', ja: 'けものフレンズピクロス' }, year: 2019 },
  VTUBER: { id: 'nsw-picross-raden', title: { en: "Picross Juufuutei Raden's Guide for Pixel Museum" }, year: 2024 },
  // PICROSS S+ holds the Picross e games: the 3DS pack ids, so both versions become one pack
  E1: { id: 'ctr-picross-e', title: { en: 'PICROSS e', ja: 'ピクロスe' } },
  E2: { id: 'ctr-picross-e2', title: { en: 'PICROSS e2', ja: 'ピクロスe2' } },
  E3: { id: 'ctr-picross-e3', title: { en: 'PICROSS e3', ja: 'ピクロスe3' } },
  E4: { id: 'ctr-picross-e4', title: { en: 'PICROSS e4', ja: 'ピクロスe4' } },
  E5: { id: 'ctr-picross-e5', title: { en: 'PICROSS e5', ja: 'ピクロスe5' } },
  E6: { id: 'ctr-picross-e6', title: { en: 'PICROSS e6', ja: 'ピクロスe6' } },
  E7: { id: 'ctr-picross-e7', title: { en: 'PICROSS e7', ja: 'ピクロスe7' } },
  E8: { id: 'ctr-picross-e8', title: { en: 'PICROSS e8', ja: 'ピクロスe8' } },
  E9: { id: 'ctr-picross-e9', title: { en: 'PICROSS e9', ja: 'ピクロスe9' } },
};
// name columns of the title tables
const COL_LANG: Record<string, Lang> = { title: 'ja', title_en: 'en', title_fr: 'fr', title_es: 'es', title_it: 'it', title_de: 'de', title_ko: 'ko' };

// ---- IdxRes2 tables: header strings, columns (type, name), rows (key, count, count × the columns' values) ----
type Cell = string | number | number[] | string[];
function idxRes2(d: Uint8Array): { cols: string[]; rows: Array<{ key: string; values: Cell[] }> } | null {
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength), td = new TextDecoder();
  let o = 0;
  const u32 = () => { const v = dv.getUint32(o, true); o += 4; return v; };
  const str = () => { const n = u32(); const s = td.decode(d.subarray(o, o + n)); o += n; return s; };
  try {
    const magic = str();
    if (!magic.startsWith('IdxRes2')) return null;
    if (magic.endsWith('[2.0]')) for (let i = 0; i < 4; i++) str();
    const cols: Array<[number, string]> = [];
    for (let i = 0, n = u32(); i < n; i++) cols.push([u32(), str()]);
    const rows: Array<{ key: string; values: Cell[] }> = [];
    for (let r = 0, n = u32(); r < n; r++) {
      const key = str(), values: Cell[] = [];
      for (let k = 0, m = u32(); k < m; k++) for (const [t] of cols) {
        if (t === 3) values.push(str());
        else if (t === 0 || t === 1) values.push(u32());
        else if (t === 2) values.push(d[o++]);
        else if (t === 4) { const c = u32(); values.push(Array.from({ length: c }, u32)); }
        else if (t === 5) { const c = u32(); values.push(Array.from({ length: c }, str)); }
        else return null;
      }
      rows.push({ key, values });
    }
    return { cols: cols.map(c => c[1]), rows };
  } catch { return null; }
}

/** IdxRes_PuzzleColorDef: per key a list of colours (float r, g, b[, a] 0-255) */
function colorTable(d: Uint8Array): Map<string, number[][]> {
  const dv = new DataView(d.buffer, d.byteOffset, d.byteLength), td = new TextDecoder(), out = new Map<string, number[][]>();
  let o = 0;
  const u32 = () => { const v = dv.getUint32(o, true); o += 4; return v; };
  const str = () => { const n = u32(); const s = td.decode(d.subarray(o, o + n)); o += n; return s; };
  try {
    if (str().endsWith('[2.0]')) for (let i = 0; i < 4; i++) str();
    for (let i = 0, n = u32(); i < n; i++) { u32(); str(); }
    for (let r = 0, n = u32(); r < n; r++) {
      const key = str(), list: number[][] = [];
      for (let k = 0, m = u32(); k < m; k++) { const c = u32(); const v: number[] = []; for (let j = 0; j < c; j++) { v.push(dv.getFloat32(o, true)); o += 4; } list.push(v); }
      out.set(key, list);
    }
  } catch { /* partial */ }
  return out;
}
const hex = (c?: number[]) => c && c.length >= 3 ? '#' + c.slice(0, 3).map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('') : undefined;
const rgba = (c?: number[], a?: number) => c && c.length >= 3 ? `rgba(${c.slice(0, 3).map(Math.round).join(', ')}, ${a ?? (c[3] ?? 255) / 255})` : undefined;

/**
 * The dark modes of LogiartGrimoire and Raden's Guide (option "Dark mode": OFF, A, B, C): the colour table holds
 * four values for the board's background, filled cells, ✕ and marks, one per mode; the names are the option's.
 */
function darkDesigns(t: Map<string, number[][]>, base: NonNullable<NonNullable<Pack['theme']>['palette']>, menu: ReturnType<typeof idxRes2>): NonNullable<NonNullable<Pack['theme']>['designs']> {
  const bg = t.get('ColorPrs_BG'), nuri = t.get('ColorPrs_Nuri');
  if (!bg || bg.length < 2 || !nuri || nuri.length < bg.length || !menu) return [];
  // the option's texts: Japanese, English, French, Spanish, Italian, German, … (or only Japanese and English)
  const LANGS: Lang[] = ['ja', 'en', 'fr', 'es', 'it', 'de'];
  const out: NonNullable<NonNullable<Pack['theme']>['designs']> = [];
  for (let i = 1; i < bg.length; i++) {
    const row = menu.rows.find(r => new RegExp(`_DarkMode_0${i}$`).test(r.key));
    if (!row) continue;
    const name: Text = {};
    row.values.forEach((v, k) => { if (typeof v === 'string' && v.trim() && LANGS[k]) name[LANGS[k]] = v.trim(); });
    const c = (k: string) => hex(t.get(k)?.[i]);
    const cell = hex(bg[i])!, fill = hex(nuri[i])!;
    out.push({ key: 'dark' + String.fromCharCode(96 + i), name, palette: {
      ...base, fill, cross: c('ColorPrs_Batu') ?? base.cross, mark: c('ColorPrs_Mark') ?? base.mark,
      board: { ...(base.board ?? {}), cell, cellDither: cell, bg: shadeHex(cell, -0.35), clueArea: shadeHex(cell, -0.25), clueAreaAlt: shadeHex(cell, -0.15),
        clueBg: shadeHex(cell, -0.25), clueBgAlt: shadeHex(cell, -0.15), clue: '#ffffff', clueDone: '#8c8c8c', outline: shadeHex(cell, -0.35) },
      screen: { bg: shadeHex(cell, -0.45), panel: '#f4f4f4', top: '#ececec' },
    } });
  }
  return out;
}
/** a colour lighter (amount > 0) or darker */
function shadeHex(h: string, amount: number): string {
  const v = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  return '#' + v.map(x => Math.round(amount < 0 ? x * (1 + amount) : x + (255 - x) * amount).toString(16).padStart(2, '0')).join('');
}

/** the board's colours: the game's table, or the same values (PICROSS S has no table) */
function switchPalette(t: Map<string, number[][]> | null, g: string): NonNullable<NonNullable<Pack['theme']>['palette']> {
  const c = (k: string) => t?.get(k)?.[0];
  const pal: NonNullable<NonNullable<Pack['theme']>['palette']> = {
    style: 'switch', accent: '#1d9e3a',
    fill: hex(c('ColorPrs_Nuri')) ?? '#333333', cross: hex(c('ColorPrs_Batu')) ?? '#ff7f00', mark: hex(c('ColorPrs_Mark')) ?? '#808080',
    grid: hex(c('ColorPrs_Grid')) ?? '#666666', grid5: hex(c('ColorPrs_Grid5')) ?? '#00e626', mistake: hex(c('ColorPrs_Red')) ?? '#ff0000',
  };
  void rgba;
  // PICROSS S and S2 fill in blue (from screenshots)
  if (g === 'S1' || g === 'S2') { pal.fill = '#00b8e8'; pal.accent = '#0094c8'; }
  // LogiartGrimoire: dark clue areas with white numbers, the cursor's line in violet (from screenshots)
  if (g === 'RK') {
    pal.accent = '#7a52c8';
    pal.board = { cell: '#ffffff', cellDither: '#ffffff', clueArea: '#2c2c36', clueAreaAlt: '#353541', clueBg: '#2c2c36', clueBgAlt: '#353541', clue: '#ffffff', clueDone: '#6c6c7c', cursor: '#ffffff', clueFocusBg: '#a878f0', hint: '#3aa0ff', cursorBox: '#a878f0', bg: '#1e1e26', outline: '#2c2c36' };
    pal.screen = { bg: '#24242e', panel: '#f4f2fa', top: '#e8e4f4' };
  }
  return pal;
}

// ---- puzzles ----
interface Raw { key: string; w: number; h: number; cells: Uint8Array; title: string; mega?: { rows: number[]; cols: number[] }; colors?: string[]; colorCells?: Uint8Array }
const td16 = new TextDecoder('utf-16le');
function parsePuzzle(key: string, d: Uint8Array): Raw | null {
  if (td16.decode(d.subarray(0, 8)) !== '.PRS') return null;
  const n = d[10] | (d[11] << 8), p = 12 + n * 2;
  const m = key.match(/(\d+)x(\d+)/);
  for (let q = p; q < p + 8 && q + 2 < d.length; q++) {
    const w = d[q], h = d[q + 1];
    if (m ? (w === +m[1] && h === +m[2]) : (w >= 5 && h >= 5 && w <= 50 && h <= 50)) {
      const cells = d.subarray(q + 2, q + 2 + w * h);
      if (cells.length === w * h && cells.every(c => c <= 1)) return { key, w, h, cells, title: td16.decode(d.subarray(12, p)).replace(/\0.*$/, '').trim() };
    }
  }
  return null;
}
/**
 * A colour puzzle (".IPC", Color Picross, S3 and later): utf16 magic, u16 version, u16 title length, title (utf16),
 * u16, u8 0, u8 colour count n, 12 bytes (a hash), the n colours (RGB), a few colours of the board (cursor, grid;
 * 9 bytes in S3, more in later games), width, height, one byte per cell (0xff = empty, else the colour), the clues.
 */
function parseIpc(key: string, d: Uint8Array): Raw | null {
  if (td16.decode(d.subarray(0, 8)) !== '.IPC') return null;
  const n = d[10] | (d[11] << 8), p = 12 + n * 2, k = d[p + 3];
  if (!k || k > 16) return null;
  const c0 = p + 16;
  const m = key.match(/(\d+)x(\d+)/);
  // width and height follow the board's colours, whose length differs between the games
  for (let at = c0 + 3 * k; at < c0 + 3 * k + 48 && at + 2 < d.length; at++) {
    const w = d[at], h = d[at + 1];
    if (!w || !h || (m ? w !== +m[1] || h !== +m[2] : w < 5 || h < 5 || w > 50 || h > 50) || at + 2 + w * h > d.length) continue;
    const raw = d.subarray(at + 2, at + 2 + w * h);
    if (!raw.every(v => v === 0xff || v < k) || raw.every(v => v === 0xff)) continue;
    const colors = [...Array(k)].map((_, i) => '#' + [0, 1, 2].map(j => d[c0 + i * 3 + j].toString(16).padStart(2, '0')).join(''));
    return { key, w, h, cells: raw.map(v => (v === 0xff ? 0 : 1)), colorCells: raw.map(v => (v === 0xff ? 0 : v + 1)), colors, title: td16.decode(d.subarray(12, p)).replace(/\0.*$/, '').trim() };
  }
  return null;
}

/** the product name Unity keeps in globalgamemanagers (aligned string after the company name) */
function productName(d: Uint8Array): string | null {
  const company = new TextEncoder().encode('Jupiter Corporation');
  for (let i = 0; i + company.length < d.length && i < 4_000_000; i++) {
    if (d[i] !== company[0]) continue;
    let k = 0; while (k < company.length && d[i + k] === company[k]) k++;
    if (k < company.length) continue;
    const o = (i + k + 3) & ~3, n = d[o] | (d[o + 1] << 8);
    return n > 0 && n < 80 ? new TextDecoder().decode(d.subarray(o + 4, o + 4 + n)) : null;
  }
  return null;
}
const PRODUCTS: Array<[RegExp, string]> = [[/^Picross S$/i, 'S1'], [/^PicrossS2$/i, 'S2'], [/kemo/i, 'KEMONO'], [/Vtuber/i, 'VTUBER']];

/** the game a puzzle key belongs to */
function gameOf(key: string, hasTutorialKeys: boolean, product: string | null): string | null {
  const fromProduct = product ? PRODUCTS.find(([re]) => re.test(product))?.[1] : undefined;
  const prefix = key.match(/^([A-Z]+\d?)_/i)?.[1].toUpperCase();
  if (fromProduct && (/^prs_/i.test(key) || (prefix && !GAMES[prefix]))) return fromProduct;
  if (/^prs_\d+x\d+_\d+$/i.test(key)) return hasTutorialKeys ? 'S2' : 'S1';
  // normal puzzles S3_15x15_001, colour puzzles S3_Ipc_15x15_002
  const m = key.match(/^([A-Z]+\d?)_(?:Ipc_)?\d+x\d+_\d+$/i);
  return m && GAMES[m[1].toUpperCase()] ? m[1].toUpperCase() : null;
}

// ---- the files of a game ----
const AB = 'StreamingAssets/AssetBundles/';

registerSetImporter({
  // the packs' short codes for the puzzle ids players see ("PS1#12"): never change or reuse one
  codes: {
    'nsw-picross-s': 'PS1', 'nsw-picross-s2': 'PS2', 'nsw-picross-s3': 'PS3', 'nsw-picross-s4': 'PS4',
    'nsw-picross-s5': 'PS5', 'nsw-picross-s6': 'PS6', 'nsw-picross-s7': 'PS7', 'nsw-picross-s8': 'PS8',
    'nsw-picross-s9': 'PS9', 'nsw-picross-s-plus': 'PSP', 'nsw-picross-s-genesis': 'PSG',
    'nsw-picross-s-capcom': 'PSC', 'nsw-picross-s-snk': 'PSK', 'nsw-picross-nazarick': 'PLN',
    'nsw-picross-logiart-grimoire': 'PLG', 'nsw-picross-raden': 'PRG'
  },
  name: 'Picross S (Switch)',
  version: 9, // 9: the dark modes of LogiartGrimoire and Raden as designs; 8: the board graphics (S3 and later); 7: CAPCOM (SC_) and SNK (SSN_); roots that have their own importer are left alone
  find(names) {
    const roots = new Set<string>();
    // another importer owns this folder (NAMCO/Shield sn_|ta_, Doraemon sf_, Kemono, Sumikko prince_)
    // a blank root is only the files next to a top-level resources.assets, never every path in the folder
    const inRoot = (root: string, x: string) => root
      ? x.startsWith(root)
      : x === 'resources.assets' || x === 'puzzledata' || x === 'puzzledata.unity3d' || x.startsWith('StreamingAssets/') || x.startsWith('Data/');
    const owned = (root: string) => names.some(x => inRoot(root, x) && !/\.manifest$/i.test(x) && (
      /\/gifanimations\/(sn_|ta_|sf_)/i.test(x) ||
      /\/kemochara\.unity3d$/i.test(x) ||
      /\/prince_/i.test(x)
    ));
    const squeak = (root: string) => names.some(x => inRoot(root, x) && /StreamingAssets\/aa\/catalog\.(json|bundle)$/i.test(x));
    for (const n of names) {
      const m = n.match(/^(.*?)(?:StreamingAssets\/AssetBundles\/)?puzzledata(\.unity3d)?$/i) ?? n.match(/^(.*?)StreamingAssets\/aa\/[^/]+\/puzzledata_assets_all[^/]*\.bundle$/i);
      if (m && !/\.manifest$/i.test(n) && !owned(m[1])) { roots.add(m[1]); continue; }
      // PICROSS S keeps everything in resources.assets
      // a Unity player's <game>_Data/resources.assets is not a Switch game; Squeakross is Data/resources.assets plus an aa catalog
      const r = n.match(/^(.*\/)?resources\.assets$/i);
      if (r && !/_Data\/resources\.assets$/i.test(n) && !owned(r[1] ?? '') && !squeak(r[1] ?? '') && !names.some(x => x.startsWith((r[1] ?? '') + AB + 'puzzledata'))) roots.add(r[1] ?? '');
    }
    // the folder above Data/ is the game's
    return [...roots];
  },
  async read(files, root) {
    const has = (n: string) => files.names.includes(n);
    let skinData: { data: Uint8Array; cell: number } | null | undefined;
    const blobs: Array<{ name: string; bytes: Uint8Array }> = [];
    const audio = new Map<string, () => Promise<Uint8Array | undefined>>();
    const load = async (n: string) => {
      const d = await files.get(n);
      if (!d) return null;
      const s = serializedFiles(d);
      for (const f of s.files) for (const o of readSerialized(f)) {
        const b = namedBlobs([o]);
        blobs.push(...b);
        const a = audioClip(o);
        if (a) {
          const res = a.source.replace(/^archive:\/[^/]+\//, '');
          const inside = s.resources.get(res);
          audio.set(a.name.toLowerCase(), async () => {
            const src = inside ?? (has(root + res) ? await files.get(root + res) : undefined);
            return src?.subarray(a.offset, a.offset + a.size);
          });
        }
      }
      return s;
    };
    // puzzles (and for PICROSS S also tables and music)
    const mine = files.names.filter(n => !/\.manifest$/i.test(n) && (root
      ? n.startsWith(root)
      : n === 'resources.assets' || n === 'puzzledata' || n === 'puzzledata.unity3d' || n.startsWith('StreamingAssets/') || n.startsWith('Data/')));
    const pd = [root + AB + 'puzzledata', root + AB + 'puzzledata.unity3d', root + 'puzzledata', root + 'puzzledata.unity3d'].find(has)
      ?? mine.find(n => /\/puzzledata_assets_all[^/]*\.bundle$/i.test(n)) ?? (has(root + 'resources.assets') ? root + 'resources.assets' : undefined);
    if (!pd) throw new Error('Puzzle data not found.');
    await load(pd);
    // tables: only the ones read here; bundles, or plain IdxRes2 files (Addressables games)
    for (const n of mine) {
      const base = n.slice(n.lastIndexOf('/') + 1).replace(/_[0-9a-f]{32}(?=\.bundle$)/, '');
      const m = base.match(/^(idxres_(?:puzzlelist_picross|text_puzzletitle|puzzlelist_title|sounddef|puzzlecolordef|textmenu))(\.bytes)?(\.unity3d|\.bundle)?$/i);
      if (!m || !/idxresdata\//i.test(n)) continue;
      const d = await files.get(n);
      if (!d) continue;
      if (d[4] === 0x49 && d[5] === 0x64) blobs.push({ name: m[1], bytes: d }); // "IdxRes2…"
      else await load(n);
    }
    // song bundles by name: snd/bgm_00, …/bgm_01.wav_<hash>.bundle
    const clipFiles = new Map<string, string>();
    for (const n of mine) if (/\/snd[^/]*\//i.test(n)) clipFiles.set(n.slice(n.lastIndexOf('/') + 1).toLowerCase().replace(/\.bundle$/, '').replace(/_[0-9a-f]{32}$/, '').replace(/\.wav$/, ''), n);
    const ggm = has(root + 'globalgamemanagers') ? await files.get(root + 'globalgamemanagers') : undefined;
    const product = ggm ? productName(ggm) : null;
    // music of games with AudioClips in resources.assets (PICROSS S, S2)
    if (pd !== root + 'resources.assets' && has(root + 'resources.assets')) await load(root + 'resources.assets');

    const table = (name: string) => { const b = blobs.find(x => x.name.toLowerCase() === name.toLowerCase()); return b ? idxRes2(b.bytes) : null; };
    // puzzles: normal ones only (Mega Picross reuses the same pictures)
    const raws = new Map<string, Raw>();
    for (const b of blobs) { const r = parsePuzzle(b.name, b.bytes); if (r && !raws.has(r.key)) raws.set(r.key, r); }
    if (!raws.size) throw new Error('No puzzles found.');
    // Mega Picross: a ".DPC" under the same key holds the pairs of lines (same format as the 3DS .bdpc); a key
    // without a normal puzzle is a puzzle of the Mega mode only
    for (const b of blobs) {
      const m = b.name.match(/(\d+)x(\d+)/);
      const dpc = parseDpc(b.bytes, m ? [+m[1], +m[2]] : undefined);
      if (!dpc) continue;
      // PICROSS S and S2 name them dpc_… next to prs_…, later games use the same key for both
      const key = b.name.replace(/^dpc_/i, 'prs_'), r = raws.get(key);
      if (r && r.w === dpc.w && r.h === dpc.h && r.cells.every((c, i) => c === dpc.cells[i])) r.mega = { rows: dpc.rows, cols: dpc.cols };
      else if (!r) raws.set(key, { key, w: dpc.w, h: dpc.h, cells: dpc.cells, title: dpc.title.replace(/\0.*$/, '').trim(), mega: { rows: dpc.rows, cols: dpc.cols }, megaOnly: true } as Raw);
    }
    // Color Picross (S3 and later): puzzles of their own, shown in Colour mode
    const ipcs: Raw[] = [];
    for (const b of blobs) { const r = parseIpc(b.name, b.bytes); if (r && !ipcs.some(x => x.key === r.key)) ipcs.push(r); }
    const tutorials = [...raws.keys()].some(k => /_T\d+_/i.test(k)) || blobs.some(b => /^prs_T\d/i.test(b.name));
    // names: Text_PuzzleTitle (S2 and later) or PuzzleList_Title (PICROSS S), by puzzle key
    const names = new Map<string, Text>();
    for (const tb of [table('IdxRes_Text_PuzzleTitle'), table('IdxRes_PuzzleList_Title')]) {
      if (!tb) continue;
      for (const r of tb.rows) {
        const t: Text = {};
        tb.cols.forEach((c, i) => { const l = COL_LANG[c]; const v = r.values[i]; if (l && typeof v === 'string' && v.trim()) t[l] = v.trim(); });
        names.set(r.key.toLowerCase(), t);
      }
    }
    // play order
    const order = new Map<string, number>();
    const list = table('IdxRes_PuzzleList_Picross');
    list?.rows.forEach((r, i) => { const k = r.values.find(v => typeof v === 'string') as string | undefined; if (k && !order.has(k.toLowerCase())) order.set(k.toLowerCase(), i); });
    // sounds: role → clip name
    // (some tables have a description column first: the value that names a song wins)
    const sound = new Map<string, string>();
    const isClip = (v: string) => audio.has(v) || clipFiles.has(v);
    table('IdxRes_SoundDef')?.rows.forEach(r => {
      const vs = r.values.filter((v): v is string => typeof v === 'string' && v.length > 0).map(v => v.toLowerCase().replace(/\.(wav|ogg)$/, ''));
      const v = vs.find(isClip) ?? vs.find(x => /^[\x20-\x7e]+$/.test(x));
      if (v) sound.set(r.key, v);
    });

    // per game (PICROSS S+ holds several)
    const byGame = new Map<string, Raw[]>();
    for (const r of [...raws.values(), ...ipcs]) {
      if (/_T\d+_/i.test(r.key)) continue; // tutorials
      const g = gameOf(r.key, tutorials, product);
      if (g) (byGame.get(g) ?? byGame.set(g, []).get(g)!).push(r);
    }
    const packs: Pack[] = [];
    for (const [g, all] of byGame) {
      const game = GAMES[g];
      // the same picture twice (S+ has unnamed _00 copies of the first puzzle of each size): the named one stays
      const seen = new Map<string, Raw>();
      for (const r of all.sort((a, b) => Number(!names.has(a.key.toLowerCase())) - Number(!names.has(b.key.toLowerCase())))) {
        const k = `${r.w}x${r.h}:${r.cells.join('')}`;
        if (!seen.has(k)) seen.set(k, r);
      }
      const list = [...seen.values()];
      const rules = game.id.startsWith('ctr-') ? 'free' : 'normal';
      const levels = [...sizeLevels(list.filter(r => !r.colors), order, names, rules), ...sizeLevels(list.filter(r => r.colors), order, names, rules, true)];
      const music = await gameMusic(g, sound, audio, files, clipFiles);
      const colors = blobs.find(x => x.name.toLowerCase() === 'idxres_puzzlecolordef');
      const ctab = colors ? colorTable(colors.bytes) : null;
      const palette = switchPalette(ctab, g);
      const designs = ctab ? darkDesigns(ctab, palette, table('IdxRes_TextMenu')) : [];
      // the board graphics, only for the Switch packs (S+ also makes the Picross e packs, which have the 3DS ones)
      const skin = game.id.startsWith('nsw-') ? (skinData ??= await switchSkin(files, root)) : null;
      const assets = [...music.assets, ...(skin ? [{ name: 'skin.bin', data: skin.data }] : [])];
      packs.push({
        format: 'momogram-pack', version: 1, id: game.id, title: game.title,
        source: { game: game.title.en!, platform: 'Nintendo Switch', developer: 'Jupiter', year: game.year },
        levels, theme: { ...music.theme, palette, ...(designs.length ? { designs } : {}), ...(skin ? { skin: { cell: skin.cell, tint: true } } : {}) }, assets: assets.length ? assets : undefined,
      });
    }
    return packs;
  },
});

/**
 * The board graphics of the games since S3 (asset bundles commonm10, the 10×10 board's cells, and prsdpcs10, the
 * clue digits 0–20 of the 15×15 board): white pictures the game tints with its colour table, so MomoGram does too
 * (theme skin with tint). ✕ (Masu_B) and cursor (MasuCursor) on a 48-pixel cell; NumberH: digits 0–10 in the top
 * row, 11–20 in the second, 32 pixels apart. The filled cell is a plain square and stays drawn. Raden keeps the
 * same bundles as Addressables (BC7, in the Switch GPU's layout). PICROSS S2 and Kemono Friends keep them as
 * textures of the player: Puzzle_Nuri_L_1P (filled cell), Puzzle_Batu_L (✕), Puzzle_Cursor_L (three cursors side
 * by side) on a 96-pixel cell, Puzzle_HintNum_S laid out like NumberH; MomoGram tints these too.
 */
export async function switchSkin(files: GameFiles, root: string): Promise<{ data: Uint8Array; cell: number } | null> {
  const tex = async (bundle: string, names: string[]) => {
    const out = new Map<string, Img>();
    // AssetBundles/<name>, or an Addressables bundle aa/Switch/<name>_assets_all_<hash>.bundle (Raden)
    const aa = new RegExp(`^${root.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}StreamingAssets/aa/Switch/${bundle}_assets_all_[0-9a-f]+\\.bundle$`, 'i');
    const file = files.names.includes(root + AB + bundle) ? root + AB + bundle : files.names.find(n => aa.test(n));
    if (!file) return out;
    try {
      const s = serializedFiles((await files.get(file))!);
      for (const f of s.files) for (const o of readSerialized(f)) {
        const n = o.classId === 28 ? objectName(o) : null;
        if (n && names.includes(n) && !out.has(n)) { const im = textureImage(o, s.resources); if (im) out.set(n, im); }
      }
    } catch { /* no skin from this bundle */ }
    return out;
  };
  const cells = await tex('commonm10', ['Masu_B', 'MasuCursor']);
  const nums = await tex('prsdpcs10', ['NumberH']);
  const list: Array<{ key: string } & Img> = [];
  let b = cells.get('Masu_B'), c = cells.get('MasuCursor'), sheet = nums.get('NumberH'), fill: Img | undefined;
  // PICROSS S2 and Kemono Friends: the pictures are textures in the player's sharedassets files (no type trees)
  if (!b && !c && !sheet) {
    const old = await playerTextures(files, root, ['Puzzle_Batu_L', 'Puzzle_Nuri_L_1P', 'Puzzle_Cursor_L', 'Puzzle_HintNum_S']);
    b = old.get('Puzzle_Batu_L'); fill = old.get('Puzzle_Nuri_L_1P'); sheet = old.get('Puzzle_HintNum_S');
    // three cursors side by side: the plain one first (then 1P, 2P)
    const cs = old.get('Puzzle_Cursor_L');
    if (cs && cs.w >= cs.h) c = crop(cs, { x: 0, y: 0, w: cs.h, h: cs.h });
  }
  // PICROSS S: sprites packed into the sprite atlas Seq_Puzzle; white digits 0–10 (larger numbers are put together)
  let plates = false;
  if (!b && !c && !sheet) {
    const sp = await atlasSprites(files, root, /^Puzzle_(Batu_96p_1P|Nuri_96p_1P|Cursor_96p_1P_0|HintNum_10_\d+)$/);
    b = sp.get('Puzzle_Batu_96p_1P'); fill = sp.get('Puzzle_Nuri_96p_1P'); c = sp.get('Puzzle_Cursor_96p_1P_0');
    for (let n = 0; n <= 20; n++) { const g = sp.get('Puzzle_HintNum_10_' + n); const w = g && trimmed(g); if (w) list.push({ key: 'w' + n, ...w }); }
    plates = true;
  }
  if (fill) list.push({ key: 'fill', ...fill });
  if (b) list.push({ key: 'cross', ...b });
  if (c) list.push({ key: 'cursor', ...c });
  if (!plates && sheet && sheet.w >= 11 * 32 && sheet.h >= 64) {
    for (let n = 0; n <= 20; n++) {
      const row = n <= 10 ? 0 : 1, col = n <= 10 ? n : n - 11;
      const box = { x: col * 32, y: row * 32, w: 32, h: 32 };
      // trimmed to the glyph's own columns, the row's height kept
      let lo = -1, hi = -1;
      for (let x = box.x; x < box.x + box.w; x++) for (let y = box.y; y < box.y + box.h; y++) if (sheet.rgba[(y * sheet.w + x) * 4 + 3] > 16) { if (lo < 0) lo = x; hi = x; break; }
      if (lo >= 0) list.push({ key: 'w' + n, ...crop(sheet, { x: lo, y: box.y, w: hi - lo + 1, h: box.h }) });
    }
  }
  // the size of a cell these pictures are drawn for: 48 pixels (S3 and later), 96 (the large set of S2 / Kemono)
  return list.length ? { data: packPictures(list), cell: fill ? fill.w : 48 } : null;
}

/** textures of a Unity player without type trees (Data/sharedassets*.assets, pixels in their .resS files), by name */
async function playerTextures(files: GameFiles, root: string, names: string[]): Promise<Map<string, Img>> {
  const out = new Map<string, Img>();
  const shared = files.names.filter(n => n.startsWith(root) && /^sharedassets\d+\.assets$/i.test(n.slice(root.length)));
  for (const f of shared) {
    if (out.size === names.length) break;
    let res: Uint8Array | undefined, resRead = false;
    const resource = () => res;
    try {
      for (const o of readSerialized((await files.get(f))!)) {
        if (o.classId !== 28) continue;
        const n = objectName(o);
        if (!n || !names.includes(n) || out.has(n)) continue;
        if (!resRead) { resRead = true; res = files.names.includes(f + '.resS') ? await files.get(f + '.resS') : undefined; }
        const im = rawTextureImage(o, resource);
        if (im) out.set(n, im);
      }
    } catch { /* not a serialized file we can read */ }
  }
  return out;
}

/**
 * Sprites of a Unity 2017 player (PICROSS S) packed into a sprite atlas, by name: each Sprite (no type tree) ends
 * with its place in the atlas texture (textureRect: x, y, w, h from the bottom left), the offset of that place in
 * the sprite's own rect, packing settings and pixels-per-unit. Rebuilt at the size of the sprite's rect.
 */
export async function atlasSprites(files: GameFiles, root: string, want: RegExp): Promise<Map<string, Img>> {
  const out = new Map<string, Img>();
  const shared = files.names.filter(n => n.startsWith(root) && /^sharedassets\d+\.assets$/i.test(n.slice(root.length)));
  const atlases: Img[] = [];
  const sprites: Array<{ name: string; rw: number; rh: number; x: number; y: number; w: number; h: number; ox: number; oy: number }> = [];
  for (const f of shared) {
    let res: Uint8Array | undefined, resRead = false;
    try {
      for (const o of readSerialized((await files.get(f))!)) {
        const n = objectName(o);
        if (!n) continue;
        if (o.classId === 28 && /^SpriteAtlasTexture-Seq_Puzzle /.test(n)) {
          if (!resRead) { resRead = true; res = files.names.includes(f + '.resS') ? await files.get(f + '.resS') : undefined; }
          const im = rawTextureImage(o, () => res);
          if (im) atlases.push(im);
        } else if (o.classId === 213 && want.test(n)) {
          const d = o.data, L = d.length, v = new DataView(d.buffer, d.byteOffset, L), base = (4 + n.length + 3) & ~3;
          if (L < base + 16 + 44) continue;
          const fl = (p: number) => v.getFloat32(p, true);
          const set = v.getUint32(L - 20, true);
          if (!(set & 1) || (set >> 2) & 15) continue; // packed, not rotated
          sprites.push({ name: n, rw: Math.round(fl(base + 8)), rh: Math.round(fl(base + 12)), x: fl(L - 44), y: fl(L - 40), w: fl(L - 36), h: fl(L - 32), ox: fl(L - 28), oy: fl(L - 24) });
        }
      }
    } catch { /* not a serialized file we can read */ }
  }
  // the big atlas first (a small second group holds a few other pictures)
  atlases.sort((a, b) => b.w * b.h - a.w * a.h);
  for (const sp of sprites) {
    const x = Math.floor(sp.x), w = Math.ceil(sp.x + sp.w) - x, y0 = Math.floor(sp.y), h = Math.ceil(sp.y + sp.h) - y0;
    const at = atlases.find(a => x >= 0 && y0 >= 0 && x + w <= a.w && y0 + h <= a.h);
    if (!at || !(sp.rw > 0 && sp.rh > 0 && sp.rw <= 512 && sp.rh <= 512)) continue;
    const part = crop(at, { x, y: at.h - y0 - h, w, h });
    const im = { w: sp.rw, h: sp.rh, rgba: new Uint8Array(sp.rw * sp.rh * 4) };
    const px = Math.round(sp.ox), py = sp.rh - Math.round(sp.oy) - h;
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
      const tx = px + xx, ty = py + yy;
      if (tx < 0 || ty < 0 || tx >= sp.rw || ty >= sp.rh) continue;
      im.rgba.set(part.rgba.subarray((yy * w + xx) * 4, (yy * w + xx) * 4 + 4), (ty * sp.rw + tx) * 4);
    }
    out.set(sp.name, im);
  }
  return out;
}

/** a white digit, trimmed to its own columns (the row's height kept) */
function trimmed(g: Img): Img | null {
  let lo = g.w, hi = -1;
  for (let x = 0; x < g.w; x++) for (let y = 0; y < g.h; y++) if (g.rgba[(y * g.w + x) * 4 + 3] > 16) { lo = Math.min(lo, x); hi = Math.max(hi, x); break; }
  return hi < lo ? null : crop(g, { x: lo, y: 0, w: hi - lo + 1, h: g.h });
}

/** levels by size like the 3DS games (15 puzzles each), in the game's order; ids from the puzzle keys */
function sizeLevels(list: Raw[], order: Map<string, number>, names: Map<string, Text>, rules: 'free' | 'normal', color = false): PackLevel[] {
  const bySize = new Map<string, Raw[]>();
  for (const r of list) { const k = `${r.w}x${r.h}`; (bySize.get(k) ?? bySize.set(k, []).get(k)!).push(r); }
  const sizes = [...bySize.keys()].sort((a, b) => { const [aw, ah] = a.split('x').map(Number), [bw, bh] = b.split('x').map(Number); return aw * ah - bw * bh; });
  const levels: PackLevel[] = [];
  const pos = (r: Raw) => order.get(r.key.toLowerCase()) ?? 1e6 + (parseInt(r.key.replace(/^.*?\d+x\d+_/i, '')) || 0);
  for (const s of sizes) {
    const rs = bySize.get(s)!.sort((a, b) => pos(a) - pos(b));
    const puzzles: PackPuzzle[] = rs.map(r => {
      const own = r.title && !/^[\x00-\x7f]*$/.test(r.title) ? { ja: r.title } : undefined;
      const name = { ...own, ...names.get(r.key.toLowerCase()) };
      const rest = r.key.replace(/^.*?\d+x\d+_/i, '').replace(/^0(?=\d\d(\D|$))/, '').toLowerCase().replace(/_/g, '-');
      const cc = r.colorCells;
      return { id: `${color ? 'c' : ''}${s}-${rest}`, width: r.w, height: r.h, rows: rowsFromBits(r.w, r.h, (x, y) => r.cells[y * r.w + x] === 1), name: Object.keys(name).length ? name : undefined,
        ...(r.mega ? { mega: r.mega } : {}), ...((r as any).megaOnly ? { megaOnly: true } : {}),
        ...(cc && r.colors ? { colorGame: true, colorOnly: true, color: { palette: r.colors, rows: [...Array(r.h)].map((_, y) => [...cc.subarray(y * r.w, y * r.w + r.w)].map(v => (v ? (v - 1).toString(36) : '.')).join('')) } } : {}) };
    });
    const label = s.replace('x', '×');
    for (let i = 0; i < puzzles.length; i += 15) {
      const k = i / 15 + 1, many = puzzles.length > 15;
      levels.push(color
        ? { id: `c${s}-${k}`, title: { en: many ? `Color ${label} ${k}` : `Color ${label}`, ja: `カラー ${label}` }, rules, group: 'color', groupTitle: { en: 'Color Picross', ja: 'カラーピクロス' }, puzzles: puzzles.slice(i, i + 15) }
        : { id: `s${s}-${k}`, title: { en: many ? `${label} ${k}` : label }, rules, group: s, groupTitle: { en: label }, puzzles: puzzles.slice(i, i + 15) });
    }
  }
  return levels;
}

/** the game's songs as Ogg files: menu, puzzle tracks, clear jingle */
async function gameMusic(g: string, sound: Map<string, string>, audio: Map<string, () => Promise<Uint8Array | undefined>>, files: GameFiles, clipFiles: Map<string, string>): Promise<{ theme: Pack['theme']; assets: PackAsset[] }> {
  const e = /^E\d$/.test(g) ? '_' + g : '';
  const pick = (...keys: string[]) => keys.map(k => sound.get(k)).find(Boolean);
  const exists = (c: string) => audio.has(c) || clipFiles.has(c);
  // without a sound table: the usual names (bgm_00 menu, bgm_01… puzzles, jng_03 / jg_03 clear)
  const conv = (...cs: string[]) => cs.find(exists);
  const roles = {
    menu: e ? pick('Mn_Bgm_Prs' + e) : pick('Mn_Bgm') ?? conv('bgm_00', 'bgm_01'),
    clear: e ? pick('Gm_PrsClearJingle' + e) : pick('Gm_PrsClearJingle', 'Gm_ClearJingle', 'Gm_ClearJingle01') ?? conv('jng_03', 'jg_03'),
  };
  let play = e ? [pick('Gm_Bgm_Prs' + e)] : [...sound.entries()].filter(([k]) => /^Gm_Bgm(\d+|_Relaxing)?$/.test(k)).map(([, v]) => v);
  if (!e && !play.length) play = ['bgm_01', 'bgm_02', 'bgm_03', 'bgm_04', 'bgm_05', 'bgm_06'].filter(c => exists(c) && c !== roles.menu);
  // every song of the game (S+ keeps the songs of each 3DS game it contains under "e1_…" and so on)
  const own = (c: string) => e ? c.startsWith(g.toLowerCase() + '_') : !/^e\d_/.test(c);
  const music = (c: string) => !/(^|_)(se|voice|puzzletitlevoice)(_|\d|$)|^snd_/.test(c);
  const every = [...new Set([...audio.keys(), ...clipFiles.keys()])].filter(c => own(c) && music(c)).sort();
  const clips = [...new Set([roles.menu, roles.clear, ...play, ...every].filter((x): x is string => !!x))];
  const assets: PackAsset[] = [], made = new Set<string>();
  for (const c of clips) {
    // the clip's bundle (snd/<name>) unless the clip was found in a file already read
    let get = audio.get(c);
    if (!get) {
      const n = clipFiles.get(c);
      if (n) {
        const d = await files.get(n);
        if (d) {
          const s = serializedFiles(d);
          for (const f of s.files) for (const o of readSerialized(f)) {
            const a = audioClip(o);
            if (a) { const res = s.resources.get(a.source.replace(/^archive:\/[^/]+\//, '')); get = async () => res?.subarray(a.offset, a.offset + a.size); }
          }
        }
      }
    }
    const fsb = get ? await get().catch(() => undefined) : undefined;
    if (!fsb) continue;
    try {
      const { mode, samples } = readFsb5(fsb);
      const ogg = mode === 15 && samples[0] ? fsbVorbisToOgg(samples[0]) : null;
      if (ogg) { assets.push({ name: c + '.ogg', data: ogg }); made.add(c); }
    } catch { /* not a readable sound bank */ }
  }
  if (!made.size) return { theme: undefined, assets: [] };
  const f = (c?: string) => (c && made.has(c) ? c + '.ogg' : undefined);
  const tracks = play.filter(c => c && made.has(c)).map(c => c + '.ogg');
  return {
    theme: { music: { title: f(roles.menu), menu: f(roles.menu), play: tracks[0], clear: f(roles.clear) }, tracks, songs: clips.filter(c => made.has(c)).sort().map(c => c + '.ogg') },
    assets,
  };
}
