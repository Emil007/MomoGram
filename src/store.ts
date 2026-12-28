// Persistent storage: the user's ROM and packs in IndexedDB, progress/settings in localStorage.
import { setColorAssist } from './game/color';
import { replayHistory, replay, RATING } from './game/rating';
import type { Pack } from './packs/format';
import { compressAsset, decompressAsset, sha1, StoredAsset } from './util/files';
import type { BoardSnapshot } from './game/board';

const DB = 'momogram';
let dbp: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 3);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const s of ['roms', 'packs', 'assets', 'cache']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s);
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const r = fn(t.objectStore(store));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

/** remove stored files no pack links to any more (only the small links are read, never the files) */
async function sweepAssets() {
  const d = await db();
  await new Promise<void>((res, rej) => {
    const t = d.transaction('assets', 'readwrite'), s = t.objectStore('assets');
    const used = new Set<string>();
    const add = (r: IDBRequest<unknown[]>) => { r.onsuccess = () => { for (const v of r.result) if (typeof v === 'string') used.add(v); }; };
    add(s.getAll(IDBKeyRange.upperBound('@', true)));
    add(s.getAll(IDBKeyRange.lowerBound('@\uffff', true)));
    const files = s.getAllKeys(IDBKeyRange.bound('@', '@\uffff'));
    files.onsuccess = () => { for (const k of files.result) if (!used.has(String(k))) s.delete(k); };
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
  });
}

/** once: files stored before linking become links, so copies in several packs take the space of one */
async function linkAssets(): Promise<number> {
  const d = await db();
  const keys = await tx<IDBValidKey[]>('assets', 'readonly', s => s.getAllKeys());
  let saved = 0;
  for (const k of keys.map(String).filter(k => !k.startsWith('@'))) {
    const v = await tx<StoredAsset | string | undefined>('assets', 'readonly', s => s.get(k));
    if (!v || typeof v === 'string') continue;
    const raw = decompressAsset(v), ref = '@' + await sha1(raw);
    const had = await tx<IDBValidKey | undefined>('assets', 'readonly', s => s.getKey(ref)) !== undefined;
    if (had) saved += raw.length;
    await new Promise<void>((res, rej) => {
      const t = d.transaction('assets', 'readwrite'), s = t.objectStore('assets');
      if (!had) s.put(v, ref);
      s.put(ref, k);
      t.oncomplete = () => res(); t.onerror = () => rej(t.error);
    });
  }
  return saved;
}

export const storage = {
  savePack: (p: Pack) => tx('packs', 'readwrite', s => s.put(p, p.id)),
  deletePack: (id: string) => tx('packs', 'readwrite', s => s.delete(id)),
  allPacks: () => tx<Pack[]>('packs', 'readonly', s => s.getAll()),
  /** worked-out data kept on this device so it needn't be worked out again (any value, by name) */
  getCache: <T>(key: string) => tx<T | undefined>('cache', 'readonly', s => s.get(key)),
  setCache: (key: string, v: unknown) => tx('cache', 'readwrite', s => s.put(v, key)),
  // music and other binary files of a pack, keyed "packId/name". The same file in several packs (every game of a
  // series has the same title music; the Switch and 3DS versions of a game share pictures) is kept once: the
  // file itself is stored under "@<sha1>" and "packId/name" holds the string "@<sha1>". Files are compressed where
  // that saves space and unpacked transparently when loaded. Older entries (the file itself) still load.
  saveAsset: async (packId: string, name: string, data: Uint8Array) => {
    const ref = '@' + await sha1(data);
    if (await tx<IDBValidKey | undefined>('assets', 'readonly', s => s.getKey(ref)) === undefined) {
      const z = await compressAsset(data);
      await tx('assets', 'readwrite', s => s.put(z, ref));
    }
    await tx('assets', 'readwrite', s => s.put(ref, packId + '/' + name));
  },
  loadAsset: async (packId: string, name: string) => {
    let d = await tx<StoredAsset | string | undefined>('assets', 'readonly', s => s.get(packId + '/' + name));
    if (typeof d === 'string') d = await tx<StoredAsset | undefined>('assets', 'readonly', s => s.get(d as string));
    return d ? decompressAsset(d) : undefined;
  },
  /** a stored file by its content hash (any pack's), or undefined */
  loadBlob: async (sha1hex: string) => {
    const d = await tx<StoredAsset | undefined>('assets', 'readonly', s => s.get('@' + sha1hex));
    return d ? decompressAsset(d) : undefined;
  },
  /** a downloaded file kept by its hash before its pack is stored (an interrupted download resumes from there);
   *  "~dl/<hash>" keeps it from being swept until dropDownloads() */
  saveDownload: async (data: Uint8Array) => {
    const h = await sha1(data), ref = '@' + h;
    if (await tx<IDBValidKey | undefined>('assets', 'readonly', s => s.getKey(ref)) === undefined) {
      const z = await compressAsset(data);
      await tx('assets', 'readwrite', s => s.put(z, ref));
    }
    await tx('assets', 'readwrite', s => s.put(ref, '~dl/' + h));
    return h;
  },
  dropDownloads: async () => { await tx('assets', 'readwrite', s => s.delete(IDBKeyRange.bound('~dl/', '~dl/\uffff'))); },
  /** the content hash of a stored file (without loading it); undefined for files stored before linking */
  assetHash: async (packId: string, name: string) => {
    const d = await tx<Uint8Array | string | undefined>('assets', 'readonly', s => s.get(packId + '/' + name));
    return typeof d === 'string' ? d.slice(1) : undefined;
  },
  assetNames: (packId: string) => tx<IDBValidKey[]>('assets', 'readonly', s => s.getAllKeys(IDBKeyRange.bound(packId + '/', packId + '/\uffff')))
    .then(k => k.map(x => String(x).slice(packId.length + 1))),
  deleteAssets: async (packId: string) => {
    await tx('assets', 'readwrite', s => s.delete(IDBKeyRange.bound(packId + '/', packId + '/\uffff')));
    await sweepAssets();
  },
  deleteAsset: async (packId: string, name: string) => { await tx('assets', 'readwrite', s => s.delete(packId + '/' + name)); await sweepAssets(); },
  linkAssets,
  sweepAssets,
  async persist() { try { await navigator.storage?.persist?.(); } catch { /* ignore */ } },
};

// ---- progress & settings ----

export type Medal = 'bronze' | 'silver' | 'gold' | 'platinum';
export const MEDALS: Medal[] = ['bronze', 'silver', 'gold', 'platinum'];
/** play/rules keys for times & PixELO; `platinum` is separate from Hard/`free` so gold and platinum times (and points) stay honest */
export type Rules = 'easy' | 'normal' | 'hard' | 'free' | 'platinum';
export interface PuzzleProgress {
  best?: number; cleared?: boolean; underLimit?: boolean; medal?: Medal;
  /** best time per rules (times under different rules can't be compared) */
  times?: Partial<Record<Rules, number>>;
  /** first solved (for "this week" in the high scores) */
  at?: string;
  /** PixELO: the first solve under each rule set (game/rating.ts); firstMs = clock used for that rated solve */
  rated?: Partial<Record<Rules, RatedEntry>>;
  /** points this puzzle is worth so far (its best result; only goes up while the formula stays the same) */
  pts?: number;
  /** the rating formula (RATING.version) pts was worked out with */
  rv?: number;
  /** extra points: solved as a daily puzzle on its day */
  bonus?: number;
}

/** Every mode's puzzles are games of their own: progress, points and PixELO are counted apart. A puzzle's id in a
 *  mode ends in "@<mode>" ("@mega", "@sigma", …). */
export type Mode = 'normal' | 'mega' | 'color' | 'torus' | 'sigma' | 'shuffle' | 'zebra' | 'joker' | 'duo' | 'enigma';
// the order players meet them in (picker, quick switch): closest to classic first, then what changes more and more –
// colours, numbers for two lines, numbers out of order or hidden, gaps and sums instead of blocks, a board without edges,
// and last letters to decode
export const ALL_MODES: Mode[] = ['normal', 'color', 'mega', 'duo', 'shuffle', 'joker', 'zebra', 'sigma', 'torus', 'enigma'];
/** the end of a puzzle id that names its mode */
export const MODE_SUFFIX_RE = /@(mega|color|torus|sigma|shuffle|zebra|joker|duo|enigma)$/;
export const modeOf = (puzzleKey: string): Mode => (puzzleKey.match(MODE_SUFFIX_RE)?.[1] as Mode | undefined) ?? 'normal';

// ---- time: a MomoGram server's clock, when there is one (a device with a wrong clock must not win every merge) ----
let clockOffset = Number(localStorage.getItem('momogram.clockOffset') || 0) || 0;
export function nowIso(): string { return new Date(Date.now() + clockOffset).toISOString(); }
export function setServerTime(serverNow: string) {
  const d = Date.parse(serverNow) - Date.now();
  if (!Number.isFinite(d)) return;
  // the server answers with whole seconds: only follow differences above two seconds
  clockOffset = Math.abs(d) > 2000 ? d : 0;
  localStorage.setItem('momogram.clockOffset', String(clockOffset));
}
/**
 * The rated (first) solve of a puzzle. Besides the result (pr, s) it keeps everything the score was worked out from,
 * so a new rating formula (other par times, factors or curve) can work every rated solve out again exactly.
 */
export interface RatedEntry {
  at: string; pr: number; s: number;
  /** the time counted: play time + penalties (ms) */
  firstMs?: number;
  /** the rating formula it was worked out with (RATING.version) */
  v?: number;
  /** of firstMs: the penalty time for mistakes (ms), and how many mistakes */
  pen?: number; mist?: number;
  /** logic hints were on; roulette spins; mistakes were shown; lazy mode was on */
  logic?: boolean; spins?: number; wrong?: boolean; lazy?: boolean;
  /** the rules the puzzle was played with (the slot key is the rules it counts as) */
  play?: string;
}

export interface Settings {
  lang: string;
  music: boolean;
  musicVolume: number;
  sfx: boolean;
  sfxVolume: number;
  hints: 'ask' | 'always' | 'never';
  unlockAll: boolean;
  normalStyle: string; // unused (older versions)
  freeStyle: string;
  lefty: boolean;
  showTimer: boolean;
  packMusic: boolean; // play the games' own music
  packColors: boolean; // colour the screens like the pack's original game
  designPack?: string; // with packColors: always this design (a pack's id, or "<id>#<design key>"), or "@random" (a random design for every puzzle), not each game's own
  look?: 'auto' | 'light' | 'dark'; // dark mode for the menus (the boards keep their look); per device
  /** Mega mode: the games' own Mega puzzles get a glowing dot (mark), aren't marked (none), or are the only ones shown */
  megaMark?: 'none' | 'mark' | 'only';
  /** the home screen's games in pages instead of scrolled (phones held upright) */
  libPages?: boolean;
  /** the whole game's mode: plain, Mega or Colour nonograms. Stays on this device (a phone in Color must not switch the desktop). */
  mode?: Mode;
  /** the tutorials already offered (basic, mega, color): never asked again, on any device */
  tutAsked?: string[];
  difficulty: 'auto' | 'easy' | 'normal' | 'hard'; // auto = the level's own rules
  /** old: was also switched by the game menu's toggle, so it says nothing any more (logicDefault replaced it) */
  /** logic hints on when a puzzle starts (only the options set it); on Gold that means no platinum */
  logicDefault: boolean;
  /** finished lines get their crosses filled in. Silver at best. */
  lazy: boolean;
  toolsRight: boolean;
  quickTool?: boolean; // a tap beside the puzzle switches between filling and crossing
  /** an active pen's side button: 'hold' crosses while it is held (default), 'toggle' switches the tool per press */
  penButton?: 'hold' | 'toggle';
  /** a pen was used on this device (the pen option is shown from then on) */
  penSeen?: boolean;
  uiSounds?: boolean; // soft sounds for menu buttons (off: only the board's own)
  haptics?: boolean; // a light buzz when the tool changes by touch (default on)
  colorAssist?: boolean; // Color puzzles: colours hard to tell apart are moved apart (default off; synced)
  musicMode: 'random-pack' | 'random-all' | 'fixed'; // in-game music
  mega: boolean; // the whole game in Mega mode
  /** just for fun: PixELO, points, par times and rankings are hidden (still saved and synced as usual) */
  blind: boolean;
  /** the newest update whose "what's new" this player has seen (news.ts; synced, so once per player) */
  newsSeen?: string;
  /** opt-in: send every move of a solve to the server (game/recorder.ts, server/telemetry.php) to tune the par times */
  telemetry?: boolean;
  /** the question about the play recordings was asked (once per player, synced: not again on another device) */
  telemetryAsked?: boolean;
}

const DEFAULTS: Settings = {
  lang: '', music: true, musicVolume: 0.7, sfx: true, sfxVolume: 0.5, hints: 'ask', unlockAll: false,
  normalStyle: 'stage_jazz_SEQ', freeStyle: 'stage_musicbox_SEQ', lefty: false, showTimer: true,
  packMusic: true, packColors: true, megaMark: 'mark', look: 'auto', mode: 'normal', tutAsked: [], difficulty: 'auto', logicDefault: false, lazy: false, toolsRight: false, uiSounds: true, haptics: true, colorAssist: false, musicMode: 'random-pack', mega: false, blind: false,
};

function readJson<T>(k: string, def: T): T {
  try { const v = localStorage.getItem(k); return v ? { ...def, ...JSON.parse(v) } : def; } catch { return def; }
}

export const settings: Settings = readJson('momogram.settings', DEFAULTS);
/** settings that belong to this device and aren't synced with an account */
const DEVICE_SETTINGS: Array<keyof Settings> = ['music', 'musicVolume', 'sfx', 'sfxVolume', 'lefty', 'toolsRight', 'quickTool', 'uiSounds', 'haptics', 'normalStyle', 'freeStyle', 'look', 'mode', 'mega'];
// The shared settings belong to the profile (and its account): momogram.settings.<profile>, with their time in
// momogram.settingstime.<profile>. momogram.settings keeps the device's own ones (and a copy of the rest).
const SKEY_P = () => pk('settings'), STIME = () => pk('settingstime');
function writeSettings() {
  localStorage.setItem('momogram.settings', JSON.stringify(settings));
  localStorage.setItem(SKEY_P(), JSON.stringify(sharedSettings(true)));
}
/** put the active profile's shared settings in place (at start and on a profile switch) */
function loadProfileSettings() {
  const id = activeProfile().id;
  let mine: Record<string, unknown> | null = null;
  try { const raw = localStorage.getItem(SKEY_P()); mine = raw ? JSON.parse(raw) : null; } catch { mine = null; }
  if (!mine) {
    // before 0.65 the settings were the device's: every profile starts from that copy; the recording consent and
    // the settings' time stay with the profile that was active then (it's that player's, not everyone's)
    const first = !localStorage.getItem('momogram.settingsSplit');
    if (first) localStorage.setItem('momogram.settingsSplit', id);
    mine = sharedSettings(true) as Record<string, unknown>;
    if (!first) { delete mine.telemetry; delete mine.telemetryAsked; }
    localStorage.setItem(SKEY_P(), JSON.stringify(mine));
    const was = localStorage.getItem('momogram.settingstime');
    if (first && was) localStorage.setItem(STIME(), was);
  }
  for (const k of new Set([...Object.keys(DEFAULTS), ...Object.keys(settings), ...Object.keys(mine)])) {
    if (DEVICE_SETTINGS.includes(k as keyof Settings)) continue;
    const v = k in mine ? mine[k] : (DEFAULTS as any)[k];
    if (v === undefined) delete (settings as any)[k]; else (settings as any)[k] = typeof v === 'object' && v ? JSON.parse(JSON.stringify(v)) : v;
  }
  for (const k of RETIRED) delete (settings as any)[k];
  setColorAssist(settings.colorAssist === true);
}
export function saveSettings() {
  const old = localStorage.getItem(SKEY_P());
  writeSettings();
  // only a change of a shared setting counts for syncing
  try {
    // compared with the defaults filled in: a fresh device, or a setting added in a newer version, has nothing
    // stored yet, and that must not count as a change that overrides the account's settings
    const was = { ...DEFAULTS, ...(old ? JSON.parse(old) : {}) };
    // which tutorials were offered is joined, not timed (offering one on a new device must not override the account)
    if (Object.keys(settings).some(k => !DEVICE_SETTINGS.includes(k as keyof Settings) && k !== 'tutAsked' && JSON.stringify((was as any)[k]) !== JSON.stringify((settings as any)[k]))) {
      localStorage.setItem(STIME(), nowIso());
      changed();
    }
  } catch { /* ignore */ }
}
export interface LibPrefs { order: string[]; hidden: string[]; group: 'series' | 'system' | 'none'; view?: 'cards' | 'tiles' | 'list' }
const emptyLib = (): LibPrefs => ({ order: [], hidden: [], group: 'series' });
/** library order, hidden games and view, per profile (synced). An id stays in the order after the game is removed. */
export function libPrefs(): LibPrefs {
  try {
    const raw = localStorage.getItem(pk('library')) ?? localStorage.getItem('momogram.library');
    const p = { ...emptyLib(), ...(raw ? JSON.parse(raw) : {}) };
    if (!localStorage.getItem(pk('library')) && raw) localStorage.setItem(pk('library'), JSON.stringify(p));
    return p;
  } catch { return emptyLib(); }
}
export function setLibPrefs(p: LibPrefs) {
  localStorage.setItem(pk('library'), JSON.stringify(p));
  localStorage.setItem(pk('librarytime'), nowIso());
  changed();
}

export interface SongMark { broken?: boolean; note?: string; at?: string }
function songMap(): Record<string, SongMark> {
  try { return JSON.parse(localStorage.getItem(pk('songs')) || '{}'); } catch { return {}; }
}
/** notes and "broken" flags for songs, keyed like a track (synced with the profile) */
export function songMarks(): Record<string, SongMark> { return songMap(); }
export function songMark(key: string): SongMark | undefined {
  const m = songMap()[key];
  return m && (m.broken || m.note) ? m : undefined;
}
export function setSongMark(key: string, m: { broken?: boolean; note?: string } | null) {
  const all = songMap();
  const note = m?.note?.trim().slice(0, 200);
  if (!m || (!m.broken && !note)) all[key] = { at: nowIso() };
  else all[key] = { ...(m.broken ? { broken: true } : {}), ...(note ? { note } : {}), at: nowIso() };
  localStorage.setItem(pk('songs'), JSON.stringify(all));
  localStorage.setItem(pk('songstime'), nowIso());
  changed();
}

/** settings of older versions, no longer used: not sent, and dropped from what's stored */
const RETIRED = ['logicHints', 'torusUsed', 'have'];
/** the settings that go with the profile (and its account: the recording consent too, asked once for all devices) */
function sharedSettings(_local = false): Partial<Settings> {
  const out: any = {};
  for (const [k, v] of Object.entries(settings)) if (!DEVICE_SETTINGS.includes(k as keyof Settings) && !RETIRED.includes(k)) out[k] = v;
  return out;
}
/** synced settings that have no default (unset until chosen): taken from a merge like the others */
const SYNCED_OPTIONAL: Array<keyof Settings> = ['telemetry', 'telemetryAsked', 'designPack'];

// ---- change notifications (the server sync listens) ----
const listeners: Array<(quiet?: boolean) => void> = [];
/** something here changed; quiet: a board being played (saved on every move) – sent with the next sync, it starts none */
export function onLocalChange(f: (quiet?: boolean) => void) { listeners.push(f); }
function changed(quiet = false) { for (const f of listeners) try { f(quiet); } catch { /* ignore */ } }

/** home-screen pack solved totals: pack id, or null when every pack's progress may have changed */
let packProgressHook: ((packId: string | null) => void) | null = null;
export function onPackProgressChange(f: (packId: string | null) => void) { packProgressHook = f; }
function packProgressChanged(packId: string | null) { try { packProgressHook?.(packId); } catch { /* ignore */ } }

type ProgressMap = Record<string, PuzzleProgress>;

// ---- profiles: each one has its own progress and quick save on this device ----
export interface Profile { id: string; name: string; created: string }
const PKEY = 'momogram.profiles';
function loadProfiles(): Profile[] { try { return JSON.parse(localStorage.getItem(PKEY) || '[]'); } catch { return []; } }
function storeProfiles(p: Profile[]) { localStorage.setItem(PKEY, JSON.stringify(p)); }
const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

(function migrate() {
  // the first version had one unnamed save: it becomes the first profile
  if (loadProfiles().length) return;
  const id = newId();
  storeProfiles([{ id, name: localStorage.getItem('momogram.saveName') || 'Player', created: nowIso() }]);
  localStorage.setItem('momogram.profile', id);
  for (const k of ['progress', 'quick']) {
    const v = localStorage.getItem('momogram.' + k);
    if (v !== null) { localStorage.setItem(`momogram.${k}.${id}`, v); localStorage.removeItem('momogram.' + k); }
  }
})();

export function profiles(): Profile[] { return loadProfiles(); }
export function activeProfile(): Profile {
  const all = loadProfiles();
  return all.find(p => p.id === localStorage.getItem('momogram.profile')) ?? all[0];
}
const pk = (k: string) => `momogram.${k}.${activeProfile().id}`;

let progress: ProgressMap = {};
let progressOwner = '';
/** per pack: when its progress last changed (ISO date) — decides what an import may overwrite */
let packTimes: Record<string, string> = {};
/** per pack: when its progress was last reset — an older clear elsewhere must not bring it back */
let resetTimes: Record<string, string> = {};
/** the progress of this profile could not be written (storage full): what's in memory is newer than what's stored */
const unsaved = () => !!(window as any).__storageFailed?.has(pk('progress')) || !!(window as any).__storageFailed?.has(pk('packtimes'));
function loadActive() {
  // never replace the newer copy in memory with the older one stored (the next solve would drop the last one)
  if (unsaved() && progressOwner === activeProfile().id) return;
  progressOwner = activeProfile().id;
  try { resetTimes = JSON.parse(localStorage.getItem(pk('resets')) || '{}'); } catch { resetTimes = {}; }
  try { progress = JSON.parse(localStorage.getItem(pk('progress')) || '{}'); } catch { progress = {}; }
  try { packTimes = JSON.parse(localStorage.getItem(pk('packtimes')) || '{}'); } catch { packTimes = {}; }
  const fixed = [...new Set([...dropCopies(progress), ...giveOldMedals(progress)])];
  if (fixed.length) persist(fixed);
}
/**
 * MomoGram 0.13 – 0.37.4 copied old daily solves into the Mega and Colour puzzle of the same picture (when the
 * home screen showed that mode), as if they had been solved there. Such a copy has the plain puzzle's time and no
 * times per rules (every real solve since 0.13 has them): it is removed. Works on "pack/puzzle" keys or on one
 * pack's puzzle ids; returns the packs that had copies.
 */
/**
 * Puzzles solved before MomoGram had medals have none, so they counted as solved but showed in no medal count
 * (and got no points). Back then the game caught mistakes and added time for them, like Normal rules: silver.
 */
function giveOldMedals(m: Record<string, PuzzleProgress>): string[] {
  const packs = new Set<string>();
  for (const [k, v] of Object.entries(m)) if (v.cleared && !v.medal) { v.medal = 'silver'; packs.add(k.slice(0, k.indexOf('/'))); }
  return [...packs];
}
function dropCopies(m: Record<string, PuzzleProgress>): string[] {
  const packs = new Set<string>();
  for (const k of Object.keys(m)) {
    const at = k.search(/@(mega|color)$/);
    if (at < 0) continue;
    const v = m[k], plain = m[k.slice(0, at)];
    if (!v.times && plain && v.best !== undefined && plain.best === v.best) { delete m[k]; packs.add(k.slice(0, k.indexOf('/'))); }
  }
  return [...packs];
}
loadActive();
loadProfileSettings();
// keep this tab's copy current when another tab (or the installed web app) saves
window.addEventListener('storage', e => { if (e.key?.startsWith('momogram.progress.') || e.key?.startsWith('momogram.packtimes.')) loadActive(); });
function persist(touched?: string[]) {
  const now = nowIso();
  for (const id of touched ?? []) packTimes[id] = now;
  localStorage.setItem(pk('progress'), JSON.stringify(progress));
  localStorage.setItem(pk('packtimes'), JSON.stringify(packTimes));
  if (touched?.length) changed();
}

export function switchProfile(id: string) {
  if (loadProfiles().some(p => p.id === id)) {
    localStorage.setItem('momogram.profile', id);
    loadActive();
    loadProfileSettings();
    packProgressChanged(null);
  }
}
export function createProfile(name: string, id = newId()): Profile {
  const p: Profile = { id, name: name.trim().slice(0, 40) || 'Player', created: nowIso() };
  storeProfiles([...loadProfiles(), p]);
  switchProfile(p.id);
  return p;
}
export function renameProfile(name: string) {
  const all = loadProfiles(), me = activeProfile();
  storeProfiles(all.map(p => p.id === me.id ? { ...p, name: name.trim().slice(0, 40) || p.name } : p));
}
/** every stored key of a profile (momogram.<what>.<profile id>: progress, boards, practice, library, songs, …) */
function profileKeys(id: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('momogram.') && k.endsWith('.' + id) && k.split('.').length === 3) out.push(k);
  }
  return out;
}
export function deleteProfile(id: string) {
  const all = loadProfiles().filter(p => p.id !== id);
  if (!all.length) return;
  storeProfiles(all);
  for (const k of profileKeys(id)) localStorage.removeItem(k);
  if (localStorage.getItem('momogram.profile') === id) switchProfile(all[0].id);
}

/** move progress / boards / pack times from one pack id to another (importer upgrades that rename a pack) */
export function rekeyPackProgress(oldId: string, newId: string) {
  if (oldId === newId) return;
  loadActive();
  const pre = oldId + '/';
  let any = false;
  for (const [k, v] of Object.entries(progress)) {
    if (!k.startsWith(pre)) continue;
    const nk = newId + '/' + k.slice(pre.length);
    progress[nk] = bestOf(progress[nk], v);
    delete progress[k];
    any = true;
  }
  if (packTimes[oldId]) {
    if (!packTimes[newId] || packTimes[oldId] > packTimes[newId]) packTimes[newId] = packTimes[oldId];
    any = true;
  }
  if (resetTimes[oldId] && (!resetTimes[newId] || resetTimes[oldId] > resetTimes[newId])) resetTimes[newId] = resetTimes[oldId];
  if (any) {
    // the old id stays as an emptied pack, newer than the server's copy: a sync must not bring its puzzles back
    // (they would count twice), and the server's copy is emptied by it too
    const now = nowIso();
    packTimes[oldId] = now; resetTimes[oldId] = now;
    localStorage.setItem(pk('resets'), JSON.stringify(resetTimes));
  }
  const boards = loadBoards();
  let boardsChanged = false;
  for (const [k, v] of Object.entries(boards)) {
    if (!k.startsWith(oldId + '|')) continue;
    const nk = newId + k.slice(oldId.length);
    const q = v.q ? { ...v.q, packId: newId } : null;
    const cur = boards[nk];
    if (!cur || (v.saved > cur.saved)) boards[nk] = { q, saved: v.saved };
    delete boards[k];
    boardsChanged = true;
  }
  if (boardsChanged) storeBoards(boards);
  if (any) persist([newId]);
}

/**
 * Puzzles of a pack that got other ids (a download from the server replaces this device's copy, and the server's
 * copy numbers some pictures differently): their progress and saved boards move along, in every mode.
 */
export function rekeyPuzzles(packId: string, ids: Map<string, string>) {
  if (![...ids].some(([a, b]) => a !== b)) return;
  loadActive();
  const pre = packId + '/';
  const moved: Array<[string, PuzzleProgress]> = [];
  for (const [k, v] of Object.entries(progress)) {
    if (!k.startsWith(pre)) continue;
    const rest = k.slice(pre.length), at = rest.search(MODE_SUFFIX_RE), pz = at < 0 ? rest : rest.slice(0, at), sfx = at < 0 ? '' : rest.slice(at);
    const to = ids.get(pz);
    if (to === undefined || to === pz) continue;
    moved.push([pre + to + sfx, v]);
    delete progress[k];
  }
  // (all taken out first: two pictures that swapped ids don't overwrite each other)
  for (const [k, v] of moved) progress[k] = bestOf(progress[k], v);
  const boards = loadBoards();
  let boardsChanged = false;
  for (const [k, v] of Object.entries(boards)) {
    const parts = k.split('|');
    if (parts[0] !== packId) continue;
    const at = parts[2].search(MODE_SUFFIX_RE), pz = at < 0 ? parts[2] : parts[2].slice(0, at), sfx = at < 0 ? '' : parts[2].slice(at);
    const to = ids.get(pz);
    if (to === undefined || to === pz) continue;
    const nk = `${parts[0]}|${parts[1]}|${to}${sfx}`;
    delete boards[k];
    boards[nk] = { q: v.q ? { ...v.q, puzzleId: to + sfx } : null, saved: v.saved };
    boardsChanged = true;
  }
  if (boardsChanged) storeBoards(boards);
  if (moved.length) persist([packId]);
}

export function getProgress(packId: string, puzzleId: string): PuzzleProgress {
  return progress[packId + '/' + puzzleId] ?? {};
}

/** progress of one pack: [puzzle id, progress] */
export function packProgress(packId: string): Array<[string, PuzzleProgress]> {
  const pre = packId + '/';
  return Object.entries(progress).filter(([k]) => k.startsWith(pre)).map(([k, v]) => [k.slice(pre.length), v]);
}

/** returns true when the medal is better than the one the puzzle had */
export function recordClear(packId: string, puzzleId: string, totalMs: number, underLimit: boolean, medal?: Medal, rules?: Rules,
  extra?: { rated?: Omit<RatedEntry, 'at'>; pts?: (best: PuzzleProgress) => number }): boolean {
  loadActive(); // another tab / the installed app may have saved meanwhile: never write back an old copy
  const k = packId + '/' + puzzleId;
  const p = progress[k] ?? {};
  // PixELO: only the very first solve of a puzzle is rated (any rules: replays know the picture)
  if (rules && extra?.rated && willRate(p)) {
    (p.rated ??= {})[rules] = { at: nowIso(), ...extra.rated, firstMs: extra.rated.firstMs ?? totalMs };
  }
  if (!p.cleared) p.at = nowIso();
  p.cleared = true;
  if (rules) { p.times ??= {}; if (p.times[rules] === undefined || totalMs < p.times[rules]!) p.times[rules] = totalMs; }
  const better = !!medal && (!p.medal || MEDALS.indexOf(medal) > MEDALS.indexOf(p.medal));
  if (better) p.medal = medal;
  if (underLimit) p.underLimit = true;
  if (p.best === undefined || totalMs < p.best) p.best = totalMs;
  if (extra?.pts) {
    // worked out from the stored times and medals alone (they only get better), so it never goes down
    p.pts = extra.pts(p);
    if (Object.values(p.rated ?? {}).every(r => !r || r.v === RATING.version)) p.rv = RATING.version;
  }

  progress[k] = p;
  persist([packId]);
  packProgressChanged(packId);
  return better;
}

/** the solve PixELO counts for a puzzle: its first one. Saves from before 0.51 may hold one per rule set; only the
 * earliest counts (the server picks the same one). */
export function firstRated(p: PuzzleProgress): NonNullable<PuzzleProgress['rated']>[Rules] | undefined {
  let first: NonNullable<PuzzleProgress['rated']>[Rules] | undefined;
  for (const r of Object.values(p.rated ?? {})) if (r && (!first || r.at < first.at)) first = r;
  return first;
}

/** whether the next solve of this puzzle is rated: only one that was never solved (or rated) before. A puzzle solved
 * before PixELO existed, or rated and then reset, is known already. */
export function willRate(p: PuzzleProgress): boolean { return !p.cleared && !firstRated(p); }

/** true when this puzzle's points or rated solves were worked out with an older rating formula */
export function needsRating(p: PuzzleProgress): boolean {
  // only older: numbers of a newer formula (from a device with a newer app) are left alone, never worked back down.
  // A reset puzzle (not solved any more) keeps its rated solve, which is worked out again too.
  return (!!p.cleared && p.medal !== undefined && (p.rv ?? 0) < RATING.version) || Object.values(p.rated ?? {}).some(r => r && (r.v ?? 0) < RATING.version);
}
/** overwrite rated pr/s and points with the current formula's numbers */
/** what a rebuild worked from: an entry that changed meanwhile (a sync merged in another device's solve) is skipped
 * and worked out again on the next rebuild */
export const ratingStamp = (p: PuzzleProgress) => JSON.stringify([p.rated ?? null, p.pts ?? null, p.medal ?? null, p.times ?? null]);
export function applyRatingRebuild(updates: Array<{ key: string; rated: NonNullable<PuzzleProgress['rated']>; pts?: number; was: string }>) {
  if (!updates.length) return;
  loadActive();
  const packs = new Set<string>();
  for (const u of updates) {
    const p = progress[u.key];
    if (!p || ratingStamp(p) !== u.was) continue;
    p.rated = u.rated;
    if (u.pts !== undefined) p.pts = u.pts;
    p.rv = RATING.version;
    packs.add(u.key.slice(0, u.key.indexOf('/')));
  }
  if (packs.size) persist([...packs]);
}

/** a game's entries solved before a reset of it (or of their mode) keep only their rated solve */
function dropBeforeResets(packId: string, entries: Record<string, PuzzleProgress>) {
  const whole = resetTimes[packId];
  for (const [pz, v] of Object.entries(entries)) {
    const m = modeOf(pz), r = [whole, resetTimes[`${packId}@${m}`]].filter(Boolean).sort().pop();
    if (!r || (v.at && v.at > r)) continue;
    if (!v.cleared && !v.best && v.pts === undefined && !v.medal) continue; // already only its rated solve
    if (v.rated && Object.keys(v.rated).length) entries[pz] = { rated: v.rated }; else delete entries[pz];
  }
}
/** reset a game's progress: in one mode (its list is a mode's), or all of it */
export function resetProgress(packId: string, mode?: Mode) {
  loadActive();
  // the rated (first) solves stay: they still count for PixELO, and solving the pictures again must not rate them anew
  for (const [k, v] of Object.entries(progress)) {
    if (!k.startsWith(packId + '/')) continue;
    if (mode && modeOf(k.slice(packId.length + 1)) !== mode) continue;
    if (v.rated && Object.keys(v.rated).length) progress[k] = { rated: v.rated }; else delete progress[k];
  }
  resetTimes[mode ? `${packId}@${mode}` : packId] = nowIso();
  localStorage.setItem(pk('resets'), JSON.stringify(resetTimes));
  persist([packId]);
  packProgressChanged(packId);
}

export interface QuickSave {
  packId: string; levelId: string; puzzleId: string; state: BoardSnapshot;
  /** the puzzle itself, for puzzles that aren't part of a stored pack (daily puzzles) */
  puzzle?: import('./packs/format').PackPuzzle; level?: { title: import('./packs/format').PackLevel['title']; rules: import('./packs/format').PackLevel['rules'] }; packTitle?: Pack['title'];
}
// ---- boards in progress: every puzzle keeps its own, the latest one is "Continue" on the home screen ----
// A finished or abandoned board stays as an empty entry for a while, so a sync can't bring an old copy back.
export type Boards = Record<string, { q: QuickSave | null; saved: string }>;
const bkey = (packId: string, levelId: string, puzzleId: string) => `${packId}|${levelId}|${puzzleId}`;
const MAX_BOARDS = 60, KEEP_GONE = 45 * 86400000;
export function loadBoards(): Boards {
  let b: Boards = {};
  try { b = JSON.parse(localStorage.getItem(pk('boards')) || '{}'); } catch { b = {}; }
  // older versions: one quick save
  const old = localStorage.getItem(pk('quick'));
  if (old) {
    try { const q: QuickSave = JSON.parse(old); if (q) b[bkey(q.packId, q.levelId, q.puzzleId)] = { q, saved: localStorage.getItem(pk('quicktime')) || nowIso() }; } catch { /* ignore */ }
    localStorage.removeItem(pk('quick'));
    storeBoards(b);
  }
  return b;
}
function storeBoards(b: Boards) {
  const now = Date.now();
  const live = Object.entries(b).filter(([, v]) => v.q).sort((x, y) => y[1].saved.localeCompare(x[1].saved));
  const out: Boards = {};
  for (const [k, v] of live.slice(0, MAX_BOARDS)) out[k] = v;
  for (const [k, v] of Object.entries(b)) if (!v.q && now - Date.parse(v.saved) < KEEP_GONE) out[k] = v;
  localStorage.setItem(pk('boards'), JSON.stringify(out));
}
/** keep a board to come back to */
// A board belongs to its puzzle, whatever folder it was in: a mode's folders are put together by size (regroup) and
// change their ids when the puzzles of a mode change. The key keeps the folder (older versions read it), but a
// board is found, replaced and cleared by pack and puzzle.
const samePuzzle = (k: string, packId: string, puzzleId: string) => k.startsWith(packId + '|') && k.endsWith('|' + puzzleId);
export function saveBoard(q: QuickSave) {
  const b = loadBoards(), now = nowIso(), key = bkey(q.packId, q.levelId, q.puzzleId);
  for (const k of Object.keys(b)) if (k !== key && b[k].q && samePuzzle(k, q.packId, q.puzzleId)) b[k] = { q: null, saved: now };
  b[key] = { q, saved: now };
  storeBoards(b); changed(true);
}
/** the puzzle was solved, restarted or given up: its board is gone (in every folder it was kept under) */
export function clearBoard(packId: string, levelId: string, puzzleId: string) {
  const b = loadBoards(), now = nowIso();
  let any = false;
  for (const k of Object.keys(b)) if (b[k].q && (k === bkey(packId, levelId, puzzleId) || samePuzzle(k, packId, puzzleId))) { b[k] = { q: null, saved: now }; any = true; }
  if (!any) return;
  storeBoards(b); changed();
}
export function getBoard(packId: string, levelId: string, puzzleId: string): QuickSave | null {
  const b = loadBoards(), exact = b[bkey(packId, levelId, puzzleId)];
  if (exact?.q) return exact.q;
  let best: Boards[string] | null = null;
  for (const [k, v] of Object.entries(b)) if (v.q && samePuzzle(k, packId, puzzleId) && (!best || v.saved > best.saved)) best = v;
  return best?.q ?? null;
}
/** the board played last */
export function getQuickSave(mode?: Mode): QuickSave | null { return latestBoard(loadBoards(), mode)?.q ?? null; }
function latestBoard(b: Boards, mode?: Mode) {
  let best: Boards[string] | null = null;
  for (const v of Object.values(b)) if (v.q && (!mode || modeOf(v.q.puzzleId) === mode) && (!best || v.saved > best.saved)) best = v;
  return best;
}
/** join boards from elsewhere: per puzzle, the newer one wins (an empty entry too) */
function mergeBoards(remote: Boards): boolean {
  const b = loadBoards();
  let any = false;
  for (const [k, v] of Object.entries(remote)) {
    if (b[k] && b[k].saved >= v.saved) continue;
    b[k] = v; any = true;
  }
  if (any) storeBoards(b);
  return any;
}

// ---- save files: the active profile, every pack with its own timestamp ----
// Progress is keyed "packId/puzzleId", so a save works with any set of installed packs: entries of packs that
// aren't installed simply wait until that pack is imported, and nothing of them is touched in between.
// A puzzle that a later import no longer lists (a placeholder copy, or a puzzle dropped by a bad read) keeps its
// record. Solved totals and points skip it while the pack on this device does not contain that puzzle; the
// record counts again if the puzzle comes back. Packs that are not installed here are still counted in full.

/** pack id → puzzle ids that pack currently lists (base ids, without @mega / @color). Null means "not installed". */
let knownPuzzles: (() => Map<string, Set<string>>) | null = null;
export function setKnownPuzzles(fn: () => Map<string, Set<string>>) { knownPuzzles = fn; }

/** true when this solve should add to solved totals and points */
export function puzzleCounts(packId: string, puzzleId: string): boolean {
  // old daily entries: their solve was recorded on the original game as well (dailyToGames); counted there only
  if (packId === 'daily') return false;
  const ids = knownPuzzles?.().get(packId);
  if (!ids) return true;
  return ids.has(puzzleId.replace(MODE_SUFFIX_RE, ''));
}

export interface SaveFile {
  format: 'momogram-save'; version: 2;
  profile: { id: string; name: string };
  saved: string;
  /** reset: the whole game's last reset; resets: per mode (only that mode's puzzles were reset) */
  packs: Record<string, { updated: string; progress: Record<string, PuzzleProgress>; reset?: string; resets?: Partial<Record<Mode, string>>; gone?: string[]; have?: string[] }>;
  quick: QuickSave | null;
  settings?: Partial<Settings>;
  quickSaved?: string; // when the quick save was last set or cleared (older versions)
  boards?: Boards; // every board in progress
  settingsSaved?: string; // when a shared setting last changed
  practice?: PracticeBests; // best results of the practice games
  library?: LibPrefs;
  librarySaved?: string;
  songs?: Record<string, SongMark>;
  songsSaved?: string;
  bonus?: BonusLog; // the daily bonus account
}

// ---- the daily bonus: a daily puzzle solved on its day earns half its points once more, on an account of its own ----
// Kept apart from the puzzles' points (they stay what the formula gives, for every mode's ranking and the rating
// calibration); it only adds to a player's total. One entry per day and puzzle: "2026-12-09|pack/puzzle" → points.
export type BonusLog = Record<string, number>;
const bonusKey = () => 'momogram.bonus.' + activeProfile().id;
export function bonusLog(): BonusLog { try { return JSON.parse(localStorage.getItem(bonusKey()) || '{}'); } catch { return {}; } }
/** the bonus for a daily puzzle solved on its day; once per day and puzzle (a better result that day raises it) */
export function addDailyBonus(day: string, packId: string, puzzleId: string, n: number): number {
  const b = bonusLog(), k = `${day}|${packId}/${puzzleId}`;
  const add = Math.max(0, Math.round(n) - (b[k] ?? 0));
  if (!add) return 0;
  b[k] = Math.round(n);
  try { localStorage.setItem(bonusKey(), JSON.stringify(b)); } catch { /* full */ }
  changed();
  return add;
}
/** another entry on the bonus account (the mode of the week, the rainbow): `more` adds to what the key holds already
 *  (each better solve of a puzzle that day), else it is given once */
export function addBonus(key: string, n: number, more = false): number {
  const b = bonusLog(), add = Math.round(n);
  if (add <= 0 || (!more && b[key])) return 0;
  b[key] = (b[key] ?? 0) + add;
  try { localStorage.setItem(bonusKey(), JSON.stringify(b)); } catch { /* full */ }
  changed();
  return add;
}
/** the bonus account's sum; with a mode, only its puzzles (the daily puzzles are normal ones) */
export const bonusTotal = (mode?: Mode) => Object.entries(bonusLog()).reduce((a, [k, v]) => a + (typeof v === 'number' && (!mode || modeOf(k.slice(k.indexOf('|') + 1)) === mode) ? v : 0), 0);
/** whether today's bonus for a puzzle is taken (and how much) */
export const bonusToday = (day: string, packId: string, puzzleId: string) => bonusLog()[`${day}|${packId}/${puzzleId}`];
function mergeBonus(other: BonusLog | undefined): boolean {
  if (!other || typeof other !== 'object') return false;
  const b = bonusLog();
  let any = false;
  for (const [k, v] of Object.entries(other)) if (typeof v === 'number' && isFinite(v) && v > (b[k] ?? 0)) { b[k] = v; any = true; }
  if (any) try { localStorage.setItem(bonusKey(), JSON.stringify(b)); } catch { /* full */ }
  return any;
}

// ---- practice: the best result per game and mode ("sprint@mega"), kept with the profile and synced ----
// Sprint counts solved puzzles (more is better); every other game is a time (less is better).
export type PracticeBests = Record<string, number>;
const practiceHigher = (slot: string) => slot.startsWith('sprint');
const pracKey = () => 'momogram.practice.' + activeProfile().id;
export function practiceBests(): PracticeBests { try { return JSON.parse(localStorage.getItem(pracKey()) || '{}'); } catch { return {}; } }
/** keeps a result when it beats the best one; true when it does */
export function recordPractice(slot: string, score: number): boolean {
  const b = practiceBests(), old = b[slot];
  if (old !== undefined && (practiceHigher(slot) ? score <= old : score >= old)) return false;
  b[slot] = score;
  try { localStorage.setItem(pracKey(), JSON.stringify(b)); } catch { /* full */ }
  changed();
  return true;
}
/** both sides' bests joined (the better of each); true when this device learned something */
function mergePractice(other: PracticeBests | undefined): boolean {
  if (!other) return false;
  const b = practiceBests();
  let any = false;
  for (const [k, v] of Object.entries(other)) {
    if (typeof v !== 'number' || !isFinite(v)) continue;
    const o = b[k];
    if (o === undefined || (practiceHigher(k) ? v > o : v < o)) { b[k] = v; any = true; }
  }
  if (any) try { localStorage.setItem(pracKey(), JSON.stringify(b)); } catch { /* full */ }
  return any;
}

function packsOf(p: ProgressMap): SaveFile['packs'] {
  const out: SaveFile['packs'] = {};
  for (const [k, v] of Object.entries(p)) {
    // pack ids have no "/", puzzle ids may: split at the first one
    const i = k.indexOf('/'), id = k.slice(0, i);
    (out[id] ??= { updated: packTimes[id] ?? '1970-01-01T00:00:00.000Z', progress: {} }).progress[k.slice(i + 1)] = v;
  }
  for (const id of Object.keys(packTimes)) out[id] ??= { updated: packTimes[id], progress: {} }; // reset packs too
  for (const [key, r] of Object.entries(resetTimes)) {
    const at = key.lastIndexOf('@'), id = at > 0 ? key.slice(0, at) : key;
    if (!out[id]) continue;
    if (at > 0) (out[id].resets ??= {})[key.slice(at + 1) as Mode] = r; else out[id].reset = r;
  }
  // progress of puzzles the installed pack no longer lists (an importer that reads a game differently now): the
  // server leaves them out of the high scores. They stay in the save, so nothing is deleted. Only those are named,
  // nearly always none (MomoGram < 0.52 sent every puzzle id of every pack as "have", about 1 MB).
  const known = knownPuzzles?.();
  if (known) for (const [id, pk] of Object.entries(out)) {
    const ids = known.get(id);
    if (!ids) continue;
    const gone = Object.keys(pk.progress).filter(z => !ids.has(z.replace(MODE_SUFFIX_RE, '')));
    if (gone.length) pk.gone = gone;
  }
  return out;
}

/** the saved boards worth sending (boards of the old daily ids, 'daily|…', can't be opened any more) */
function liveBoards() {
  const b = loadBoards();
  for (const k of Object.keys(b)) if (k.startsWith('daily|')) delete b[k];
  return b;
}
export function makeSave(): SaveFile {
  const me = activeProfile();
  return {
    format: 'momogram-save', version: 2, profile: { id: me.id, name: me.name }, saved: nowIso(), packs: packsOf(progress), quick: getQuickSave(), boards: liveBoards(),
    settings: sharedSettings(), quickSaved: latestBoard(loadBoards())?.saved, settingsSaved: localStorage.getItem(STIME()) ?? undefined,
    practice: practiceBests(), bonus: bonusLog(),
    library: libPrefs(), librarySaved: localStorage.getItem(pk('librarytime')) ?? undefined,
    songs: songMap(), songsSaved: localStorage.getItem(pk('songstime')) ?? undefined,
  };
}

/** keep every id from both orders: a game deleted on one device still has its place when it is imported again */
function joinOrder(newer: string[], older: string[]): string[] {
  const out = [...newer];
  for (const id of older) if (!out.includes(id)) out.push(id);
  return out;
}
function mergeLibrary(s: SaveFile): boolean {
  if (!s.library || !s.librarySaved) return false;
  const lt = localStorage.getItem(pk('librarytime'));
  const cur = libPrefs();
  const remoteFirst = !lt || s.librarySaved > lt;
  const order = joinOrder(remoteFirst ? (s.library.order ?? []) : cur.order, remoteFirst ? cur.order : (s.library.order ?? []));
  const next: LibPrefs = remoteFirst
    ? { order, hidden: s.library.hidden ?? [], group: s.library.group || 'series', view: s.library.view }
    : { ...cur, order };
  if (JSON.stringify(next) === JSON.stringify(cur) && lt) return false;
  localStorage.setItem(pk('library'), JSON.stringify(next));
  if (remoteFirst) localStorage.setItem(pk('librarytime'), s.librarySaved);
  else if (!lt || order.length !== cur.order.length) localStorage.setItem(pk('librarytime'), nowIso());
  return true;
}
function mergeSongs(s: SaveFile): boolean {
  if (!s.songs) return false;
  const mine = songMap();
  let any = false;
  for (const [k, v] of Object.entries(s.songs)) {
    if (!v || typeof v !== 'object') continue;
    const o = mine[k];
    if (!o || (v.at && (!o.at || v.at > o.at))) { mine[k] = v; any = true; }
  }
  if (!any) return false;
  localStorage.setItem(pk('songs'), JSON.stringify(mine));
  const st = localStorage.getItem(pk('songstime'));
  if (s.songsSaved && (!st || s.songsSaved > st)) localStorage.setItem(pk('songstime'), s.songsSaved);
  else localStorage.setItem(pk('songstime'), nowIso());
  return true;
}

/**
 * Merge a save of the active profile (from the server) into this device: per pack the newer data wins, the quick
 * save and the shared settings likewise. Returns true when anything here changed.
 */
export function mergeSave(s: SaveFile): boolean {
  loadActive();
  let any = false;
  for (const [id, rp] of Object.entries(s.packs)) {
    dropCopies(rp.progress); // copies another device (or the server) still has don't come back
    giveOldMedals(rp.progress);
    const local = packTimes[id];
    const mine: Record<string, PuzzleProgress> = {};
    for (const [k, v] of Object.entries(progress)) if (k.startsWith(id + '/')) mine[k.slice(id.length + 1)] = v;
    // both sides are joined puzzle by puzzle; then every reset (of the whole game, or of one mode, from either side)
    // drops what was solved before it, puzzle by puzzle – whatever else moved the pack's time (a rating rebuild, a
    // points update) – and keeps the rated solves. A puzzle the pack no longer lists is kept: a bad import must not
    // delete its record.
    const merged: Record<string, PuzzleProgress> = { ...mine };
    for (const [pz, v] of Object.entries(rp.progress)) merged[pz] = bestOf(merged[pz], v);
    const newer = (key: string, r?: string) => { if (r && (!resetTimes[key] || r > resetTimes[key])) { resetTimes[key] = r; any = true; } };
    newer(id, rp.reset);
    for (const [m, r] of Object.entries(rp.resets ?? {})) newer(`${id}@${m}`, r);
    dropBeforeResets(id, merged);
    void local;
    const same = (x: Record<string, PuzzleProgress>) => JSON.stringify(sortKeys(x)) === JSON.stringify(sortKeys(merged));
    if (same(mine) && local) continue;
    for (const k of Object.keys(mine)) delete progress[id + '/' + k];
    for (const [pz, v] of Object.entries(merged)) progress[id + '/' + pz] = { ...v };
    // the result is what the server has: take its time; something new from both sides: it's new for everyone
    packTimes[id] = same(rp.progress) ? rp.updated : nowIso();
    any = true;
  }
  if (any) { localStorage.setItem(pk('resets'), JSON.stringify(resetTimes)); persist(); packProgressChanged(null); }
  any = mergePractice(s.practice) || any;
  any = mergeBonus(s.bonus) || any;
  if (s.boards) any = mergeBoards(s.boards) || any;
  else if (s.quick && s.quickSaved) any = mergeBoards({ [bkey(s.quick.packId, s.quick.levelId, s.quick.puzzleId)]: { q: s.quick, saved: s.quickSaved } }) || any;
  any = mergeLibrary(s) || any;
  any = mergeSongs(s) || any;
  const st = localStorage.getItem(STIME());
  const asked = [...new Set([...(settings.tutAsked ?? []), ...((s.settings as Partial<Settings> | undefined)?.tutAsked ?? [])])];
  if (asked.length !== (settings.tutAsked ?? []).length) { settings.tutAsked = asked; writeSettings(); any = true; }
  if (s.settings && s.settingsSaved && (!st || s.settingsSaved > st)) {
    // (the recording consent too: asked once, on one device, it holds for the account's other devices)
    for (const [k, v] of Object.entries(s.settings)) if (!DEVICE_SETTINGS.includes(k as keyof Settings) && (k in DEFAULTS || SYNCED_OPTIONAL.includes(k as keyof Settings)) && k !== 'tutAsked') (settings as any)[k] = v;
    setColorAssist(settings.colorAssist === true);
    writeSettings();
    localStorage.setItem(STIME(), s.settingsSaved);
    any = true;
  }
  return any;
}

function sortKeys(o: Record<string, PuzzleProgress>) {
  return Object.keys(o).sort().map(k => [k, Object.keys(o[k]).sort().map(j => [j, (o[k] as any)[j]])]);
}
function bestOf(a: PuzzleProgress | undefined, b: PuzzleProgress): PuzzleProgress {
  if (!a) return { ...b };
  const medal = !a.medal ? b.medal : !b.medal ? a.medal : MEDALS.indexOf(a.medal) >= MEDALS.indexOf(b.medal) ? a.medal : b.medal;
  const best = a.best === undefined ? b.best : b.best === undefined ? a.best : Math.min(a.best, b.best);
  const out: PuzzleProgress = { ...a, ...b };
  if (a.cleared || b.cleared) out.cleared = true;
  if (a.underLimit || b.underLimit) out.underLimit = true;
  if (medal) out.medal = medal; else delete out.medal;
  if (best !== undefined) out.best = best; else delete out.best;
  // per rules: the better time of the two; first solved: the earlier date
  if (a.times || b.times) {
    out.times = { ...a.times };
    for (const [r, ms] of Object.entries(b.times ?? {})) if (out.times[r as Rules] === undefined || ms! < out.times[r as Rules]!) out.times[r as Rules] = ms;
  }
  if (a.at && b.at) out.at = a.at < b.at ? a.at : b.at;
  // points: the higher; rated solves: per rule set the earlier one
  // numbers of the newer rating formula win; with the same formula the higher points
  const ra = a.rv ?? 0, rb = b.rv ?? 0;
  if (a.pts !== undefined || b.pts !== undefined) out.pts = ra === rb ? Math.max(a.pts ?? 0, b.pts ?? 0) : ra > rb ? a.pts : b.pts;
  if (ra || rb) out.rv = Math.max(ra, rb); else delete out.rv;
  if (a.bonus || b.bonus) out.bonus = Math.max(a.bonus ?? 0, b.bonus ?? 0);
  if (a.rated || b.rated) {
    out.rated = { ...a.rated };
    for (const [r, v] of Object.entries(b.rated ?? {})) {
      const o = out.rated[r as Rules];
      if (!v) continue;
      // the earlier solve wins (one of an older formula is worked out again anyway); the same solve on both sides:
      // the newer formula's numbers, then a fixed order, so A+B and B+A give the same and devices converge
      const vo = o?.v ?? 0, vv = v.v ?? 0;
      if (!o || v.at < o.at || (v.at === o.at && (vv > vo || (vv === vo && JSON.stringify(v) > JSON.stringify(o))))) out.rated[r as Rules] = v;
    }
  }
  return out;
}

/** give a local profile another id (to join it with an account's profile); its progress moves along */
export function rekeyProfile(from: string, to: string, name?: string) {
  if (from === to) return;
  for (const k of profileKeys(from)) {
    const v = localStorage.getItem(k);
    if (v !== null) localStorage.setItem(k.slice(0, -from.length) + to, v);
    localStorage.removeItem(k);
  }
  storeProfiles(loadProfiles().map(p => p.id === from ? { ...p, id: to, name: name ?? p.name } : p));
  if (localStorage.getItem('momogram.profile') === from) localStorage.setItem('momogram.profile', to);
  loadActive();
}

/** the active profile's numbers as the server's high scores count them (this device may be newer than the server) */
export interface ModeStats { solved: number; week: number; medals: Record<Medal, number>; packs: Record<string, number>; time: number; points: number; elo: number; peak: number; rated: number }
export function localStats(mode: Mode = 'normal'): ModeStats {
  const out = { solved: 0, week: 0, medals: { bronze: 0, silver: 0, gold: 0, platinum: 0 } as Record<Medal, number>, packs: {} as Record<string, number>, time: 0, points: 0, elo: RATING.start, peak: RATING.start, rated: 0 };
  const week = new Date(Date.parse(nowIso()) - 7 * 86400000).toISOString();
  const solves: Array<{ at: string; pr: number; s: number }> = [];
  for (const [k, v] of Object.entries(progress)) {
    if (modeOf(k) !== mode) continue;
    const slash = k.indexOf('/'), id = k.slice(0, slash);
    if (id.startsWith('my-')) continue; // packs made in the editor don't count
    if (!puzzleCounts(id, k.slice(slash + 1))) continue; // kept in the save; the pack no longer lists this puzzle
    // a reset puzzle keeps its rated solve: it still counts for PixELO (the server does the same)
    const first = firstRated(v);
    if (first) solves.push(first);
    if (!v.cleared) continue;
    out.solved++; out.packs[id] = (out.packs[id] ?? 0) + 1;
    if (v.at && v.at >= week) out.week++;
    if (v.medal) out.medals[v.medal]++;
    if (v.best !== undefined) out.time += v.best;
    out.points += (v.pts ?? 0) + (v.bonus ?? 0);
  }
  const e = replay(solves);
  return { ...out, elo: e.elo, peak: e.peak, rated: e.n };
}

/** the active profile's solved puzzles of a mode, as the high scores count them: [pack id, puzzle id, progress] */
export function solvedPuzzles(mode: Mode = 'normal'): Array<[string, string, PuzzleProgress]> {
  const out: Array<[string, string, PuzzleProgress]> = [];
  for (const [k, v] of Object.entries(progress)) {
    if (!v.cleared || modeOf(k) !== mode) continue;
    const slash = k.indexOf('/'), id = k.slice(0, slash), pz = k.slice(slash + 1);
    if (id.startsWith('my-') || !puzzleCounts(id, pz)) continue;
    out.push([id, pz, v]);
  }
  return out;
}
/** the active profile's PixELO at the end of each day played (this device's copy) */
export function localEloHistory(mode: Mode = 'normal'): Array<[string, number]> {
  const solves: RatedEntry[] = [];
  for (const [k, v] of Object.entries(progress)) {
    if (modeOf(k) !== mode) continue;
    const slash = k.indexOf('/'), id = k.slice(0, slash);
    if (id.startsWith('my-') || !puzzleCounts(id, k.slice(slash + 1))) continue;
    const first = firstRated(v);
    if (first) solves.push(first);
  }
  return replayHistory(solves);
}

/** every cleared puzzle of a mode without points yet (older progress): [pack id, puzzle id, progress] */
export function unpointed(): Array<[string, string, PuzzleProgress]> {
  return Object.entries(progress).filter(([, v]) => v.cleared && v.medal && v.pts === undefined).map(([k, v]) => { const i = k.indexOf('/'); return [k.slice(0, i), k.slice(i + 1), v]; });
}
/** set points worked out later (older progress) */
export function setPoints(list: Array<[string, string, number]>) {
  if (!list.length) return;
  loadActive();
  const packs = new Set<string>();
  for (const [pid, pz, n] of list) { const p = progress[pid + '/' + pz]; if (p && (p.pts ?? 0) < n) { p.pts = n; packs.add(pid); } }
  if (packs.size) persist([...packs]);
}

/** solved puzzles per pack id (of the active profile, or of a save) */
export function progressSummary(s?: SaveFile): Map<string, number> {
  const m = new Map<string, number>();
  for (const [id, pk] of Object.entries(s ? s.packs : packsOf(progress))) {
    let n = 0;
    for (const [pz, v] of Object.entries(pk.progress)) if (v.cleared && puzzleCounts(id, pz)) n++;
    m.set(id, n);
  }
  return m;
}

/**
 * Import a save. Same profile already on this device: only packs whose data in the save is newer replace the
 * local ones, so playing different packs on different devices merges cleanly. Unknown profile: it is added.
 * Returns what happened, for the message.
 */
export function importSave(s: SaveFile): { profile: string; created: boolean; packsTaken: number; packsKept: number } {
  const exists = loadProfiles().some(p => p.id === s.profile.id);
  if (!exists) createProfile(s.profile.name, s.profile.id); else switchProfile(s.profile.id);
  // joined like a sync, puzzle by puzzle (the better result wins): a file never deletes newer local solves, and its
  // practice records, library layout and song marks come along too
  loadActive();
  const before = { ...packTimes };
  mergeSave(s);
  let taken = 0, kept = 0;
  for (const id of Object.keys(s.packs)) { if (packTimes[id] !== before[id]) taken++; else kept++; }
  return { profile: s.profile.name, created: !exists, packsTaken: taken, packsKept: kept };
}

export function isSaveFile(x: any): x is SaveFile { return x && x.format === 'momogram-save' && x.version === 2 && x.profile && typeof x.packs === 'object'; }

/** a daily puzzle solved on its day: extra points on its game's puzzle (once; the higher one stays) */
export function setDailyBonus(packId: string, puzzleId: string, n: number) {
  const p = progress[packId + '/' + puzzleId];
  if (!p?.cleared || (p.bonus ?? 0) >= n) return;
  p.bonus = n;
  persist([packId]);
}
