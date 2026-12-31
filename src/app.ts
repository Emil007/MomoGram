// MomoGram UI: start, home, a game's levels and puzzles, play screen, solved screen, packs and options. Library,
// tutorial, practice and high scores are in ui/.
import { solutionCount } from './game/unique';
import { oggLength } from './audio/fsb5';
import { bcstmLength } from './audio/bcstm';
import { MegaPairs, generateMega, megaFromText, megaSolutionCount, MEGA_GEN } from './game/mega';
import { colorOf, colorSolutionCount, inkOn, setColorAssist, oneColor } from './game/color';
import { Board, formatTime, FILL, CROSS } from './game/board';
import { BoardView, Sprite, Sprites } from './game/view';
import { PlayRecorder } from './game/recorder';
import { setPlayContext, debugButton, reportsDialog } from './debug';
import { PictureAnimator, thumbnail, PckGetter, addPictures } from './game/picture';
import { Pack, PackLevel, PackPuzzle, PackTheme, Lang, pickText, pickAny, songsOf, roleSongs, setRoleSongs, SongRole, mergePacks, Text as PText } from './packs/format';
import { readEntries, packRev, newRev } from './packs/io';
import { upgradeStoredPack, replacedPackIds } from './packs/importers/index';
import { torusCandidate, TORUS_GEN } from './game/torus-check';
import { modeChecked, MODE_LETTER, CHECKS, megaPlays } from './game/mode-check';
import { torusCheck } from './game/torus';
import { storage, settings, saveSettings, getProgress, recordClear, getQuickSave, saveBoard, clearBoard, getBoard, resetProgress, packProgress, Medal, makeSave, importSave, isSaveFile, progressSummary, profiles, activeProfile, switchProfile, createProfile, renameProfile, deleteProfile, SaveFile, QuickSave, localStats, Mode, unpointed, setPoints, setKnownPuzzles, songMark, setSongMark, needsRating, applyRatingRebuild, willRate, ratingStamp, Rules, PuzzleProgress, rekeyPackProgress, onPackProgressChange, addDailyBonus, addBonus, bonusLog, modeOf, nowIso, ALL_MODES, MODE_SUFFIX_RE } from './store';
import { buildVariant, Variant, VMode } from './game/variants';
import { puzzleRating, performance as perfScore, points, RatedRules, RATING, RatedKind, parFactor } from './game/rating';
import { choose, confirmBox, confirmDownload, askText, message, panel } from './ui/dialog';
export { choose };
import { t, tFor, setLang, lang, LANG_NAMES, hasTexts } from './i18n';
import { Gamepads } from './input';
import { openPackManager, storePacks, filesToEntries, fetchServerPacks, checkPackUpdates, updateDot, askPackFiles, importWords } from './ui/packs';
import * as Sync from './sync';
import { Audio as Snd } from './audio';
import { packSave, unpackSave, download } from './util/files';
import { themeColors, applyThemeCss, ThemeColors } from './packs/theme';
import { STARTER } from './packs/starter';
import { packCode, shortId } from './packs/short-id';
import { unpackPictures } from './rom/jtex';
import { icon, pix, pixTile } from './ui/icons';
import { editorHome } from './ui/editor';
import { textureInspector } from './ui/texinspect';
import { puzzleLevel } from './game/difficulty';
import { offerTutorial, tutorialScreen, techniqueScreen, Technique } from './ui/tutorial';
import { fastestRow, scoresScreen } from './ui/scores';
import { playerScreen } from './ui/player';
import { allModesMedal, modesChip } from './ui/allmodes';
import { isSolid } from './rom/sprites';
import { NEWS, newsText, unseenNews } from './news';
import { practiceScreen } from './ui/practice';
import { libEdit, libraryMenu, pageLibrary, libraryPacks, libPrefs, libGroupKey, megaDot, megaOrbLevels, progressText, renderLibrary } from './ui/library';

const TIME_LIMIT = 60 * 60_000;
/** how long a finished board stays, from the finger's lifting to the solved screen (ms) */
const SOLVED_WAIT = 800;

interface Ctx {
  packs: Pack[];
  /** solved-picture animation data per pack (`Pack.anims`), loaded when the pack is opened */
  pcks: Map<string, PckGetter | null>;
}

export const ctx: Ctx = { packs: [], pcks: new Map() };
const root = () => document.getElementById('app')!;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, any> = {}, ...kids: Array<Node | string | null | undefined | false>): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) (e as any)[k.toLowerCase()] = v;
    else if (k === 'class') e.className = v;
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, String(v));
  }
  for (const c of kids) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
}

/** a short note at the bottom (not a window: nothing to answer) */
let toastEl: HTMLElement | null = null;
export function toast(text: string, ms = 0) {
  hideToast();
  toastEl = h('div', { class: 'quit-note', role: 'status' }, text);
  document.body.append(toastEl);
  if (ms) { const el = toastEl; setTimeout(() => { if (toastEl === el) hideToast(); }, ms); }
}
export function hideToast() { toastEl?.remove(); toastEl = null; }
/** what the screen being left must do first (a running puzzle: keep its board, stop its clock and handlers) */
let leaveScreen: (() => void) | null = null;
/** counts screens: a slow job (the daily, a download) that comes back after the player moved on does nothing */
let navGen = 0;
export function screen(...kids: Array<Node | null>): HTMLElement {
  const leave = leaveScreen;
  leaveScreen = null;
  leave?.();
  navGen++;
  const r = root();
  r.innerHTML = '';
  const s = h('div', { class: 'screen' }, ...kids);
  r.append(s);
  Gamepads.focusFirst(s);
  return s;
}

export function header(title: string, back?: () => void, right?: Node | null): HTMLElement {
  return h('header', { class: 'bar' },
    back ? h('button', { class: 'btn ghost back', onClick: () => back(), 'aria-label': t('back'), title: t('back') }, icon('prev')) : h('span'),
    h('h1', {}, title), right ?? h('span'));
}

/** the header's "⋮": things rarely needed, out of the way */
function moreButton(label: string, items: Array<[string, () => void | Promise<unknown>]>): HTMLElement {
  return h('button', { class: 'btn ghost more-btn', 'aria-label': label, title: label, onClick: () => void choose(label, [...items, [t('back'), () => {}]]) }, '⋮');
}
export function packLang(): Lang { return lang(); }

// ---------------------------------------------------------------- unlocking

function clearedInGroup(pack: Pack, group: string | undefined): number {
  let n = 0;
  for (const l of pack.levels) if (l.group === group) for (const p of l.puzzles) if (progressOf(pack, p).cleared) n++;
  return n;
}

export function levelUnlocked(pack: Pack, lv: PackLevel): boolean {
  if (settings.unlockAll) return true;
  if (lv.extra) {
    return pack.levels.filter(l => l.group === lv.group && !l.extra).every(l => l.puzzles.every(p => progressOf(pack, p).underLimit));
  }
  return !lv.unlockAfter || clearedInGroup(pack, lv.group) >= lv.unlockAfter;
}

// ---------------------------------------------------------------- start

export async function boot() {
  applyLook();
  setColorAssist(settings.colorAssist === true);
  const want = (settings.lang || navigator.language.slice(0, 2)) as Lang;
  setLang((want in LANG_NAMES ? want : 'en') as Lang);
  storage.persist();
  ctx.packs = (await storage.allPacks().catch(() => [])) ?? [];
  onPackProgressChange(invalidatePackCount);
  // packs stored by older versions: each importer brings its own up to date (may rename an id)
  {
    const before = ctx.packs.map(p => p.id);
    let touched = false;
    for (const p of ctx.packs) if (upgradeStoredPack(p)) touched = true;
    for (let i = 0; i < before.length; i++) {
      const from = before[i], to = ctx.packs[i].id;
      if (from === to) continue;
      rekeyPackProgress(from, to);
      for (const name of await storage.assetNames(from)) {
        const data = await storage.loadAsset(from, name);
        if (data) await storage.saveAsset(to, name, data);
      }
      await storage.deleteAssets(from).catch(() => {});
      await storage.deletePack(from).catch(() => {});
      touched = true;
    }
    // upgrades can land two packs on one id (Switch + Steam of the same game): keep one merged pack
    const byId = new Map<string, Pack>();
    for (const p of ctx.packs) {
      const have = byId.get(p.id);
      byId.set(p.id, have ? mergePacks(have, p) : p);
    }
    if (byId.size !== ctx.packs.length) touched = true;
    if (touched) {
      ctx.packs = [...byId.values()];
      for (const p of ctx.packs) await storage.savePack(p);
    }
  }
  packsChanged();
  // desktop app started with --rom <file> (shortcuts): import that game. A file opened while the app runs comes
  // through __momoOpen (electron/main.cjs deliver), without reloading the page
  const fromDesktop = async (gen?: number) => {
    try {
      const r = await fetch(gen ? `/__rom?rom=${gen}` : '/__rom');
      const name = decodeURIComponent(r.headers.get('x-file-name') || '') || (r.headers.get('content-type')?.includes('zip') ? 'game.zip' : 'game.nds');
      if (r.ok) setTimeout(async () => openedFiles([{ name, data: new Uint8Array(await r.arrayBuffer()) }]), 0);
    } catch (e) { console.warn('game from command line', e); }
  };
  if (new URLSearchParams(location.search).has('rom')) await fromDesktop();
  if (location.protocol === 'app:') (window as any).__momoOpen = (gen: number) => { void fromDesktop(gen); };
  // a link to a screen (web): home first (without touching the address), then that screen
  const linked = isWeb() && location.hash.length > 2;
  routing = linked; home(); routing = false;
  if (isWeb()) {
    if (linked) void openRoute();
    // a link typed or pasted into the address bar (back itself is main.ts's: one step inside MomoGram)
    window.addEventListener('hashchange', () => { if (!history.state?.momogram) void openRoute(); }); // not main.ts's own entries
  }
  // a new player (nothing solved yet) is offered the tutorial once
  setTimeout(() => { if (document.querySelector('.home')) offerTutorial(); }, 600);
  setTimeout(() => { void rebuildRatings(); void backfillPoints(); }, 1500);
  // installed web app: .momopack files opened with it (File Handling API, Chromium)
  (window as any).launchQueue?.setConsumer(async (p: { files?: Array<{ getFile(): Promise<File> }> }) => {
    const files = [];
    for (const h of p.files ?? []) { const f = await h.getFile(); files.push({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) }); }
    if (files.length) openedFiles(files);
  });
  // a MomoGram server keeps the profile the same on every device: when it brings news, show them
  Sync.startAutoSync(() => { scheduleRebuild(); if (document.querySelector('.home')) home(); });
  // which packs have a newer version on the server (badges in the library)
  if (Sync.account()) Sync.serverPacks().then(() => { if (document.querySelector('.home')) home(); }).catch(() => {});
  // today's daily puzzles (every mode) in the background, so the daily opens at once
  setTimeout(knowToday, 1500);
  // pack updates on the server: the dot on Options (and on Puzzle packs) shows them
  if (Sync.account()) setTimeout(() => { void checkPackUpdates(ctx.packs); }, 2500);
}

/** import games or packs without the pack screen (opened from outside the app, old storage); returns what came in */
async function addGameFiles(files: Array<{ name: string; data: Uint8Array }>, bad?: string[]): Promise<Pack[]> {
  const found: Pack[] = [];
  for (const f of files) {
    try {
      const r = await readEntries(await filesToEntries(f), lang(), t, ctx.packs), got = await askPackFiles(r, ctx.packs);
      found.push(...got);
      if (!got.length) bad?.push(f.name + ': ' + (importWords(r.msgs, f.name) || t('unsupported')));
    } catch (e: any) { console.warn('import', f.name, e); bad?.push(f.name + ': ' + (e?.message || t('unsupported'))); }
  }
  if (found.length) { ctx.packs = await storePacks(ctx.packs, found); packsChanged(); }
  return found;
}

/** files opened with MomoGram (desktop: double click / command line; installed web app: file handler) */
async function openedFiles(files: Array<{ name: string; data: Uint8Array }>) {
  const bad: string[] = [];
  const made = await addGameFiles(files, bad);
  if (made.length) home();
  const good = made.length > 3 ? t('importedN', { n: made.length }) : made.length ? t('imported', { list: made.map(p => pickAny(p.title, packLang())).join(', ') }) : '';
  if (good || bad.length) void message([good, ...bad.slice(0, 5)].filter(Boolean).join('\n'));
}

/** extras a pack needs before its lists are shown (coloured pictures, solved-picture animations) */
async function loadExtras(pack: Pack): Promise<void> {
  // one design for every game (Options): its board graphics are needed wherever a game is played
  const fixed = settings.designPack && settings.packColors && settings.designPack !== RANDOM_DESIGN ? designOf(settings.designPack)?.pack : undefined;
  if (fixed && fixed.id !== pack.id) await loadExtras(fixed);
  if (ctx.pcks.has(pack.id)) return;
  // which stored pack these extras belong to (an update replaces the object: packsChanged loads them again)
  const stored = ctx.packs.find(p => p.id === pack.id);
  if (stored) extrasFor.set(pack.id, stored);
  // daily puzzles show the pictures of their own games
  const origins = new Set(pack.levels.flatMap(l => l.puzzles.map(z => z.origin?.slice(0, z.origin.indexOf('/')).replace(/@mega$/, ''))).filter((x): x is string => !!x && x !== pack.id));
  for (const o of origins) { const op = ctx.packs.find(p => p.id === o); if (op) await loadExtras(op); }
  if (pack.theme?.pictures) {
    const d = await storage.loadAsset(pack.id, 'pictures.bin').catch(() => undefined);
    // (a damaged file only costs the pictures, not the game)
    if (d) try { addPictures(pack.id.replace(/@mega$/, ''), unpackPictures(d)); } catch (e) { console.warn('pictures', e); }
  }
  const skin = pack.theme?.skin;
  if (skin && !skins.has(pack.id)) {
    const d = await storage.loadAsset(pack.id, 'skin.bin').catch(() => undefined);
    try { const sp = d ? makeSprites(skin.cell, unpackPictures(d), skin.tint) : null; if (sp) skins.set(pack.id, sp); } catch (e) { console.warn('skin', e); }
  }
  const an = pack.anims;
  if (!an) { ctx.pcks.set(pack.id, null); return; }
  const data = await storage.loadAsset(pack.id, an.asset).catch(() => undefined);
  const o = an.offsets, end = o[o.length - 1];
  const fits = !!data && o.length > 0 && end <= data.length && data.length - end < 0x10000;
  if (data && !fits) console.warn('animation data does not match this pack: re-add the game to restore them');
  ctx.pcks.set(pack.id, fits ? (i => (i + 1 < o.length ? data!.subarray(o[i], o[i + 1]) : null)) : null);
}
const pckOf = (pack: Pack) => ctx.pcks.get(pack.id) ?? null;

export function pickFile(accept: string, multiple = false): Promise<File | null> {
  return pickFiles(accept, multiple).then(f => f[0] ?? null);
}
export function pickFiles(accept: string, multiple = true): Promise<File[]> {
  return new Promise(res => {
    const i = h('input', { type: 'file', accept, multiple: multiple || undefined }) as HTMLInputElement;
    i.onchange = () => res([...(i.files ?? [])]);
    i.click();
  });
}

/**
 * The logo's grid in every mode: a 7×7 window onto a 14×14 track of the hourglass (two copies each way), so Torus mode
 * can roll it around (sideways, and downwards at half the speed). Leaving Torus mode it snaps back into place from
 * where it was; any other change of mode lets the cells come in as a wave.
 */
let logoMode = '';
let logoRoll: [number, number] | null = null;
/** where the rolling Torus logo is right now (taken when Torus mode is left) */
function takeLogoRoll() {
  const tr = document.querySelector<HTMLElement>('.logo .tr-track'), ty = document.querySelector<HTMLElement>('.logo .tr-y');
  if (!tr || !ty) { logoRoll = null; return; }
  logoRoll = [new DOMMatrix(getComputedStyle(tr).transform).m41, new DOMMatrix(getComputedStyle(ty).transform).m42];
}
function logo(): HTMLElement {
  // original MomoGram mark: an hourglass drawn in grid cells
  const rows = ['#######', '.#####.', '..###..', '...#...', '..#.#..', '.#...#.', '#######'];
  const m = curMode(), prev = logoMode;
  logoMode = m;
  const g = h('div', { class: 'logo-grid', 'aria-hidden': 'true' });
  const track = h('div', { class: 'tr-track' }), ty = h('div', { class: 'tr-y' }, track);
  // per cell what the modes' own logos move by (style.css): place, a scatter value, the place it gathers to in its
  // row (Sigma), the row it swaps with (Shuffle), a gap between two blocks (Zebra), a joker card, a letter (Enigma)
  const SWAP: Record<number, number> = { 1: 4, 5: -4, 2: 2, 4: -2 };
  for (let y = 0; y < 14; y++) for (let x = 0; x < 14; x++) {
    const X = x % 7, Y = y % 7, on = rows[Y][X] === '#', row = rows[Y];
    const rank = [...row.slice(0, X)].filter(c => c === '#').length;
    const gap = !on && row.slice(0, X).includes('#') && row.slice(X + 1).includes('#');
    const cls = (on ? 'on' + ((X + Y * 7 + 1) % 3 === 0 ? ' mg' : '') + ((X + Y) % 4 === 0 ? ' tr-b' : '') + ((X + 2 * Y) % 5 === 1 ? ' jq' : '') : gap ? 'zg' : '');
    const st = `--d:${X + Y};--x:${X};--y:${Y};--r:${(X * 7 + Y * 3) % 10};--gx:${(rank - X) * 11}px;--sy:${(SWAP[Y] ?? 0) * 11}px`
      + (on && m === 'color' ? `;--k:${(X + Y * 3) % 6}` : '');
    track.append(h('i', { class: cls, style: st, 'data-l': on ? 'ABAC'[(X + Y) % 4] : undefined }));
  }
  g.append(h('div', { class: 'tr-win' }, ty));
  if (m === 'torus') g.classList.add('torus-roll');
  else if (prev === 'torus' && logoRoll && logoRoll.some(v => v)) {
    // back from Torus: from where it had rolled to, into place
    const [rx, ry] = logoRoll;
    track.style.transform = `translateX(${rx}px)`; ty.style.transform = `translateY(${ry}px)`;
    requestAnimationFrame(() => requestAnimationFrame(() => { track.classList.add('snap'); ty.classList.add('snap'); track.style.transform = ''; ty.style.transform = ''; }));
  } else if (prev && prev !== m) g.classList.add('wave');
  logoRoll = null;
  const stamp = m === 'mega' ? h('span', { class: 'logo-mega', 'aria-label': 'Mega' }, 'MEGA')
    : m === 'color' ? h('span', { class: 'logo-mega logo-color', 'aria-label': 'Color' }, 'COLOR',
      // a few drops of colour that run together into the stamp
      ...[[-26, -14], [30, -12], [-20, 16], [26, 14], [0, -22]].map(([x, y], k) => h('i', { class: 'blob', style: `--bx:${x}px;--by:${y}px;--k:${k + 1}`, 'aria-hidden': 'true' })))
    : m === 'torus' ? h('span', { class: 'logo-mega logo-torus', 'aria-label': 'Torus' }, 'TORUS')
    // the clue-variant modes: their name as the stamp, each with an entrance of its own (style.css)
    : VARIANT_OF[m] ? h('span', { class: 'logo-mega logo-v logo-' + m, 'aria-label': modeLabel(m) }, ...[...modeLabel(m).toUpperCase()].map((ch, i) => h('i', { style: `--i:${i}` }, ch))) : null;
  // Color mode: every letter of the name in its own colour
  const name = m === 'color' ? h('div', { class: 'logo-name rainbow' }, ...[...'MomoGram'].map((ch, i) => h('span', { style: `--k:${i % 6}` }, ch))) : h('div', { class: 'logo-name' }, 'MomoGram');
  // a tap on the logo opens the ring of modes around it
  const btn: HTMLElement = h('button', { class: 'logo ' + m, title: t('modePick'), 'aria-label': t('modePick'), onClick: () => modeRing(btn, curMode(), switchTo) }, g, h('div', {},
    // "MEGA" / "COLOR" is a stamp over the name: the logo keeps its size and place in every mode
    h('div', { class: 'logo-text' },
      stamp,
      name,
      // each mode its own line under the name
      h('div', { class: 'tagline' }, t(m === 'normal' ? 'tagline' : 'tagline_' + m)))));
  // a line too long for its three rows gets smaller (the logo never moves when the mode changes)
  requestAnimationFrame(() => {
    const tl = btn.querySelector<HTMLElement>('.tagline');
    if (!tl) return;
    let fs = parseFloat(getComputedStyle(tl).fontSize);
    while (tl.scrollHeight > tl.clientHeight + 1 && fs > 9) { fs -= 0.5; tl.style.fontSize = fs + 'px'; }
  });
  return btn;
}

/** points for puzzles solved before points existed (from their medal and times); a little at a time */
// ---------------------------------------------------------------- updates
// The home screen looks for a newer MomoGram (at most every ten minutes, and when the app comes back to the
// front). The web version (also installed on the home screen) reloads into it with one tap; the Android and
// desktop apps carry their files inside, so they link to the download.
let newVersion: string | null = null, lastCheck = 0;
const RELEASES = 'https://github.com/Emil007/MomoGram/releases/latest';
// ---- links (web): the address bar names the screen (#/options, #/packs, #/check, #/game/<pack>,
// #/puzzle/<pack>/<level>/<puzzle>); a link opens it. Back is main.ts's: one screen back inside MomoGram
let routing = false;
export function setRoute(r: string) {
  if (routing || !isWeb()) return;
  const want = r ? '#/' + r : '';
  if (location.hash === want) return;
  // the address only: no new history entry. The history has one guard entry (main.ts) that turns the browser's
  // and Android's back into one step back inside MomoGram; entries per screen made the two fight, and two
  // backs emptied the history and closed the installed web app
  history.replaceState(history.state, '', want || location.pathname + location.search);
  (window as any).__momoHref = location.href; // main.ts puts it back after a back
}
async function openRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').map(x => { try { return decodeURIComponent(x); } catch { return x; } });
  routing = true;
  try {
    // (a small game is part of this mode's mix: the link opens the mix)
    const find = (id: string) => allPacks().find(p => p.id === id) ?? allPacks().find(p => p.levels.some(l => l.puzzles.some(z => z.origin?.startsWith(id + '/'))));
    // a puzzle's link says its mode (its id's "@torus"…): the app switches to it, whatever mode it was in
    if (parts[0] === 'puzzle' && parts[3] && modeOf(parts[3]) !== curMode()) playIn(modeOf(parts[3]));
    if (parts[0] === 'options') optionsScreen();
    else if (parts[0] === 'packs') packsScreen();
    else if (parts[0] === 'check') galleryScreen();
    else if (parts[0] === 'scores') scoresScreen();
    else if (parts[0] === 'player' && parts[1]) playerScreen(parts[1], ((ALL_MODES as readonly string[]).includes(parts[2]) ? parts[2] : curMode()) as Mode, parts[1] === (Sync.account()?.name ?? activeProfile().name));
    else if (parts[0] === 'game' && find(parts[1])) { const p = find(parts[1])!; await loadExtras(p); packLevels(p); }
    else if (parts[0] === 'puzzle' && find(parts[1])) {
      const p = find(parts[1])!;
      // by its folder, else anywhere in the game (folders of a mode are put together by size: see regroup)
      const lv = p.levels.find(l => l.id === parts[2] && l.puzzles.some(z => z.id === parts[3])) ?? p.levels.find(l => l.puzzles.some(z => z.id === parts[3]));
      const i = lv ? lv.puzzles.findIndex(z => z.id === parts[3]) : -1;
      await loadExtras(p);
      // a locked folder stays locked from a link too
      if (lv && i >= 0 && levelUnlocked(p, lv)) puzzleStart(p, lv, i, () => packLevels(p)); else packLevels(p);
    } else home();
  } finally { routing = false; }
}
const isWeb = () => /^https?:$/.test(location.protocol) && !(window as any).Capacitor?.isNativePlatform?.();
export const newer = (a: string, b: string) => { const x = a.split(/[.-]/).map(Number), y = b.split(/[.-]/).map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
async function checkUpdate(force = false): Promise<void> {
  const mine = (window as any).MOMOGRAM_VERSION as string;
  if (mine === 'dev' || (!force && Date.now() - lastCheck < 600000)) return;
  lastCheck = Date.now();
  try {
    // the web app reads the web build's own number (out as soon as the web build is deployed); the desktop and
    // Android apps version.json, which waits until their downloads are in the release
    const url = isWeb() ? 'web-version.json' : 'https://emil007.github.io/MomoGram/version.json';
    let r = await fetch(url + '?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok && isWeb()) r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
    const v = (await r.json())?.version;
    if (typeof v === 'string' && newer(v, mine)) newVersion = v;
  } catch { /* offline */ }
}
function showUpdate(slot: HTMLElement) {
  const draw = () => {
    slot.replaceChildren();
    if (!newVersion) return;
    slot.append(h('button', { class: 'btn update-banner', onClick: async () => {
      if (!isWeb()) { window.open(RELEASES, '_blank'); return; }
      // the browser may still have the old files in its cache (GitHub Pages lets it keep them for 10 minutes):
      // fetch them fresh first, so the reload gets the new ones, then let the new service worker take over
      const b = document.querySelector<HTMLButtonElement>('.update-banner');
      if (b) { b.disabled = true; b.querySelector('small')!.textContent = '…'; }
      try { await Promise.all(['./', 'index.html', 'app.js', 'app.css', 'worklet.js', 'torus.js', 'version.json', 'web-version.json'].map(u => fetch(u, { cache: 'reload' }).catch(() => null))); } catch { /* reload anyway */ }
      try {
        const sw = navigator.serviceWorker, reg = await sw?.getRegistration();
        if (reg) {
          const changed = new Promise<void>(res => { sw.addEventListener('controllerchange', () => res(), { once: true }); setTimeout(res, 4000); });
          await reg.update();
          if (reg.installing || reg.waiting) await changed;
        }
      } catch { /* reload anyway */ }
      location.reload();
    } }, h('b', {}, '⬆ ' + t('updateReady', { v: newVersion })), h('small', {}, isWeb() ? t('updateTap') : t('updateDownload'))));
  };
  draw();
  checkUpdate().then(() => { if (slot.isConnected) draw(); });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const slot = document.querySelector<HTMLElement>('.update-slot');
  if (slot) { lastCheck = 0; showUpdate(slot); }
});

/** home: the key to the high scores (without a server the player's own page), beside it the points and PixELO of the mode
 *  being played (provisional: fewer than 15 rated solves) and how much is solved. "Just for fun": only the last */
function scoreRow(solved: number, total: number): HTMLElement {
  const bar = h('div', { class: 'home-progress' },
    h('div', { class: 'bar-outer' }, h('div', { class: 'bar-inner', style: `width:${total ? (solved / total) * 100 : 0}%` })),
    h('small', {}, t('solvedCount', { a: solved, b: total })));
  if (blind()) return bar;
  const st = localStats(curMode()), prov = st.rated < 15;
  const open = () => { if (Sync.account()) void scoresScreen(); else playerScreen(activeProfile().name, curMode(), true); };
  return h('div', { class: 'score-row' },
    h('button', { class: 'btn score-key', onClick: open }, pix('cup'), h('b', {}, t('scoresShort'))),
    // (a tap on the numbers goes there too)
    h('div', { class: 'score-info', onClick: open },
      h('div', { class: 'score-line' }, h('b', {}, `${st.points.toLocaleString()} ${t('pointsShort')}`),
        h('b', { class: 'elo', title: prov ? t('provisional') : '' }, 'PixELO ' + (st.rated ? st.elo + (prov ? '?' : '') : '–'))),
      bar));
}
/** "just for fun": no PixELO, points, par times or rankings on screen. Only what is shown changes: every solve is
 * still saved, synced and rated as usual, so turning it off shows everything as if it had never been on. */
export const blind = () => !!settings.blind;

function puzzleIndex(): Map<string, PackPuzzle> {
  const find = new Map<string, PackPuzzle>();
  for (const p of [STARTER, ...ctx.packs]) for (const v of [p, megaView(p), colorView(p), torusView(p), ...Object.keys(VARIANT_OF).map(m => variantView(p, m as Mode))]) for (const l of v.levels) for (const z of l.puzzles) find.set(p.id + '/' + z.id, z);
  return find;
}

/** progress for list/UI: daily puzzles link to the original game's progress (no second score) */
/** the ranking of a puzzle: a daily puzzle's is its original's (that is where its solves are counted) */
function fastestOf(pack: Pack, pz: PackPuzzle) {
  if (!pz.origin) return fastestRow(pack.id, pz.id);
  const i = pz.origin.indexOf('/');
  return fastestRow(pz.origin.slice(0, i), pz.origin.slice(i + 1));
}
function progressOf(pack: Pack, pz: PackPuzzle): PuzzleProgress {
  if (pz.origin) {
    const i = pz.origin.indexOf('/');
    return getProgress(pz.origin.slice(0, i), pz.origin.slice(i + 1));
  }
  return getProgress(pack.id, pz.id);
}

/** points and rated solves of an older rating formula, worked out again (for every puzzle whose game is here) */
let rebuilding = false;
async function rebuildRatings() {
  // one at a time (start, imports and syncs all ask for it); the next request finds what is still left
  if (rebuilding) { scheduleRebuild(); return; }
  rebuilding = true;
  try { await rebuildRatingsNow(); } finally { rebuilding = false; }
}
async function rebuildRatingsNow() {
  const ids = new Set([STARTER.id, ...ctx.packs.map(p => p.id)]);
  if (![...ids].some(id => packProgress(id).some(([, pr]) => needsRating(pr)))) return;
  const find = puzzleIndex();
  const updates: Array<{ key: string; rated: NonNullable<PuzzleProgress['rated']>; pts?: number; was: string }> = [];
  // progress keys are packId/puzzleId, with Mega/Colour as puzzleId suffixes (@mega / @color)
  let n = 0;
  for (const id of ids) {
    for (const [pzid, pr] of packProgress(id)) {
      if (!needsRating(pr)) continue;
      const key = id + '/' + pzid;
      const z = find.get(key);
      if (!z) continue; // the puzzle isn't in this pack (any more): its old numbers don't count meanwhile
      const mega = modeOf(pzid);
      const { pr: newPr, par } = puzzleRating(z.rows, mega);
      const rated: NonNullable<PuzzleProgress['rated']> = {};
      for (const [rk, rv] of Object.entries(pr.rated ?? {})) {
        if (!rv) continue;
        const ms = rv.firstMs ?? pr.times?.[rk as Rules] ?? pr.best ?? 0;
        // the solve's own conditions (hints, roulette) where it kept them; solves from before 0.51.1 didn't
        rated[rk as Rules] = { ...rv, pr: newPr, s: perfScore(ms, par, rk as RatedRules, { logic: rv.logic, roulette: rv.spins }), firstMs: ms, v: RATING.version };
      }
      updates.push({ key, rated, pts: pr.medal ? bestPoints(z.rows, mega, pr, par) : pr.pts, was: ratingStamp(pr) });
      if (++n % 40 === 0) await new Promise(r => setTimeout(r, 0));
    }
  }
  applyRatingRebuild(updates);
}

async function backfillPoints() {
  const todo = unpointed();
  if (!todo.length) return;
  const find = puzzleIndex();
  const out: Array<[string, string, number]> = [];
  for (let i = 0; i < todo.length; i++) {
    const [pid, pzid, pr] = todo[i];
    const z = find.get(pid + '/' + pzid);
    if (!z) continue; // a game not on this device: counted once it is
    const mega = modeOf(pzid);
    out.push([pid, pzid, points(z.rows, mega, pr.medal, pr.times?.[RULES_OF[pr.medal ?? 'bronze'] as Rules] ?? pr.best, puzzleRating(z.rows, mega).par)]);
    if (i % 50 === 49) await new Promise(r => setTimeout(r, 0));
  }
  setPoints(out);
}

/** one switch for the whole game: each tap goes on to the next mode (normal → Mega → Colour → Torus → normal) */
export const MODES: Mode[] = ALL_MODES;
/** a mode's name ("Mega MomoGram" …) */
export const modeLabel = (v: Mode) => (v === 'normal' ? t('megaOff') : t(v + 'On'));
/** the end of a puzzle id in a mode ("@mega" …) */
export const modeSuffix = (m: Mode) => (m === 'normal' ? '' : '@' + m);
/** a game as it is played in a mode */
export const viewOf = (p: Pack, m: Mode): Pack => (m === 'mega' ? megaView(p) : m === 'color' ? colorView(p) : m === 'torus' ? torusView(p) : VARIANT_OF[m] ? variantView(p, m) : plainView(p));
function modeIcon(): Element {
  const box = document.createElement('span');
  box.className = 'ms-icon';
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M20 12a8 8 0 0 1-13.7 5.6"/><path d="M4 12a8 8 0 0 1 13.7-5.6"/><path d="M18.5 2.8v4h-4"/><path d="M5.5 21.2v-4h4"/></svg>';
  return box;
}
/** the home-screen mode button: one tap moves straight on to the next mode (the picker is a tap on the logo) */
export function modeSwitchButton(m: Mode, onPick: (next: Mode) => void): HTMLElement {
  const next = () => MODES[(MODES.indexOf(m) + 1) % MODES.length];
  return h('button', { class: 'mode-switch ms-' + m, title: t('modeNext'), 'aria-label': modeLabel(m) + ' · ' + t('modeNext'), onClick: () => onPick(next()) },
    modeIcon(), h('span', { class: 'ms-name' }, modeLabel(m)));
}
/** points and best lists: the mode shown, a tap opens the picker (looks like a choice, not like the home switch) */
export function modePickButton(m: Mode, onPick: (next: Mode) => void, only?: Mode[], title = t('modePick'), done?: Map<Mode, Medal | ''>): HTMLElement {
  const b: HTMLElement = h('button', { class: 'mode-choose ms-' + m, title, 'aria-label': modeLabel(m) + ' · ' + title, 'aria-haspopup': 'dialog',
    onClick: () => modeRing(b, m, onPick, only, title, done) },
    modeArt(m), h('span', { class: 'ms-name' }, modeLabel(m)), h('span', { class: 'mc-caret', 'aria-hidden': 'true' }, '▾'));
  return b;
}
/** a mode's picture for the mode picker: a little board showing what is special about its numbers (48 × 48) */
const MODE_ART: Record<Mode, string> = (() => {
  const cell = (x: number, y: number, on: boolean, s = 9) => `<rect x="${x}" y="${y}" width="${s}" height="${s}" rx="1.5" fill="${on ? '#fff' : 'rgba(255,255,255,.22)'}"/>`;
  const grid = (on: string[], x0 = 13, y0 = 13) => on.map((r, y) => [...r].map((c, x) => cell(x0 + x * 11, y0 + y * 11, c === '#')).join('')).join('');
  const txt = (x: number, y: number, v: string, size = 10, fill = '#fff', extra = '') => `<text x="${x}" y="${y}" font-size="${size}" font-weight="900" fill="${fill}" text-anchor="middle" ${extra}>${v}</text>`;
  return {
    normal: grid(['#.#', '###', '.#.']) + txt(6, 21, '1') + txt(6, 32, '3') + txt(18, 9, '2') + txt(29, 9, '2') + txt(40, 9, '1'),
    mega: grid(['.##', '.##', '#..']) + `<rect x="1" y="12" width="10" height="21" rx="3" fill="none" stroke="#fff" stroke-width="1.6"/>` + txt(6, 26, '4'),
    color: [['#ff5a4e', 0, 0], ['#ffd23a', 1, 0], ['#ffd23a', 2, 0], ['#3ccf6e', 0, 1], ['#4aa3ff', 1, 1], ['#4aa3ff', 2, 1], ['#3ccf6e', 0, 2], ['#ff5a4e', 2, 2]].map(([c, x, y]) => `<rect x="${7 + +x * 12}" y="${7 + +y * 12}" width="10" height="10" rx="2" fill="${c}"/>`).join(''),
    torus: grid(['#..', '...', '#..'], 9, 9) + `<path d="M40 14a14 14 0 1 1-6-6" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M33 3l2 6-6 1" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`,
    sigma: txt(24, 25, 'Σ', 22) + `<circle cx="13" cy="37" r="7" fill="none" stroke="#fff" stroke-width="1.8"/>` + txt(13, 41, '4', 9) + `<rect x="28" y="30" width="14" height="14" rx="2" fill="none" stroke="#fff" stroke-width="1.8"/>` + txt(35, 41, '6', 9),
    shuffle: txt(9, 16, '3') + txt(24, 16, '1') + txt(39, 16, '2') + `<path d="M9 22c0 10 30 6 30 16M39 22c0 10-30 6-30 16" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><path d="M35 35l4 4 4-4M5 35l4 4 4-4" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
    zebra: `<rect x="3" y="18" width="12" height="12" rx="2" fill="#fff"/><rect x="18" y="17" width="12" height="14" rx="3" fill="#ffd21a"/>` + txt(24, 28, '2', 10, '#1b1b1b') + `<rect x="33" y="18" width="12" height="12" rx="2" fill="#fff"/>`,
    joker: `<rect x="12" y="6" width="24" height="36" rx="4" fill="#fff" transform="rotate(-8 24 24)"/>` + txt(24, 32, '?', 22, '#c22e1d', 'transform="rotate(-8 24 24)"'),
    duo: grid(['##.', '.##'], 17, 13) + `<rect x="1" y="11" width="13" height="23" rx="4" fill="none" stroke="#fff" stroke-width="1.6"/>` + txt(7.5, 21, '2', 8) + txt(7.5, 30, '2', 8),
    enigma: `<rect x="5" y="9" width="17" height="17" rx="3" fill="rgba(255,255,255,.15)" stroke="#ffd76a" stroke-width="1.6"/><rect x="26" y="9" width="17" height="17" rx="3" fill="rgba(255,255,255,.15)" stroke="#ffd76a" stroke-width="1.6"/>` + txt(13.5, 22, 'A', 12, '#ffd76a') + txt(34.5, 22, 'B', 12, '#ffd76a') + txt(24, 42, 'A = ?', 9, '#fff'),
  };
})();
export const modeArt = (m: Mode) => { const s = document.createElement('span'); s.className = 'mode-art'; s.setAttribute('aria-hidden', 'true'); s.innerHTML = `<svg viewBox="0 0 48 48" width="48" height="48" font-family="Nunito, system-ui, sans-serif">${MODE_ART[m]}</svg>`; return s; };
/**
 * The mode picker (a tap on the logo or a mode switch): a sheet with a card per mode – its picture, name and what it
 * is about. The cards come out of where it was opened.
 */
/** the mode picker, always all ten in their places; `only`: the others are greyed out (a puzzle's start screen:
 *  the modes the puzzle is in); `done`: the modes that puzzle is solved in, with their medal (ticked) */
export function modeRing(anchor: HTMLElement, cur: Mode, onPick: (m: Mode) => void, only?: Mode[], title = t('modePick'), done?: Map<Mode, Medal | ''>) {
  const shown = MODES;
  const off = (m: Mode) => !!only && !only.includes(m);
  const r = anchor.getBoundingClientRect();
  let closed = false;
  const close = () => { if (closed) return; closed = true; wrap.classList.remove('in'); wrap.classList.add('out'); Gamepads.popModal(sheet); setTimeout(() => wrap.remove(), 220); removeEventListener('keydown', key, true); };
  const pick = (m: Mode) => { close(); if (m !== cur) setTimeout(() => onPick(m), 120); };
  let n = 0;
  const solvedIn = new Map(MODES.map(m => [m, localStats(m).solved] as const));
  const card = (m: Mode) => h('button', { class: 'mp-card ms-' + m + (m === cur ? ' cur' : '') + (off(m) ? ' off' : ''), style: `--i:${n++}`, 'aria-pressed': String(m === cur),
    disabled: off(m) ? true : undefined, title: off(m) ? t('modeNotHere') : undefined,
    onClick: (e: Event) => { e.stopPropagation(); if (!off(m)) pick(m); } },
    modeArt(m), h('span', { class: 'mp-text' }, h('b', {}, modeLabel(m)), h('small', {}, t(m + 'Short'))), done ? (done.has(m) ? h('span', { class: 'mp-done', title: t('solvedTab') }, done.get(m) ? medalEl(done.get(m) as Medal) : null, '✓') : null)
      : m === cur ? h('span', { class: 'mp-cur', 'aria-hidden': 'true' }, '✓') : null,
    // never solved in it: new; the mode of the week: its bonus
    m === weekMode() ? h('span', { class: 'mp-week', title: t('weekModeHelp') }, '+' + Math.round(WEEK_BONUS * 100) + ' %') : !done && m !== 'normal' && !solvedIn.get(m) ? h('span', { class: 'mp-new' }, t('modeNew')) : null);
  const sheet = h('div', { class: 'mp-sheet', role: 'dialog', 'aria-label': title, onClick: (e: Event) => e.stopPropagation(),
    style: `--ox:${r.left + r.width / 2}px;--oy:${r.top + r.height / 2}px` },
    h('div', { class: 'mp-head' }, h('h2', {}, title), done && only && only.length > 1 ? modesChip(done.size, only.length) : null, h('button', { class: 'btn ghost mp-close', 'aria-label': t('back'), onClick: close }, '✕')),
    h('div', { class: 'mp-grid' }, ...shown.map(card)));
  const wrap = h('div', { class: 'mode-pick', onClick: close }, sheet);
  const cards = [...sheet.querySelectorAll<HTMLElement>('.mp-card:not(.off)')];
  const key = (e: KeyboardEvent) => {
    // (handled here only: the keys don't go on to the screen under the sheet)
    if (e.key === 'Escape' || e.key === 'Backspace') { e.preventDefault(); e.stopPropagation(); close(); return; }
    // (by the grid's places: greyed-out cards are stepped over in the same direction)
    const all = [...sheet.querySelectorAll<HTMLElement>('.mp-card')];
    const at = all.indexOf(document.activeElement as HTMLElement), cols = innerWidth >= 700 ? 5 : 2;
    const go = (d: number) => {
      e.preventDefault(); e.stopPropagation();
      for (let j = at + d; j >= 0 && j < all.length; j += d) if (!all[j].classList.contains('off')) { all[j].focus(); return; }
    };
    if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowDown') go(cols); if (e.key === 'ArrowUp') go(-cols);
  };
  addEventListener('keydown', key, true);
  (wrap as any).dismiss = close;
  document.body.append(wrap);
  // a window for the gamepad too: the d-pad stays on the cards, B closes it, the focus goes back after
  Gamepads.pushModal(sheet);
  requestAnimationFrame(() => requestAnimationFrame(() => { wrap.classList.add('in'); (cards.find(c => c.classList.contains('cur')) ?? cards[0])?.focus({ preventScroll: true }); }));
}
let switching = false;
/** the home screen's switch to another mode (the logo's ring and the mode button both come here) */
function switchTo(next: Mode) {
  if (switching || next === curMode()) return;
  switching = true;
  if (curMode() === 'torus') takeLogoRoll();
  const btn = document.querySelector('.home .mode-switch');
  if (btn) { const shown = modeSwitchButton(next, () => {}); shown.classList.add('busy'); btn.replaceWith(shown); }
  // two frames: the new button is on screen before the work starts
  requestAnimationFrame(() => requestAnimationFrame(() => {
    try { setMode(next); home(); } finally { switching = false; }
    if (next === 'torus') enterTorus(); else if (next !== 'normal') offerTutorial(next);
  }));
}
function megaSwitch(): HTMLElement { return modeSwitchButton(curMode(), switchTo); }

// ---------------------------------------------------------------- home: the game library

/** solved/total per pack for the current mode — rebuilt only when progress or packs change */
const packCounts = new Map<string, [number, number]>();
const megaFlagCache = new Map<string, boolean>();
const countKey = (packId: string) => `${packId}|${curMode()}|${settings.megaMark ?? 'mark'}`;

/** drop cached solved totals (one pack, or every pack when `packId` is null/omitted) */
export function invalidatePackCount(packId?: string | null) {
  if (packId == null || packId === '') { packCounts.clear(); megaFlagCache.clear(); return; }
  const pre = packId + '|';
  for (const k of [...packCounts.keys()]) if (k.startsWith(pre)) packCounts.delete(k);
  megaFlagCache.delete(packId);
}

/** whether any puzzle in this pack is the game's own Mega version (cached; same pack id across mode views) */
export function packHasGameMega(pack: Pack): boolean {
  let v = megaFlagCache.get(pack.id);
  if (v === undefined) {
    v = pack.levels.some(l => l.puzzles.some(z => z.mega));
    megaFlagCache.set(pack.id, v);
  }
  return v;
}

export function countPack(pack: Pack): [number, number] {
  const k = countKey(pack.id);
  const hit = packCounts.get(k);
  if (hit) return hit;
  let a = 0, b = 0;
  for (const l of pack.levels) for (const p of l.puzzles) { b++; if (progressOf(pack, p).cleared) a++; }
  const v: [number, number] = [a, b];
  packCounts.set(k, v);
  return v;
}

/** known-puzzle index for stats: built once per pack list, not on every puzzleCounts call */
let knownPuzzleMap: Map<string, Set<string>> = new Map();
function refreshKnownPuzzles() {
  const m = new Map<string, Set<string>>();
  for (const p of [STARTER, ...ctx.packs]) m.set(p.id, new Set(p.levels.flatMap(l => l.puzzles.map(z => z.id.replace(MODE_SUFFIX_RE, '')))));
  knownPuzzleMap = m;
  setKnownPuzzles(() => knownPuzzleMap);
}
/** pack list changed (import, delete, editor): drop counts and rebuild the known-puzzle index */
/** the pack objects the cached extras (animations, pictures) were loaded for */
const extrasFor = new Map<string, Pack>();
/** Torus mode: which puzzles a game has in it is worked out when the game is imported (game/torus-check.ts);
 *  games imported before come with it when they are updated from the server */
function enterTorus() { offerTutorial('torus'); }

/**
 * The games of a mode that keeps only some puzzles (Torus and the clue-variant modes). A game with fewer than ten
 * puzzles in the mode that stands alone in the library (no other game of its folder, by the library's grouping, has
 * puzzles in it) goes into one mix ("Torus mix", "Sigma mix", …), where each such game is a level; in a folder it
 * stays there. A game whose levels in the mode hold fewer than three puzzles on average is shown as one list.
 */
const MIX_MIN = 10;
function modePacks(ps: Pack[], m: Mode): Pack[] {
  const views = ps.map(p => ({ p, v: flatTorus(viewOf(p, m)) })).filter(x => x.v.levels.length);
  const perFolder = new Map<string, number>();
  for (const { p } of views) { const k = libGroupKey(p); if (k) perFolder.set(k, (perFolder.get(k) ?? 0) + 1); }
  const out: Pack[] = [], mix: PackLevel[] = [];
  for (const { p, v } of views) {
    const n = v.levels.reduce((a, l) => a + l.puzzles.length, 0), k = libGroupKey(p);
    if (p.id === STARTER.id || n >= MIX_MIN || (k && (perFolder.get(k) ?? 0) > 1)) { out.push(v); continue; }
    mix.push({ id: 'mix-' + p.id, title: p.title, rules: v.levels[0].rules, puzzles: v.levels.flatMap(l => l.puzzles.map(z => ({
      // played under its own game: progress, scores and the picture stay there
      ...z, id: p.id + ':' + z.id, origin: z.origin ?? p.id + '/' + z.id, from: pickAny(p.title, packLang()) }))) });
  }
  if (mix.length) {
    const name = (l: Lang) => (m === 'torus' ? ({ en: 'Torus mix', de: 'Torus-Mix', fr: 'Mix Torus', it: 'Mix Torus', es: 'Mezcla Torus', ja: 'トーラス・ミックス' } as Record<string, string>)[l] ?? 'Torus mix'
      : tFor(l, 'modeMix', { mode: tFor(l, m + 'On') }));
    out.push({ format: 'momogram-pack', version: 1, id: m + '-mix', title: Object.fromEntries((['en', 'de', 'fr', 'it', 'es', 'ja'] as Lang[]).map(l => [l, name(l)])),
      source: { game: 'MomoGram', platform: 'MomoGram' }, levels: mix } as Pack);
  }
  return out;
}
/** a game's Torus levels as one list when they hold fewer than three puzzles on average */
const flatViews = new WeakMap<Pack, Pack>();
function flatTorus(v: Pack): Pack {
  if (v.levels.length < 2) return v;
  const n = v.levels.reduce((a, l) => a + l.puzzles.length, 0);
  if (n / v.levels.length >= 3) return v;
  let f = flatViews.get(v);
  if (!f) {
    f = { ...v, levels: [{ ...v.levels[0], id: v.levels[0].id, title: v.title, puzzles: v.levels.flatMap(l => l.puzzles) }] };
    flatViews.set(v, f); originals.set(f, originals.get(v) ?? v);
  }
  return f;
}
export function packsChanged() {
  // an updated or removed pack: its cached solved-picture animations are of the old version, load them again
  const now = new Map(ctx.packs.map(p => [p.id, p]));
  for (const id of [...ctx.pcks.keys()]) if (extrasFor.get(id) !== now.get(id)) { ctx.pcks.delete(id); extrasFor.delete(id); }
  invalidatePackCount();
  refreshKnownPuzzles();
  // a game that came (back) brings the puzzles whose numbers are still of an older rating formula
  scheduleRebuild();
}
let rebuildTimer: ReturnType<typeof setTimeout> | undefined;
/** rated solves and points of an older formula (from a game just imported, or another device's save): soon redone */
function scheduleRebuild() {
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => { void rebuildRatings(); }, 1500);
}

/** the pack played last (its menu music plays on the home screen) */
export function home() {
  knowToday();
  // back from the daily mix (its puzzles switch the mode): the mode the player was in
  if (playMode) { playMode = null; invalidatePackCount(); }
  setRoute('');
  themeRoot(null);
  // whatever plays keeps playing; only a silent start picks a random track from all games
  if (!Snd.current()) menuMusic(null, true);
  void hashTracks();
  dailyToGames();
  const q = getQuickSave(curMode());
  const qPack = q ? quickTarget(q)?.pack : null;
  const packs = allPacks();
  let solved = 0, total = 0;
  for (const p of packs) { const [a, b] = countPack(p); solved += a; total += b; }

  const top = h('section', { class: 'home-top' },
    h('div', { class: 'chips' },
      megaSwitch(),
      h('span', { class: 'gap' }),
      updateDot(gearKey())),
    logo(),
    scoreRow(solved, total));

  const quick = h('div', { class: 'menu quick' },
    qPack ? h('button', { class: 'btn primary big go-on', onClick: () => resumeQuick() }, icon('play'), h('span', { class: 'go-text' }, h('b', {}, t('continue')), h('small', {}, quickLine(q!)))) : null,
    h('button', { class: 'btn big mode daily', onClick: () => daily() }, h('b', {}, t('daily')), dailyBonusChip()),
    h('button', { class: 'btn big mode random', onClick: () => randomPuzzle() }, h('b', {}, t('random'))),
    h('button', { class: 'btn big mode practice', onClick: () => practiceScreen() }, h('b', {}, t('practice'))));

  const lib = h('div', { class: 'library' });
  renderLibrary(lib, null, packs);
  const arrange = h('button', { class: 'btn ghost more-btn', 'aria-label': t('arrange'), title: t('arrange'), onClick: () => libraryMenu(home) }, '⋮');
  const pager = h('span', { class: 'lib-pager' });
  const upd = h('div', { class: 'update-slot' });
  showUpdate(upd);
  screen(h('div', { class: 'home' }, upd, top, quick,
    h('div', { class: 'section-row' }, h('h2', { class: 'section-title' }, t('library')), pager, arrange), lib,
    nowPlaying()));
  pageLibrary(lib, pager);
  showNews();
  if (!newsOpen) setTimeout(askRecording, 800);
}

/** the paused puzzle in one line: which one, its size and the time so far */
function quickLine(q: QuickSave): string {
  const tg = quickTarget(q);
  if (!tg) return '';
  const z = tg.lv.puzzles[tg.i], st = q.state as any;
  const game = pickAny(tg.pack.title, packLang());
  return `${t('puzzleNo')} ${tg.i + 1} · ${z.width}×${z.height} · ${formatTime((st?.elapsedMs ?? 0) + (st?.penaltyMs ?? 0))} · ${game}`;
}

/**
 * The play recordings (game/recorder.ts): every player connected to a server is asked once whether to help, unless
 * they turned them on already. On the home screen when nothing else is open, and right after logging in.
 */
let recordAsking = false;
function askRecording() {
  if (recordAsking || !Sync.account() || settings.telemetry || settings.telemetryAsked || document.querySelector('.modal')) return;
  recordAsking = true;
  settings.telemetryAsked = true; saveSettings();
  void choose('🎯 ' + t('recordOpt'), [
    [t('recordYes'), () => { settings.telemetry = true; saveSettings(); void message(t('recordThanks')); }],
    [t('recordNo'), () => {}],
  ], t('recordHelp')).finally(() => { recordAsking = false; });
}

/** what's new after an update: once per player (the setting is synced), newest first, at most the last three */
let newsOpen = false;
function showNews() {
  if (newsOpen) return;
  const mine = (window as any).MOMOGRAM_VERSION as string;
  const news = unseenNews(settings.newsSeen, newer).filter(n => mine === 'dev' || !newer(n.v, mine));
  if (!news.length) return;
  const mark = () => { settings.newsSeen = news[0].v; saveSettings(); };
  // a new player has nothing to compare with: no message, only remembered
  if (!settings.newsSeen && !localStats('normal').solved && !localStats('mega').solved && !localStats('color').solved && !localStats('torus').solved) { mark(); return; }
  newsOpen = true;
  panel((box, close) => {
    const l = lang();
    box.classList.add('news');
    // the text scrolls (from its start), the buttons stay at the bottom, so OK is always at hand
    const body = h('div', { class: 'news-body' }), foot = h('div', { class: 'news-foot' });
    box.append(body, foot);
    // the new one first, then the earlier ones (the last three updates), all open, one below the other
    const shown = NEWS.filter(n => mine === 'dev' || !newer(n.v, mine));
    body.append(h('h3', {}, '✨ ' + t('newsTitle', { v: news[0].v })),
      h('ul', {}, ...newsText(news[0], l).map(x => h('li', {}, x))),
      ...shown.filter(n => n !== news[0]).map(n => h('div', { class: 'news-old' }, h('h4', {}, n.v), h('ul', {}, ...newsText(n, l).map(x => h('li', {}, x))))));
    // the message can carry one button (news.ts action): turning on the play recordings, for players logged in
    if (news.some(n => n.action === 'record') && Sync.account() && !settings.telemetry) {
      const b = h('button', { class: 'btn', onClick: () => { settings.telemetry = true; saveSettings(); b.replaceWith(h('p', { class: 'fine news-thanks' }, '💙 ' + t('recordThanks'))); } }, '🎯 ' + t('recordYes'));
      foot.append(b);
    }
    if (news[0].action === 'torus' && curMode() !== 'torus') foot.append(h('button', { class: 'btn', onClick: () => { mark(); newsOpen = false; close(); setMode('torus'); home(); enterTorus(); } }, '↻ ' + t('torusTry')));
    foot.append(h('button', { class: 'btn primary', onClick: () => { mark(); newsOpen = false; close(); } }, t('ok')));
    requestAnimationFrame(() => { body.scrollTop = 0; });
    return () => { mark(); newsOpen = false; };
  });
}

let lastColors: ThemeColors | null = null;
export function themeRoot(c: ThemeColors | null) { lastColors = c; applyThemeCss(root(), c); }

// ---------------------------------------------------------------- dark mode (menus only; boards keep their look)
const darkMq = window.matchMedia?.('(prefers-color-scheme: dark)');
export function applyLook() {
  const look = settings.look ?? 'auto';
  const dark = look === 'dark' || (look === 'auto' && !!darkMq?.matches);
  if (document.body.classList.contains('dark') === dark) return;
  document.body.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#121820' : '#2f5d93');
  // a game's own screen colours are light: in dark mode only its accent colour stays
  applyThemeCss(root(), lastColors);
}
darkMq?.addEventListener?.('change', () => applyLook());

/** Mega mode: a small glowing dot on games (and folders) whose Mega puzzles come from the game itself */
// ---------------------------------------------------------------- a game: modes → levels → puzzles

export async function openPack(pack: Pack, back: () => void) {
  await loadExtras(pack);
  packLevels(pack, back);
}

function packLevels(pack: Pack, back: () => void = home) {
  setRoute('game/' + encodeURIComponent(pack.id));
  usePack(pack, 'menu');
  if (pack.levels.length === 1) return puzzleList(pack, pack.levels[0], back);
  const groups = [...new Set(pack.levels.map(l => l.group ?? ''))];
  if (groups.length === 1) return groupLevels(pack, groups[0], back, back);
  const self = () => packLevels(pack, back);
  const list = h('div', { class: 'levels' });
  // levels outside any folder stand on their own between the folders (in the game's order)
  for (const g of groups) {
    if (!g) { for (const lv of pack.levels.filter(l => !l.group)) list.append(levelButton(pack, lv, self)); continue; }
    const lvs = pack.levels.filter(l => (l.group ?? '') === g);
    // a folder with few numbered levels opens on the level to go on with (the others are tabs there); more get a list
    const tabs = lvs.length <= 6 && lvs.every(l => levelTab(l).length <= 3);
    const open = () => lvs.length === 1 || tabs
      ? puzzleList(pack, lvs.find(l => l.puzzles.some(z => lastPlayed === `${pack.id}/${l.id}/${z.id}`)) ?? lvs.find(l => levelUnlocked(pack, l) && l.puzzles.some(z => !progressOf(pack, z).cleared)) ?? lvs[0], self)
      : groupLevels(pack, g, self, back);
    list.append(h('button', { class: 'btn level mode-' + g, onClick: open }, h('b', {}, groupTitle(pack, g), megaOrbLevels(lvs)), h('small', {}, progressText(pack, lvs))));
  }
  screen(header(pickAny(pack.title, packLang()), back, packMenu(pack, self)), packInfo(pack), list);
}

function packInfo(pack: Pack): HTMLElement {
  const s = pack.source;
  return h('p', { class: 'pack-info' }, [...new Set([s.game !== pickAny(pack.title, 'en') ? s.game : '', s.platform, s.region, s.developer, s.year].filter(Boolean))].join(' · '));
}

function packMenu(pack: Pack, rerender: () => void): HTMLElement | null {
  // the daily and the mixes hold other games' puzzles (their progress is those games'): nothing of their own to reset
  if (pack.levels.some(l => l.puzzles.some(z => z.origin))) return null;
  // a game's list is one mode's: only this mode's progress of it is reset
  const mode = curMode();
  return moreButton(pickAny(pack.title, packLang()), [[t('resetProgress'), async () => {
    if (await confirmBox(t('confirmResetMode', { mode: modeLabel(mode) }), t('resetProgress'), true)) { resetProgress(pack.id.replace(MODE_SUFFIX_RE, ''), mode); rerender(); }
  }]]);
}

function groupTitle(pack: Pack, g: string) {
  const lv = pack.levels.find(l => (l.group ?? '') === g);
  return lv?.groupTitle ? pickAny(lv.groupTitle, packLang()) : g ? g[0].toUpperCase() + g.slice(1) : pickAny(pack.title, packLang());
}

function levelButton(pack: Pack, lv: PackLevel, self: () => void): HTMLElement {
    const open = levelUnlocked(pack, lv);
    const done = lv.puzzles.filter(p => progressOf(pack, p).cleared).length;
    const sizes = [...new Set(lv.puzzles.map(p => `${p.width}×${p.height}`))];
    const sz = sizes.length === 1 ? sizes[0] : `${sizes[0]}–${sizes[sizes.length - 1]}`;
    const hint = lv.extra ? t('extraHint') : t('unlockHint', { n: lv.unlockAfter ?? 0 });
    return h('button', {
      class: 'btn level' + (open ? '' : ' locked') + (done === lv.puzzles.length ? ' complete' : ''),
      disabled: open ? undefined : true, title: open ? '' : hint,
      onClick: () => puzzleList(pack, lv, self),
    }, h('b', {}, pickAny(lv.title, packLang()), pack.id === 'daily' ? null : megaOrbLevels([lv])), h('small', {}, open ? `${sz} · ${done}/${lv.puzzles.length}` : '🔒 ' + hint));
}

function groupLevels(pack: Pack, g: string, back: () => void, packBack: () => void) {
  setRoute('game/' + encodeURIComponent(pack.id));
  usePack(pack, 'menu');
  const self = () => groupLevels(pack, g, back, packBack);
  const levels = pack.levels.filter(l => (l.group ?? '') === g);
  const title = g ? `${pickAny(pack.title, packLang())} · ${groupTitle(pack, g)}` : pickAny(pack.title, packLang());
  if (pack.id === 'daily') {
    screen(header(title, back, Sync.account() ? h('button', { class: 'btn ghost cal-btn', 'aria-label': t('dailyCalendar'), title: t('dailyCalendar'), onClick: dailyCalendar }, '📅') : null),
      dailyPage(pack, levels, lv => puzzleList(pack, lv, self)));
    return;
  }
  const list = h('div', { class: 'levels' });
  for (const lv of levels) list.append(levelButton(pack, lv, self));
  screen(header(title, back, back === packBack ? packMenu(pack, self) : null), list);
}

/** a level's short name on its tab: "Mini 3" → 3 */
const levelTab = (l: PackLevel) => pickAny(l.title, packLang()).replace(/^\D+\s(?=\d)/, '').replace(/^.*Extra$/, 'EX');
/** the puzzle played last (pack/level/puzzle): its list shows it where it was, not from the top */
let lastPlayed = '';
function puzzleList(pack: Pack, lv: PackLevel, back: () => void, at?: number) {
  setRoute('game/' + encodeURIComponent(pack.id)); // also when coming back from a puzzle
  usePack(pack, 'menu');
  const grid = h('div', { class: 'puzzles' });
  const pck = pckOf(pack);
  // one line above the puzzles: the level (size, how many are solved), or the puzzle under the pointer or the focus
  const info = h('p', { class: 'list-line' });
  const showLevel = () => {
    const done = lv.puzzles.filter(p => progressOf(pack, p).cleared).length;
    const sizes = [...new Set(lv.puzzles.map(p => `${p.width}×${p.height}`))];
    info.replaceChildren(h('span', {}, sizes.length === 1 ? sizes[0] : `${sizes[0]} – ${sizes[sizes.length - 1]}`, megaLevelBadge(lv)), h('span', {}, t('nOfSolved', { a: done, b: lv.puzzles.length })));
  };
  const showPuzzle = (p: PackPuzzle, i: number) => {
    const pr = progressOf(pack, p);
    const name = pr.cleared ? pickText(p.name, packLang()) : '';
    info.replaceChildren(h('span', {}, `${t('puzzleNo')} ${i + 1}` + (name ? ` · ${name}` : '')),
      h('span', {}, `${p.width}×${p.height}` + (pr.best !== undefined ? ` · ${formatTime(pr.best)}` : '')));
  };
  showLevel();
  // today's daily: its tiles show the original game's progress (a puzzle solved long ago looks solved), so a
  // puzzle solved today (bonus taken) gets a ✓, one solved before whose bonus is still to get a "+½"
  const dm = pack.id === 'daily' ? lv.id.match(/^daily-(\d{4})(\d{2})(\d{2})-/) : null;
  const day = dm ? `${dm[1]}-${dm[2]}-${dm[3]}` : '';
  const todays = !!day && day === dayKey(new Date());
  const bonus = todays ? bonusLog() : {};
  // a long level comes in pages of 50 (nothing to scroll on a phone): the page of the puzzle played last, else of the
  // next one to solve
  const open = lv.puzzles.findIndex(p => !progressOf(pack, p).cleared);
  const PAGE = 50, pages = lv.puzzles.length > PAGE + 10 ? Math.ceil(lv.puzzles.length / PAGE) : 1;
  const was = lv.puzzles.findIndex(p => lastPlayed === `${pack.id}/${lv.id}/${p.id}`);
  const page = pages === 1 ? 0 : Math.min(pages - 1, at ?? Math.floor(Math.max(0, was >= 0 ? was : open) / PAGE));
  const todo = open >= 0 ? (was >= 0 ? lv.puzzles.findIndex((p, k) => k >= was && !progressOf(pack, p).cleared) : -1) : -1;
  const next = todo >= 0 ? todo : open;
  lv.puzzles.forEach((p, i) => {
    if (pages > 1 && Math.floor(i / PAGE) !== page) return;
    const pr = progressOf(pack, p);
    const tile = h('button', { class: 'btn puzzle' + (pr.cleared ? ' cleared' : '') + (i === next ? ' next-up' : ''), onClick: () => puzzleStart(pack, lv, i, () => puzzleList(pack, lv, back)),
      onMouseenter: () => showPuzzle(p, i), onFocus: () => showPuzzle(p, i), onMouseleave: () => showLevel(),
      'aria-label': `${t('puzzleNo')} ${i + 1}` });
    if (pr.cleared) tile.append(thumbnail(p, pck, 64, pack.id));
    else tile.append(h('span', { class: 'qmark' }, String(i + 1)));
    tile.append(h('small', {}, pr.cleared ? (pickText(p.name, packLang()) || `${p.width}×${p.height}`) : `${p.width}×${p.height}`));
    if (pr.best !== undefined) tile.append(h('em', {}, formatTime(pr.best)));
    if (p.exclusive) tile.append(h('span', { class: 'excl', title: t('exclusive', { r: p.exclusive }) }, p.exclusive));
    // a mixed puzzle of a clue-variant mode: some lines show their plain numbers (or letters are given)
    if (isMixed(p)) tile.append(h('span', { class: 'mixed-mark', title: t('mixedHelp') }, '½'));
    if (getBoard(pack.id, lv.id, p.id)) tile.append(h('span', { class: 'inprogress', title: t('continue') }, '✎'));
    if (pr.medal) tile.append(medalEl(pr.medal));
    else if (pr.underLimit) tile.append(h('span', { class: 'star', title: '< 60:00' }, '★'));
    // (a mix puzzle: the mode it is played in)
    if (pack.id === 'daily') { const a = tinyArt(modeOf(p.id)); a.classList.add('tile-mode'); a.title = modeLabel(modeOf(p.id)); tile.append(a); }
    if (todays && p.origin && dailyServed(p.id)) {
      if (bonus[`${day}|${p.origin}`]) { tile.classList.add('today'); tile.append(h('span', { class: 'today-mark', title: t('dailyDoneToday') }, '✓')); }
      else if (pr.cleared) tile.append(h('span', { class: 'bonus-mark', title: t('dailyBonusOpen') }, '+½'));
    }
    grid.append(tile);
    if (lastPlayed === `${pack.id}/${lv.id}/${p.id}`) requestAnimationFrame(() => { tile.scrollIntoView({ block: 'center' }); tile.focus({ preventScroll: true }); });
  });
  // level tabs for quick switching within the same mode
  const sib = lv.group ? pack.levels.filter(l => l.group === lv.group) : [];
  const tabs = sib.length > 1 ? h('div', { class: 'tabs' }, ...sib.map(l => {
    const open = levelUnlocked(pack, l);
    const label = levelTab(l);
    return h('button', { class: 'tab' + (l === lv ? ' on' : ''), disabled: open ? undefined : true, onClick: () => puzzleList(pack, l, back) }, open ? label : '🔒');
  })) : null;
  const pager = pages > 1 ? h('div', { class: 'tabs pages' }, ...Array.from({ length: pages }, (_, k) =>
    h('button', { class: 'tab' + (k === page ? ' on' : ''), 'aria-label': t('pageN', { a: k + 1, b: pages }), onClick: () => { lastPlayed = ''; puzzleList(pack, lv, back, k); } }, `${k * PAGE + 1}–${Math.min(lv.puzzles.length, (k + 1) * PAGE)}`))) : null;
  screen(header(pickAny(lv.title, packLang()), back), tabs, pager, info, grid,
    next >= 0 ? h('div', { class: 'foot' }, h('button', { class: 'btn primary big', onClick: () => puzzleStart(pack, lv, next, () => puzzleList(pack, lv, back)) },
      icon('play'), h('b', {}, `${t('puzzleNo')} ${next + 1}`), h('small', {}, t('nextOpenShort')))) : null);
}

/** colour puzzles: how many solutions (worked out once per picture, with a step budget: the same everywhere) */
function colorCountOf(pz: PackPuzzle): 0 | 1 | 2 {
  const cp = colorOfPz(pz)!;
  const k = 'c' + pz.rows.join('/') + '|' + Array.from(cp.cells).join('') + '|' + cp.palette.join();
  let c = solutionCounts.get(k);
  if (c === undefined) {
    const n = colorSolutionCount(cp, 30000);
    if (n === null) return 0; // budget exhausted: do not cache
    c = n;
    solutionCounts.set(k, c);
  }
  return c;
}
/** whether a puzzle has more than one solution (worked out once per pattern) */
const solutionCounts = new Map<string, 0 | 1 | 2>();
function solutionCountOf(rows: string[], mega: MegaPairs | null = null): 0 | 1 | 2 {
  const k = rows.join('/') + (mega ? '|' + JSON.stringify(mega) : '');
  let c = solutionCounts.get(k);
  if (c === undefined) {
    // a fixed amount of work, not time: every device shows the same warning. Undecided (huge, ambiguous pictures)
    // counts as no warning, and is remembered too so the screen doesn't work it out again on every visit.
    const n = mega ? megaSolutionCount(rows, mega, 0, 20000) : solutionCount(rows, 0, 40000);
    c = n ?? 0;
    solutionCounts.set(k, c);
  }
  return c;
}

/** the puzzle's short id ("PE1#245", packs/short-id.ts), small in the corner; the real ids in its tooltip */
function puzzleTag(pack: Pack, pz: PackPuzzle): Element {
  // a daily puzzle shows the id of the puzzle in its game
  const [opid, ozid] = pz.origin ? [pz.origin.slice(0, pz.origin.indexOf('/')), pz.origin.slice(pz.origin.indexOf('/') + 1)] : [pack.id, pz.id];
  const home = opid === pack.id ? original(pack) : [STARTER, ...ctx.packs].find(p => p.id === opid);
  // the mode from the puzzle shown (a daily puzzle's origin may not carry it)
  const mode = modeSuffix(modeOf(pz.id));
  const zid = ozid.replace(MODE_SUFFIX_RE, '') + mode;
  const id = home ? shortId(home, zid) : `${packCode(opid)}#?`;
  return h('small', { class: 'pid', title: `${opid}/${zid}` }, id);
}

/** between the list and the board: the puzzle, its source, your results, the difficulty, Start */
/**
 * On a puzzle's start screen: which mode it is and its rules in two sentences. Always in the daily (its puzzles change
 * mode one to the next), elsewhere for a player's first ten puzzles of the mode; with the mode's tutorial a tap away.
 */
function modeNote(pack: Pack, pz: PackPuzzle): HTMLElement | null {
  const m = modeOf(pz.id);
  if (pack.id !== 'daily' && localStats(m).solved >= (m === 'normal' ? 3 : 10)) return null;
  return h('p', { class: 'mode-hint' }, t(m === 'normal' ? 'normalRemind' : m + 'Short'));
}
/** "?" on the start screen: the mode's rules with its tutorial, what the medals ask for, the puzzle's id */
function startHelp(pack: Pack, pz: PackPuzzle, again: () => void) {
  const m = modeOf(pz.id);
  panel((box, close) => {
    box.classList.add('help-box');
    box.append(h('h3', {}, tinyArt(m), modeLabel(m)), h('p', {}, t(m + 'Remind')),
      h('button', { class: 'btn', onClick: () => { close(); tutorialScreen(again, m === 'normal' ? 'basic' : m); } }, '▶ ' + t('tutorial')),
      h('p', {}, t('rulesMore')), blind() ? h('span') : h('p', {}, t('parHelp')),
      h('p', { class: 'fine' }, puzzleTag(pack, pz)),
      h('button', { class: 'btn primary', onClick: close }, t('ok')));
  });
}
/** the game and puzzle a puzzle shown in a list is (a daily or a mix names its origin), without the mode */
function basePuzzle(pack: Pack, pz: PackPuzzle): [string, string] | null {
  if (pack.id === 'daily' && !pz.origin) return null;
  const [p, z] = pz.origin ? [pz.origin.slice(0, pz.origin.indexOf('/')), pz.origin.slice(pz.origin.indexOf('/') + 1)] : [pack.id, pz.id];
  return [p.replace(MODE_SUFFIX_RE, ''), z.replace(MODE_SUFFIX_RE, '')];
}
/** the modes a puzzle can be played in (on this device) */
function modesOfPuzzle(packId: string, pzId: string): Mode[] {
  const p = storedPacks().find(x => x.id === packId);
  if (!p) return [];
  return MODES.filter(m => viewOf(p, m).levels.some(l => l.puzzles.some(z => z.id === pzId + modeSuffix(m))));
}
/**
 * The start screen's "play in another mode": the picker with the modes this puzzle is in. The same picture then
 * opens in that mode (in its game, or in the mode's mix when the game is folded into it there).
 */
function otherModesButton(pack: Pack, pz: PackPuzzle): HTMLElement | null {
  const base = basePuzzle(pack, pz);
  if (!base) return null;
  const modes = modesOfPuzzle(base[0], base[1]);
  if (!modes.length) return null;
  const cur = curMode();
  const done = new Map<Mode, Medal | ''>();
  for (const m of modes) { const p = getProgress(base[0], base[1] + modeSuffix(m)); if (p.cleared) done.set(m, p.medal ?? ''); }
  const btn = modePickButton(cur, m => {
    playIn(m);
    const want = base[1] + modeSuffix(m), origin = `${base[0]}/${want}`;
    for (const p of allPacks()) for (const l of p.levels) {
      const k = l.puzzles.findIndex(z => (p.id === base[0] && z.id === want) || z.origin === origin);
      if (k >= 0) { puzzleStart(p, l, k, () => packLevels(p)); if (m === 'torus') enterTorus(); else if (m !== 'normal') offerTutorial(m); return; }
    }
    home();
  }, modes, t('modeSolveIn'), done);
  btn.classList.add('pstart-modes');
  // (no other mode: the button stays, greyed out, so the screen looks the same)
  const others = modes.filter(m => m !== cur).length;
  // the mode's logo and name, and in how many of the puzzle's modes it is solved
  if (others) btn.querySelector('.mc-caret')?.before(h('small', { class: 'n-modes' }, done.size === modes.length ? allModesMedal() : null, t('nModes', { a: done.size, b: modes.length })));
  else btn.querySelector('.mc-caret')?.remove();
  btn.setAttribute('aria-label', `${t('modeSolveIn')} · ${t('modesSolvedHelp')}: ${done.size}/${modes.length}`);
  if (others) btn.title = t('modeSolveIn');
  if (!others) { (btn as HTMLButtonElement).disabled = true; btn.title = t('modeOnlyThis'); }
  return btn;
}
function puzzleStart(pack: Pack, lv: PackLevel, i: number, back: () => void) {
  if (pack.id === 'daily' && dailyNeeds.has(lv.puzzles[i].id)) {
    const want = lv.puzzles[i].id;
    // downloaded: the daily list again (now with the game), straight on to the puzzle
    void needPack(lv.puzzles[i]).then(async ok => {
      if (!ok) return;
      await daily(dailyDate || undefined);
      const p = dailyPack, l = p?.levels.find(x => x.puzzles.some(z => z.id === want));
      if (p && l) puzzleStart(p, l, l.puzzles.findIndex(z => z.id === want), () => packLevels(p, dailyBack));
    });
    return;
  }
  knowToday();
  // a daily mix puzzle is played in its own mode (the list keeps going back to the mode the player came from)
  const pm = modeOf(lv.puzzles[i].id);
  if (pack.id === 'daily' && pm !== curMode()) { playIn(pm); if (pm === 'torus') enterTorus(); else if (pm !== 'normal') offerTutorial(pm); }
  setRoute(['puzzle', pack.id, lv.id, lv.puzzles[i].id].map(encodeURIComponent).join('/'));
  usePack(pack, 'menu');
  const pz = lv.puzzles[i];
  const pr = progressOf(pack, pz);
  const pck = pckOf(pack);
  const name = pr.cleared ? pickText(pz.name, packLang()) : '';
  const pic = pr.cleared ? thumbnail(pz, pck, 160, pack.id) : h('div', { class: 'qbig', style: `aspect-ratio:${pz.width}/${pz.height};--gx:${100 / pz.width}%;--gy:${100 / pz.height}%` }, '?');
  const saved = getBoard(pack.id, lv.id, pz.id);
  const go = () => play(pack, lv, i, back);
  const rnd = inRandomRun(pack, lv, i);
  const nav = (d: number) => {
    if (rnd) { if (d > 0) void randomNext(randomRun!.bucket, pz.rows, randomRun!.any); return; }
    const j = i + d; if (j >= 0 && j < lv.puzzles.length) puzzleStart(pack, lv, j, back);
  };
  const again = () => puzzleStart(pack, lv, i, back);
  const pm2 = modeOf(pz.id);
  const par = blind() ? null : h('span', { title: t('parHelp') }, `${t('par')} ${formatTime(puzzleRating(pz.rows, modeOf(pz.origin ?? pz.id)).par * 1000)}`);
  const time = saved ? saved.state.elapsedMs + saved.state.penaltyMs : 0;
  screen(header(pickAny(lv.title, packLang()), back, h('small', { class: 'bar-note' }, lv.puzzles.length > 1 ? `${i + 1}/${lv.puzzles.length}` : '')),
    h('div', { class: 'pstart-modebar' }, pack.id === 'daily' || !otherModesButton(pack, pz)
      ? h('div', { class: 'mode-choose fixed ms-' + pm2 }, modeArt(pm2), h('span', { class: 'ms-name' }, modeLabel(pm2))) : otherModesButton(pack, pz),
      h('button', { class: 'btn help-btn', 'aria-label': t('secAbout'), title: t('secAbout'), onClick: () => startHelp(pack, pz, again) }, '?')),
    h('div', { class: 'pstart' },
      modeNote(pack, pz),
      h('div', { class: 'pstart-pic' },
        h('button', { class: 'btn side-btn', disabled: i === 0 || rnd ? true : undefined, 'aria-label': t('prev'), onClick: () => nav(-1) }, icon('prev')),
        h('button', { class: 'pic-frame', 'aria-label': t('start'), onClick: go }, pic),
        h('button', { class: 'btn side-btn', disabled: i + 1 >= lv.puzzles.length && !rnd ? true : undefined, 'aria-label': t('nextPuzzle'), onClick: () => nav(1) }, icon('next'))),
      h('div', { class: 'pstart-info' },
        h('h2', {}, pr.medal ? medalEl(pr.medal) : null, `${t('puzzleNo')} ${i + 1}` + (name ? ` · ${name}` : '')),
        h('p', { class: 'pstart-from' }, (pz.from ?? pickAny(pack.title, packLang())) + (pz.exclusive ? ' · ' + t('exclusive', { r: pz.exclusive }) : '')),
        h('p', { class: 'facts' }, h('span', {}, `${pz.width}×${pz.height}`), h('span', { class: 'diff d' + puzzleLevel(pz) }, t('diff' + puzzleLevel(pz))),
          // the par time: what a 1000 PixELO player needs (beating it raises your PixELO and gives the speed bonus)
          par, pr.best !== undefined ? h('span', { title: t('best') }, '★ ' + formatTime(pr.best)) : null,
          !blind() && pr.cleared && typeof pr.pts === 'number' ? h('span', {}, `${pr.pts + (pr.bonus ?? 0)} ${t('pointsShort')}`) : null),
        fastestOf(pack, pz),
        (colorOfPz(pz) ? colorCountOf(pz) : solutionCountOf(pz.rows, megaPairsOf(pz))) === 2 ? h('p', { class: 'warn-multi' }, '⚠ ' + t('multiSolution')) : null,
        megaBadge(pz))),
    // always at the same place: which medal to play for, and Start
    h('div', { class: 'foot start-foot' }, difficultyPicker(lv, again),
      h('div', { class: 'foot-row' },
        saved ? h('button', { class: 'btn redo', onClick: async () => { if (await askRestart(time)) { clearBoard(pack.id, lv.id, pz.id); play(pack, lv, i, back, undefined, true); } } }, '↺', h('small', {}, t('newBoard'))) : null,
        h('button', { class: 'btn primary big start', onClick: go }, icon('play'), h('b', {}, saved ? t('continue') : t('start')), saved ? h('small', {}, formatTime(time)) : null))));
}
/** starting again throws the board away: asked once there is something to lose */
const askRestart = async (ms: number) => ms < 30000 || await confirmBox(t('restartAsk'), t('restart'), true);

/**
 * The fill/cross switch: the active tool big in the middle, the other one small in a circle at the upper right,
 * and an arrow from the small one to the big one. A tap swaps the two (CSS moves them).
 */
export function toolSwitchArt(): Element {
  const tpl = document.createElement('template');
  tpl.innerHTML = `<svg class="switch-art" viewBox="0 0 62 62" aria-hidden="true">
    <path class="arrow" d="M53.6 24.0L53.5 24.9L53.4 25.7L53.3 26.6L53.2 27.4L53.0 28.1L52.8 28.9L52.6 29.6L52.4 30.2L52.1 30.9L51.8 31.5L51.5 32.0L51.2 32.6L50.9 33.1L50.5 33.6L50.1 34.0L49.7 34.5L49.3 34.9L48.9 35.2L48.4 35.6L48.0 35.9L47.5 36.2L47.0 36.5L46.5 36.7L45.9 36.9L47.5 40.2L48.1 39.8L48.8 39.3L49.3 38.9L49.9 38.4L50.4 37.8L50.9 37.3L51.4 36.7L51.8 36.2L52.2 35.6L52.5 34.9L52.9 34.3L53.2 33.6L53.4 32.9L53.6 32.2L53.8 31.5L54.0 30.7L54.2 29.9L54.3 29.2L54.4 28.3L54.4 27.5L54.5 26.7L54.5 25.8L54.4 24.9L54.4 24.0ZM42 40L45.4 34.2L48.0 42.8Z"/>
    <circle class="badge" cx="50" cy="12" r="10.5"/>
    <g class="tool-f"><rect x="-11" y="-11" width="22" height="22" rx="4"/></g>
    <g class="tool-x"><path d="M-10 -10L10 10M10 -10L-10 10"/></g>
  </svg>`;
  return tpl.content.firstElementChild!;
}

/** what the last sync failed on: in words, and the HTTP status, request and time; try again */
/** a failed sync in words: the server's own when it has some, else what the HTTP status means */
function syncErrorText(code: string, st: number): string {
  const known = st > 0 && t('http.' + st) !== 'http.' + st ? t('http.' + st) : '';
  return (/^http\d|^notmomogram$|^server$/.test(code) && known) || serverError(new Sync.ServerError(code, st));
}
function syncErrorBox() {
  const s = Sync.syncState(), f = s.fail;
  panel((box, close) => {
    const st = f?.status ?? 0;
    const why = h('p', { class: 'dialog-text' }, syncErrorText(s.error, st));
    const line = [st > 0 ? 'HTTP ' + st : st === 0 ? t('noStatus') : '', f?.call ? 'a=' + f.call : '', s.error, f ? new Date(f.at).toLocaleTimeString() : ''].filter(Boolean).join(' · ');
    box.append(h('h3', {}, '⚠ ' + t('syncFailed')), why, h('p', { class: 'sync-detail' }, line),
      h('button', { class: 'btn primary', onClick: () => { close(); void Sync.sync(); } }, '⟳ ' + t('syncRetry')),
      h('button', { class: 'btn', onClick: () => close() }, t('ok')));
    // no answer: find out more (offline, blocked on the way, or not reachable)
    if (st === 0 && s.error === 'offline') void Sync.whyNoAnswer().then(w => { why.textContent = t('noAnswer.' + w); });
  });
}
/** a button that does something else when it is held (touch, mouse) or right-clicked */
function onHold(b: HTMLElement, hold: () => void, tap: () => void) {
  let timer = 0, sx = 0, sy = 0, quietUntil = 0;
  const stop = () => { clearTimeout(timer); timer = 0; };
  const go = () => {
    stop();
    if (performance.now() < quietUntil) return;
    quietUntil = performance.now() + 900;
    if (settings.haptics) try { navigator.vibrate?.(15); } catch { /* this device doesn't vibrate */ }
    hold();
  };
  b.addEventListener('pointerdown', e => { if (e.button) return; sx = e.clientX; sy = e.clientY; stop(); timer = window.setTimeout(go, 450); });
  b.addEventListener('pointermove', e => { if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > 12) stop(); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, stop);
  b.addEventListener('contextmenu', e => { e.preventDefault(); go(); });
  b.addEventListener('click', () => { if (performance.now() >= quietUntil) tap(); });
}
/** the sync, live: how it stands and what the last ones did */
function syncLogBox() {
  panel((box, close) => {
    const now = h('p', { class: 'sync-now' }), list = h('ul', { class: 'sync-log' });
    const again = h('button', { class: 'btn primary', onClick: () => void Sync.sync() }, '⟳ ' + t('syncNow'));
    const today = new Date().toDateString();
    const row = (e: Sync.SyncEntry) => {
      const d = new Date(e.at);
      const did = e.error ? syncErrorText(e.error, e.status ?? 0) : [e.got && t('syncGot'), e.sent && t('syncSent')].filter(Boolean).join(' + ') || t('syncSame');
      const more = e.error ? [e.status && e.status > 0 ? 'HTTP ' + e.status : '', e.call ? 'a=' + e.call : '', /^http\d/.test(e.error) ? '' : e.error].filter(Boolean).join(' · ') : '';
      return h('li', { class: e.error ? 'bad' : '' },
        h('time', {}, (d.toDateString() === today ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'numeric' }) + ' ') + d.toLocaleTimeString()),
        h('span', {}, (e.error ? '⚠ ' : '✓ ') + did, more ? h('small', {}, more) : null),
        h('i', {}, (e.ms / 1000).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' s'));
    };
    followSync(box, () => {
      const s = syncStatus();
      now.textContent = '☁ ' + s.long + (s.kind !== 'busy' && Sync.unsent() ? ' · ' + t('syncUnsent') : '');
      now.dataset.sync = s.kind;
      (again as HTMLButtonElement).disabled = s.kind === 'busy';
      list.replaceChildren(...Sync.syncLog().slice().reverse().map(row));
    });
    // (also what changes without a sync: how long ago, something new to send)
    const tick = window.setInterval(() => { if (!box.isConnected) { clearInterval(tick); return; } const s = syncStatus(); now.textContent = '☁ ' + s.long + (s.kind !== 'busy' && Sync.unsent() ? ' · ' + t('syncUnsent') : ''); }, 1000);
    box.classList.add('sync-box');
    box.append(h('h3', {}, 'Sync · ' + Sync.serverHost()), now, list, again, h('button', { class: 'btn', onClick: () => close() }, t('ok')));
  });
}
/** how the sync with the server stands: for the gear's badge ('' = no server) and in short words */
function syncStatus(): { kind: '' | 'ok' | 'old' | 'busy' | 'bad'; short: string; long: string } {
  const a = Sync.account(), s = Sync.syncState();
  // (the server logged this profile out: say so)
  if (!a) return Sync.loggedOut() ? { kind: 'bad', short: t('loggedOutChip'), long: t('loggedOutChip') } : { kind: '', short: '', long: '' };
  const ago = a.synced ? Math.round((Date.now() - Date.parse(a.synced)) / 60000) : -1;
  const since = ago < 60 ? t('agoMin', { n: ago }) : ago < 48 * 60 ? t('agoHours', { n: Math.round(ago / 60) }) : t('agoDays', { n: Math.round(ago / 1440) });
  if (s.state === 'syncing') return { kind: 'busy', short: t('syncShort'), long: t('syncing') };
  if (s.state === 'error') return { kind: 'bad', short: t('syncErrShort'), long: syncErrorText(s.error, s.fail?.status ?? 0) };
  return { kind: ago >= 0 && ago < 60 ? 'ok' : 'old', short: ago < 0 ? '–' : ago < 1 ? t('syncOkShort') : since, long: ago < 0 ? '–' : ago < 1 ? t('syncedNow') : t('syncedAgo', { n: since }) };
}
/** redraw with every change of the sync, as long as the element is on screen (then the listener goes too) */
function followSync(el: HTMLElement, draw: () => void) {
  draw();
  const watch = () => { if (el.isConnected) draw(); else Sync.offSyncChange(watch); };
  Sync.onSyncChange(watch);
}
/** home: the options; its badge says how the sync stands (it turns while syncing) */
function gearKey(): HTMLElement {
  const badge = h('i', { class: 'sync-badge', 'aria-hidden': 'true' });
  const b = h('button', { class: 'btn gear-key' }, pix('gear'), badge);
  // held (or right-clicked): how the sync is doing
  onHold(b, () => { if (Sync.account()) syncLogBox(); else optionsScreen('server'); }, () => optionsScreen());
  followSync(b, () => {
    const s = syncStatus();
    b.dataset.sync = s.kind;
    badge.textContent = s.kind === 'ok' ? '✓' : s.kind === 'bad' ? '!' : '';
    b.title = t('options') + (s.long ? '\n☁ ' + s.long : '');
    b.setAttribute('aria-label', t('options') + (s.long ? ', ' + s.long : ''));
  });
  return b;
}

/** where a paused puzzle lives: its pack, or (daily puzzles) a pack made of the puzzle stored with the save */
function quickTarget(q: QuickSave): { pack: Pack; lv: PackLevel; i: number; lone: boolean } | null {
  const pack = allPacks().find(p => p.id === q.packId);
  const lv = pack?.levels.find(l => l.id === q.levelId && l.puzzles.some(p => p.id === q.puzzleId)) ?? pack?.levels.find(l => l.puzzles.some(p => p.id === q.puzzleId));
  const i = lv?.puzzles.findIndex(p => p.id === q.puzzleId) ?? -1;
  if (pack && lv && i >= 0) return { pack, lv, i, lone: false };
  if (!q.puzzle) return null;
  const one: PackLevel = { id: q.levelId, title: q.level?.title ?? { en: '' }, rules: q.level?.rules ?? 'normal', puzzles: [q.puzzle] };
  return { pack: { format: 'momogram-pack', version: 1, id: q.packId, title: q.packTitle ?? { en: t('daily') }, source: { game: 'MomoGram', platform: 'MomoGram' }, levels: [one] }, lv: one, i: 0, lone: true };
}

async function resumeQuick() {
  const q = getQuickSave(curMode());
  if (!q) return home();
  const tg = quickTarget(q);
  // the game isn't on this device (yet): keep the save for when it is
  if (!tg) return home();
  await loadExtras(tg.pack);
  play(tg.pack, tg.lv, tg.i, tg.lone ? home : () => openPack(tg.pack, home), q.state);
}

/** puzzles within a level are lettered A, B, C … (numbers past Z) */
function levelLetter(i: number): string { return i < 26 ? String.fromCharCode(65 + i) : String(i + 1); }

/** the rules a level is played with: its own, or the difficulty the player picked */
export type PlayRules = 'easy' | 'normal' | 'free';
function rulesFor(lv: PackLevel): PlayRules {
  const d = settings.difficulty;
  return d === 'easy' ? 'easy' : d === 'normal' ? 'normal' : d === 'hard' ? 'free' : lv.rules;
}
function rulesText(r: PlayRules) { return r === 'easy' ? t('rulesEasy') : r === 'normal' ? t('rulesNormal') : t('rulesHard'); }
export function rulesName(r: PlayRules) { return r === 'easy' ? t('easy') : r === 'normal' ? t('normal') : t('hard'); } // i18n: Bronze / Silver / Gold

function difficultyPicker(lv: PackLevel, rerender: () => void): HTMLElement {
  const cur = rulesFor(lv);
  const opts: Array<[PlayRules, 'easy' | 'normal' | 'hard']> = [['easy', 'easy'], ['normal', 'normal'], ['free', 'hard']];
  return h('div', { class: 'medal-pick', role: 'radiogroup', 'aria-label': t('difficulty') }, ...opts.map(([r, key]) =>
    h('button', { class: 'mpick ' + key + (cur === r ? ' on' : ''), role: 'radio', 'aria-checked': cur === r ? 'true' : 'false',
      onClick: () => { settings.difficulty = r === lv.rules ? 'auto' : key; saveSettings(); rerender(); } },
      medalEl(key === 'easy' ? 'bronze' : key === 'normal' ? 'silver' : 'gold'), h('b', {}, rulesName(r)), h('small', {}, rulesText(r)))));
}

/** every game in the library: MomoGram's starter puzzles first, then the imported games */
/** the games with a design of their own, for "always one game's design" */
function designPacks(): Pack[] { return themePacks().filter(p => p.theme?.palette); }
// ---- a light buzz when the tool changes by touch (mouse and controller have a button for each tool) ----
let lastPointer = '';
addEventListener('pointerdown', e => {
  lastPointer = e.pointerType;
  if (e.pointerType === 'pen' && !settings.penSeen) { settings.penSeen = true; saveSettings(); }
}, { capture: true, passive: true });
let iosSwitch: HTMLLabelElement | null = null;
/** a screen that can be touched (the vibration option is shown only there) */
const touchDevice = () => navigator.maxTouchPoints > 0 || 'ontouchstart' in window;
/** filling: one short pulse; crossing: two; only after a touch */
function toolBuzz(tool: string) {
  if (lastPointer !== 'touch' || settings.haptics === false) return;
  try {
    if (navigator.vibrate) { navigator.vibrate(tool === 'cross' ? [10, 60, 10] : 14); return; }
    // iOS has no vibrate(): Safari gives the light tick of a switch control when one is toggled
    if (!iosSwitch) {
      const input = h('input', { type: 'checkbox', switch: '', id: 'momo-haptic' }) as HTMLInputElement;
      iosSwitch = h('label', { for: 'momo-haptic', 'aria-hidden': 'true', style: 'position:fixed;left:-9999px;width:1px;height:1px;overflow:hidden' }, input) as HTMLLabelElement;
      document.body.append(iosSwitch);
    }
    iosSwitch.click();
    if (tool === 'cross') setTimeout(() => iosSwitch?.click(), 70);
  } catch { /* this device can't */ }
}

/** settings.designPack for "a random design for every puzzle" */
const RANDOM_DESIGN = '@random';
/** the design rolled for the puzzle being played (design "random") */
let rolled: { pack: string; design: Design } | null = null;
/** one board design: a game's default (key '') or one of its other designs (theme.designs) */
interface Design { pack: Pack; key: string }
const designId = (d: Design) => d.key ? `${d.pack.id}#${d.key}` : d.pack.id;
function designOf(id: string): Design | null {
  const i = id.indexOf('#'), pack = themePacks().find(p => p.id === (i < 0 ? id : id.slice(0, i)));
  return pack ? { pack, key: i < 0 ? '' : id.slice(i + 1) } : null;
}
function designPalette(d: Design) {
  return (d.key && d.pack.theme?.designs?.find(x => x.key === d.key)?.palette) || d.pack.theme?.palette;
}
/** the design the board is drawn in now (pause menu, debug report): the rolled one on "random" */
export function designNow(pack: Pack): string {
  if (!settings.packColors) return '';
  if (settings.designPack === RANDOM_DESIGN) return rolled && rolled.pack === pack.id ? designName(rolled.design) + ' (🎲)' : '';
  const d = settings.designPack ? designOf(settings.designPack) : null;
  if (d) return designName(d);
  const own = original(pack);
  return own.theme?.palette ? designName({ pack: own, key: '' }) : '';
}
/** a design's name: the game, and the design's own name when the game has several */
function designName(d: Design): string {
  const own = d.key ? d.pack.theme?.designs?.find(x => x.key === d.key)?.name : undefined;
  return pickAny(d.pack.title, packLang()) + (d.pack.theme?.designs?.length ? ' · ' + (own ? pickAny(own, packLang()) : t('designStandard')) : '');
}
/** every design of every game */
function allDesigns(): Design[] {
  return designPacks().flatMap(pack => [{ pack, key: '' }, ...(pack.theme?.designs ?? []).map(x => ({ pack, key: x.key }))]);
}
// the same design in several games (the series share their board graphics and often their colours) is offered once
type Pics = Map<string, { w: number; h: number; rgba: Uint8Array }>;
const skinPics = new Map<string, Pics | null>(); // pack id + revision → its board graphics
let readingDesigns = false;
/** read the board graphics not read yet; true when something new was found */
async function readDesigns(): Promise<boolean> {
  if (readingDesigns) return false;
  readingDesigns = true;
  let found = false;
  try {
    for (const p of designPacks()) {
      const k = p.id + '|' + packRev(p);
      if (!p.theme?.skin || skinPics.has(k)) continue;
      const d = await storage.loadAsset(p.id, 'skin.bin').catch(() => undefined);
      try { skinPics.set(k, d ? unpackPictures(d) : null); } catch { skinPics.set(k, null); }
      found = true;
    }
  } finally { readingDesigns = false; }
  return found;
}
/** the same pictures: the games' files differ by compression noise only */
function samePics(a: Pics, b: Pics): boolean {
  if (a.size !== b.size) return false;
  for (const [k, p] of a) {
    const q = b.get(k);
    if (!q || q.w !== p.w || q.h !== p.h) return false;
    let sum = 0;
    for (let i = 0; i < p.rgba.length; i++) { const d = Math.abs(p.rgba[i] - q.rgba[i]); if (d > 48) return false; sum += d; }
    if (sum > p.rgba.length * 2) return false;
  }
  return true;
}
/** two designs look the same: the same colours and the same board graphics */
function sameDesign(a: Design, b: Design): boolean {
  if (JSON.stringify(designPalette(a)) !== JSON.stringify(designPalette(b))) return false;
  const x = a.pack.theme!, y = b.pack.theme!;
  if (!x.skin || !y.skin) return !x.skin && !y.skin;
  if (x.skin.cell !== y.skin.cell || !!x.skin.tint !== !!y.skin.tint) return false;
  if (a.pack.id === b.pack.id) return true;
  const pa = skinPics.get(a.pack.id + '|' + packRev(a.pack)), pb = skinPics.get(b.pack.id + '|' + packRev(b.pack));
  return !!pa && !!pb && samePics(pa, pb);
}
/** one entry per design: the first game that has it, and the others */
function designGroups(): Array<{ design: Design; all: Design[] }> {
  const groups: Array<{ design: Design; all: Design[] }> = [];
  for (const d of allDesigns()) {
    const g = groups.find(g => sameDesign(g.design, d));
    if (g) g.all.push(d); else groups.push({ design: d, all: [d] });
  }
  return groups;
}

/** every game as stored, whatever the mode: music, the sound test and the designs come from all of them (a game with
 *  nothing to play in this mode still has its songs and its look) */
export function themePacks(): Pack[] { return [STARTER, ...ctx.packs]; }
export function allPacks(): Pack[] {
  const ps = [STARTER, ...ctx.packs], m = curMode();
  // (a game of only colour or only Mega puzzles has nothing to play in normal mode)
  if (m === 'torus' || VARIANT_OF[m]) return modePacks(ps, m);
  return ps.map(p => viewOf(p, m)).filter(p => p.levels.length);
}
/** every game as stored (not a mode's view): MomoGram's starter puzzles, then the imported games */
export const storedPacks = (): Pack[] => [STARTER, ...ctx.packs];
/** a puzzle by its progress key ("PZ" may end in "@mega" / "@color"): the mode's view of its game, level and index */
export function findPuzzle(packId: string, puzzleId: string): { pack: Pack; lv: PackLevel; i: number; pz: PackPuzzle } | null {
  const p = storedPacks().find(x => x.id === packId);
  if (!p) return null;
  const v = viewOf(p, modeOf(puzzleId));
  // an index per view (the player's page asks for hundreds of solves on each draw)
  let ix = puzzleSpots.get(v);
  if (!ix) {
    ix = new Map();
    for (const lv of v.levels) lv.puzzles.forEach((pz, i) => { if (!ix!.has(pz.id)) ix!.set(pz.id, { lv, i, pz }); });
    puzzleSpots.set(v, ix);
  }
  const f = ix.get(puzzleId);
  return f ? { pack: v, ...f } : null;
}
const puzzleSpots = new WeakMap<Pack, Map<string, { lv: PackLevel; i: number; pz: PackPuzzle }>>();
/** play a puzzle from anywhere (the player's page): switches to its mode; back returns to where it was opened */
export async function playPuzzle(packId: string, puzzleId: string, back: () => void): Promise<boolean> {
  const f = findPuzzle(packId, puzzleId);
  if (!f) return false;
  const m = modeOf(puzzleId);
  if (m !== curMode()) setMode(m);
  await loadExtras(f.pack);
  puzzleStart(f.pack, f.lv, f.i, back);
  return true;
}

// ---------------------------------------------------------------- Mega mode
// The whole game switches: every game shows its puzzles as Mega puzzles. A puzzle's Mega version is the game's
// own (when the imported game has Mega puzzles, see its importer) or chosen by MomoGram (game/mega.ts: the same on
// every device). Mega puzzles are puzzles of their own for progress and scores: their ids end in "@mega".
export const MEGA = '@mega';
/** this device's mode. `mega` is the old flag: it still wins when an older save has no mode of its own */
/** the mode the player chose (the mode switcher; kept in the settings) */
const chosenMode = (): Mode => (settings.mode && settings.mode !== 'normal' ? settings.mode : settings.mega ? 'mega' : 'normal');
/** a puzzle played in another mode for a while (a daily puzzle, a random one in any mode, "play in another mode"):
 *  the game plays and counts it in that mode, the player's choice stays; gone on the home screen */
let playMode: Mode | null = null;
export const curMode = (): Mode => playMode ?? chosenMode();
/** the mode switcher: the player's choice */
export function setMode(m: Mode) { playMode = null; settings.mode = m; settings.mega = m === 'mega'; saveSettings(); invalidatePackCount(); }
/** play in a mode for now, without changing the player's choice */
function playIn(m: Mode) { playMode = m === chosenMode() ? null : m; invalidatePackCount(); }
export const COLOR = '@color';
/** which rules a medal is earned with (its time is what points look at) */
export const RULES_OF: Record<string, Rules> = { bronze: 'easy', silver: 'normal', gold: 'free', platinum: 'platinum' };
const MEDAL_OF: Record<string, Medal> = { easy: 'bronze', normal: 'silver', free: 'gold', hard: 'gold', platinum: 'platinum' };
/**
 * A puzzle's points: the best of what each rule set's best time is worth with that rule set's medal (a fast gold can
 * be worth more than a slow platinum). Worked out from the stored times alone, so a solve and a later rebuild agree.
 * Older progress without times per rules: its medal with its best time.
 */
function bestPoints(rows: string[], mega: RatedKind, p: { medal?: Medal; times?: Partial<Record<string, number>>; best?: number }, par: number): number {
  let best = 0;
  for (const [r, ms] of Object.entries(p.times ?? {})) if (ms !== undefined && MEDAL_OF[r]) best = Math.max(best, points(rows, mega, MEDAL_OF[r], ms, par));
  if (p.medal && !p.times?.[RULES_OF[p.medal]]) best = Math.max(best, points(rows, mega, p.medal, p.best, par));
  return best;
}
const views = new WeakMap<Pack, Pack>(), megaViews = new WeakMap<Pack, Pack>(), originals = new WeakMap<Pack, Pack>();
const keep = (levels: PackLevel[]) => levels.filter(l => l.puzzles.length);
/**
 * Modes that play only some of a game's puzzles (Color, Torus, the clue modes): its folders are put together so each
 * holds 20 to 50 puzzles. A group (folder of folders) with at most 50 becomes one folder; small folders next to each
 * other are joined; a folder of more than 50 is cut into even parts. Never more than the game itself: a game with
 * fewer than 20 is one folder. (Modes that keep every puzzle use the game's own folders.)
 */
const MIN_FOLDER = 20, MAX_FOLDER = 50;
function joinText(a: PText, b: PText): PText {
  const out: PText = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof PText>) { const x = a[k] ?? a.en ?? '', y = b[k] ?? b.en ?? ''; out[k] = x === y ? x : `${x} – ${y}`; }
  return out;
}
function regroup(levels: PackLevel[]): PackLevel[] {
  if (levels.length < 1) return levels;
  // 1) groups of at most 50 → one folder, named after the group
  const flat: PackLevel[] = [];
  for (let i = 0; i < levels.length;) {
    const g = levels[i].group;
    let j = i + 1;
    while (g && j < levels.length && levels[j].group === g) j++;
    const run = levels.slice(i, j), n = run.reduce((a, l) => a + l.puzzles.length, 0);
    if (g && run.length > 1 && n <= MAX_FOLDER) flat.push({ ...run[0], id: run.map(l => l.id).join('+'), title: run[0].groupTitle ?? run.map(l => l.title).reduce(joinText), group: undefined, groupTitle: undefined, extra: undefined, puzzles: run.flatMap(l => l.puzzles) });
    else flat.push(...run);
    i = j;
  }
  // 2) small folders side by side (in the same group) are joined while they stay at most 50
  const joined: PackLevel[] = [];
  for (const l of flat) {
    const last = joined[joined.length - 1];
    if (last && last.group === l.group && (last.puzzles.length < MIN_FOLDER || l.puzzles.length < MIN_FOLDER) && last.puzzles.length + l.puzzles.length <= MAX_FOLDER)
      joined[joined.length - 1] = { ...last, id: last.id + '+' + l.id, title: joinText(last.title, l.title), extra: undefined, puzzles: [...last.puzzles, ...l.puzzles] };
    else joined.push(l);
  }
  // 3) more than 50 → even parts
  const out: PackLevel[] = [];
  for (const l of joined) {
    const parts = Math.ceil(l.puzzles.length / MAX_FOLDER);
    if (parts <= 1) { out.push(l); continue; }
    const size = Math.ceil(l.puzzles.length / parts);
    for (let k = 0; k < parts; k++) {
      const title: PText = {};
      for (const [lang, v] of Object.entries(l.title)) title[lang as keyof PText] = `${v} ${k + 1}/${parts}`;
      out.push({ ...l, id: `${l.id}~${k + 1}`, title, unlockAfter: k ? l.unlockAfter : l.unlockAfter, puzzles: l.puzzles.slice(k * size, (k + 1) * size) });
    }
  }
  // a group that is left with one folder needs no group
  const count = new Map<string, number>();
  for (const l of out) if (l.group) count.set(l.group, (count.get(l.group) ?? 0) + 1);
  return out.map(l => (l.group && count.get(l.group) === 1 ? { ...l, group: undefined, groupTitle: undefined } : l));
}
export function plainView(p: Pack): Pack {
  if (!p.levels.some(l => l.puzzles.some(z => z.megaOnly || z.colorOnly))) return p;
  let v = views.get(p);
  if (!v) { v = { ...p, levels: keep(p.levels.map(l => ({ ...l, puzzles: l.puzzles.filter(z => !z.megaOnly && !z.colorOnly) }))) }; views.set(p, v); originals.set(v, p); }
  return v;
}
/** Mega mode: every puzzle (or, with "only the games' own", the ones the game has as Mega puzzles) */
const megaViewsOnly = new WeakMap<Pack, Pack>();
export function megaView(p: Pack): Pack {
  const only = settings.megaMark === 'only', cache = only ? megaViewsOnly : megaViews;
  let v = cache.get(p);
  if (!v) {
    // (a pack the importer checked leaves out the pictures that get no Mega numbers)
    const checked = modeChecked(p, 'm');
    v = { ...p, levels: keep(p.levels.map(l => ({ ...l, puzzles: l.puzzles.filter(z => !z.colorOnly && (only ? !!z.mega : !!z.mega || !checked || !!z.modes?.includes('m'))).map(z => ({ ...z, id: z.id + MEGA, origin: z.origin && z.origin + MEGA })) }))) };
    cache.set(p, v); originals.set(v, p);
  }
  return v;
}
/** Color mode: the puzzles with a colour version (the game's own colour puzzles, or a colour picture with few colours) */
const colorViews = new WeakMap<Pack, Pack>();
export function colorView(p: Pack): Pack {
  let v = colorViews.get(p);
  if (!v) {
    const ok = modeSet(p, 'color');
    v = { ...p, levels: regroup(keep(p.levels.map(l => ({ ...l, puzzles: l.puzzles.filter(z => ok.has(z)).map(z => ({ ...z, mega: undefined, id: z.id + COLOR, origin: z.origin && z.origin + COLOR })) })))) };
    colorViews.set(p, v); originals.set(v, p);
  }
  return v;
}
/**
 * Which puzzles of a game Color and Torus mode play: the letters its importer wrote into the pack (game/mode-check.ts).
 * A game imported before that (no letters yet) plays only what needs no working out until it is imported again:
 * its own colour puzzles, and the pictures its Torus marks say yes to.
 */
function modeSet(p: Pack, m: 'color' | 'torus'): Set<PackPuzzle> {
  // (one colour only: no colour puzzle, unless the game has it as nothing else)
  const all = p.levels.flatMap(l => l.puzzles).filter(z => m !== 'color' || z.colorOnly || !z.color || !oneColor(z));
  const k = MODE_LETTER[m];
  if (modeChecked(p, k)) { return new Set(all.filter(z => z.modes?.includes(k))); }
  const yes = String(TORUS_GEN) + '+';
  return new Set(all.filter(m === 'color' ? (z => !!z.colorGame && !z.megaOnly) : (z => !!z.torus?.startsWith(yes) && torusCandidate(z))));
}
/**
 * The clue-variant modes (Sigma, Shuffle, Zebra, Joker, Duo, Enigma: game/variants.ts): the puzzles the importer
 * marked for the mode, played with the mode's clues. A mixed puzzle (some lines with their plain numbers, or given
 * letters) is marked in the list.
 */
export const VARIANT_OF: Partial<Record<Mode, VMode>> = { sigma: 'g', shuffle: 's', zebra: 'z', joker: 'j', duo: 'd', enigma: 'e' };
const variantViews = new Map<Mode, WeakMap<Pack, Pack>>();
export function variantView(p: Pack, m: Mode): Pack {
  const letter = VARIANT_OF[m]!;
  let cache = variantViews.get(m);
  if (!cache) variantViews.set(m, cache = new WeakMap());
  let v = cache.get(p);
  if (!v) {
    const sfx = '@' + m;
    v = { ...p, levels: regroup(keep(p.levels.map(l => ({ ...l, puzzles: l.puzzles.filter(z => !z.megaOnly && !z.colorOnly && !!z.modes?.includes(letter)).map(z => ({ ...z, mega: undefined, id: z.id + sfx, origin: z.origin && z.origin + sfx })) })))) };
    cache.set(p, v); originals.set(v, p);
  }
  return v;
}
/** the clues a puzzle is played with in its mode (null: the plain ones) */
export function variantOfPz(pz: PackPuzzle): Variant | null {
  const letter = VARIANT_OF[modeOf(pz.id)];
  return letter ? buildVariant(letter, pz.rows, pz.mx?.[letter] ?? '') : null;
}
/**
 * Enigma: a chip per letter ("A = ?"); a tap opens the lengths to note for it (the board shows the note beside the
 * letter, and the logic hints use it). Given letters are fixed.
 */
export function decoderBar(board: Board, changed: () => void): HTMLElement {
  const L = board.variant!.letters!, max = Math.max(board.w, board.h);
  const bar = h('div', { class: 'palette decoder', 'aria-label': t('enigmaNotes') });
  /** the lengths to note for a letter: a tap, or the arrows / a gamepad and Enter / A, or a typed number */
  const pickFor = (id: number) => {
    const used = new Set([...board.decoder.entries()].filter(([k]) => k !== id).map(([, v]) => v).concat(L.len.filter((_, k) => L.given[k])));
    panel((box, close) => {
      let typed = '';
      const set = (n: number) => { board.noteLetter(id, n); close(); removeEventListener('keydown', digits, true); draw(); changed(); };
      const digits = (e: KeyboardEvent) => {
        if (/^[0-9]$/.test(e.key)) { e.preventDefault(); e.stopPropagation(); typed += e.key; const n = +typed; if (n > max || typed.length >= String(max).length) { if (n >= 1 && n <= max) set(n); typed = ''; } }
        else if (e.key === 'Enter' && typed) { e.preventDefault(); e.stopPropagation(); const n = +typed; typed = ''; if (n >= 1 && n <= max) set(n); }
      };
      addEventListener('keydown', digits, true);
      box.append(h('h3', {}, `${L.name[id]} = ?`), h('div', { class: 'decoder-pick' },
        ...Array.from({ length: max }, (_, i) => i + 1).map(n => h('button', { class: 'btn' + (board.decoder.get(id) === n ? ' primary' : '') + (used.has(n) ? ' used' : ''),
          onClick: () => set(n) }, String(n)))),
        // cancel leaves the note as it is; delete only when there is one
        h('div', { class: 'decoder-acts' },
          board.decoder.has(id) ? h('button', { class: 'btn', onClick: () => set(0) }, t('delete')) : null,
          h('button', { class: 'btn', onClick: () => { removeEventListener('keydown', digits, true); close(); } }, t('cancel'))));
      // the noted length (or 1) has the focus, for the arrows and a gamepad
      (box.querySelectorAll<HTMLElement>('.decoder-pick .btn')[(board.decoder.get(id) ?? 1) - 1])?.focus();
      return () => { removeEventListener('keydown', digits, true); close(); };
    });
  };
  const draw = () => bar.replaceChildren(...L.name.map((name, id) => {
    const val = L.given[id] ? L.len[id] : board.decoder.get(id);
    return h('button', { class: 'swatch letter' + (L.given[id] ? ' given' : val ? ' noted' : ''), disabled: L.given[id] ? true : undefined,
      title: L.given[id] ? t('enigmaGiven') : t('enigmaNote') + ' (N)', onClick: () => pickFor(id) }, h('b', {}, name), h('span', {}, '=' + (val ?? '?')));
  }));
  draw();
  /** keyboard N / a gamepad's View button: the code as a window, a letter to pick (or typed), then its length */
  (bar as any).openCode = () => {
    const open = L.name.map((_, id) => id).filter(id => !L.given[id]);
    if (!open.length) return;
    panel((box, close) => {
      const pick = (id: number) => { close(); removeEventListener('keydown', letters, true); pickFor(id); };
      const letters = (e: KeyboardEvent) => { const id = L.name.indexOf(e.key.toUpperCase()); if (id >= 0 && !L.given[id]) { e.preventDefault(); e.stopPropagation(); pick(id); } };
      addEventListener('keydown', letters, true);
      box.append(h('h3', {}, t('enigmaNotes')), h('div', { class: 'decoder-pick' }, ...open.map(id => h('button', { class: 'btn', onClick: () => pick(id) }, `${L.name[id]} = ${board.decoder.get(id) ?? '?'}`))));
      return () => { removeEventListener('keydown', letters, true); close(); };
    });
  };
  return bar;
}
/** a puzzle whose clues are mixed with plain lines (or with given letters) in its mode */
export const isMixed = (pz: PackPuzzle) => { const l = VARIANT_OF[modeOf(pz.id)]; return !!l && l !== 'j' && l !== 'd' && !!pz.mx?.[l]; };
export const TORUS = '@torus';
/** Torus mode: the puzzles whose picture the torus numbers lead to without guessing (game/torus-check.ts) */
const torusViews = new WeakMap<Pack, Pack>();
export function torusView(p: Pack): Pack {
  let v = torusViews.get(p);
  if (!v) {
    const ok = modeSet(p, 'torus');
    v = { ...p, levels: regroup(keep(p.levels.map(l => ({ ...l, puzzles: l.puzzles.filter(z => ok.has(z)).map(z => ({ ...z, mega: undefined, id: z.id + TORUS, origin: z.origin && z.origin + TORUS })) })))) };
    torusViews.set(p, v); originals.set(v, p);
  }
  return v;
}
/** the colour version a puzzle is played with in Color mode */
export function colorOfPz(pz: PackPuzzle) { return pz.id.endsWith(COLOR) ? colorOf(pz) : null; }
/** the stored pack behind a view (for changes that are saved) */
const original = (p: Pack) => originals.get(p) ?? p;

/** where a Colour puzzle comes from: the game's own colour puzzles, or MomoGram's colour version of a picture */
function colorBadge(pz: PackPuzzle): HTMLElement | null {
  if (!pz.id.endsWith(COLOR)) return null;
  const own = !!pz.colorGame;
  return h('p', { class: 'mega-src ' + (own ? 'src-game' : 'src-momo'), title: own ? t('colorFromGameHelp') : t('colorByMomoHelp') }, own ? '🎨 ' + t('colorFromGame') : '✨ ' + t('colorByMomo'));
}
/** where a Mega puzzle's mega numbers come from: the game itself, or MomoGram */
function megaBadge(pz: PackPuzzle): HTMLElement | null {
  if (pz.id.endsWith(COLOR)) return colorBadge(pz);
  if (VARIANT_OF[modeOf(pz.id)]) return isMixed(pz) ? h('p', { class: 'mega-src src-momo', title: t('mixedHelp') }, '½ ' + t('mixed')) : null;
  if (pz.id.endsWith(TORUS)) return h('p', { class: 'mega-src src-momo', title: t('torusByMomoHelp') }, '↻ ' + t('torusByMomo'));
  if (!pz.id.endsWith(MEGA)) return null;
  const own = !!pz.mega, none = !own && !megaPairsOf(pz);
  return h('p', { class: 'mega-src ' + (own ? 'src-game' : 'src-momo'), title: own ? t('megaFromGameHelp') : t('megaByMomoHelp') },
    own ? megaDot() : null, own ? ' ' + t('megaFromGame') : none ? t('megaNone') : '✨ ' + t('megaByMomo'));
}
function megaLevelBadge(lv: PackLevel): HTMLElement | null {
  if (!lv.puzzles[0]?.id.endsWith(MEGA)) return null;
  const own = lv.puzzles.filter(z => z.mega).length;
  const k = own === lv.puzzles.length ? 'game' : own ? 'mixed' : 'momo';
  return h('span', { class: 'mega-src small src-' + k }, ...(k === 'game' ? [megaDot(), ' ' + t('megaFromGame')] : k === 'momo' ? ['✨ ' + t('megaByMomo')] : [megaDot(), ` ${own} · ✨ ${lv.puzzles.length - own}`]));
}

/** the pairs a puzzle is played with in Mega mode: the game's own, else MomoGram's (kept on this device) */
const MEGA_KEY = 'momogram.megaPairs';
let megaCache: Record<string, MegaPairs | null> = (() => { try { return JSON.parse(localStorage.getItem(MEGA_KEY) || '{}'); } catch { return {}; } })();
let megaWrite = 0;
export function megaPairsOf(pz: PackPuzzle): MegaPairs | null {
  if (!pz.id.endsWith(MEGA)) return null;
  if (pz.mega) return pz.mega;
  // written into the pack on import; worked out here only for packs of older versions
  const kept = pz.mx?.m ? megaFromText(pz.mx.m) : null;
  if (kept) return kept;
  // keyed by the picture (and the version of the choice), so it is shared by every game with this picture
  let hsh = 2166136261;
  for (const c of pz.rows.join('/')) { hsh ^= c.charCodeAt(0); hsh = Math.imul(hsh, 16777619); }
  const k = `${MEGA_GEN}:${pz.width}x${pz.height}:${(hsh >>> 0).toString(36)}`;
  if (!(k in megaCache)) {
    megaCache[k] = generateMega(pz.rows);
    // a cache, not a record: the oldest go once it's big (they are made again when needed), written in one go
    const ks = Object.keys(megaCache);
    if (ks.length > 3000) for (const old of ks.slice(0, ks.length - 2500)) delete megaCache[old];
    if (!megaWrite) megaWrite = window.setTimeout(() => { megaWrite = 0; try { localStorage.setItem(MEGA_KEY, JSON.stringify(megaCache)); } catch { /* full */ } }, 2000);
  }
  return megaCache[k];
}

// ---------------------------------------------------------------- music & colours of a game

type Track = { pack: Pack; ref: string };
/** in-game tracks a pack offers */
function packTracks(pack: Pack): Track[] {
  if (!pack.theme || !settings.packMusic) return [];
  return roleSongs(pack.theme, 'play').filter(ref => !isOff(pack, ref)).map(ref => ({ pack, ref }));
}
/** a song the player switched off in the sound test */
const isOff = (pack: Pack, ref: string) => !!pack.theme?.off?.includes(ref);
// ---- the same song in several games (every 3DS game has the same title music …) counts as one track ----
// A music file's content hash, per pack and file; computed once in the background, kept on this device.
const HASH_KEY = 'momogram.trackHash2';
let fileHash: Record<string, string> = (() => { try { return JSON.parse(localStorage.getItem(HASH_KEY) || '{}'); } catch { return {}; } })();
let hashing = false;
/** hash the music files not hashed yet (one at a time, so the app stays responsive) */
async function hashTracks() {
  if (hashing || !crypto.subtle) return;
  hashing = true;
  try {
    for (const p of themePacks()) {
      const files = new Set(songsOf(p.theme).map(r => r.split('#')[0]));
      for (const f of files) {
        const k = p.id + '/' + f;
        const rev = String(packRev(p));
        if (fileHash[k]?.startsWith(rev + '|')) continue; // a new version of a pack may have other music
        // stored files are linked by their content hash: no need to read them
        let sum = await storage.assetHash(p.id, f).catch(() => undefined);
        if (!sum) {
          const d = await storage.loadAsset(p.id, f).catch(() => undefined);
          if (!d) continue;
          sum = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', d as BufferSource)), b => b.toString(16).padStart(2, '0')).join('');
          await new Promise(r => setTimeout(r, 50));
        }
        fileHash[k] = rev + '|' + sum.slice(0, 16);
        try { localStorage.setItem(HASH_KEY, JSON.stringify(fileHash)); } catch { /* full */ }
      }
    }
    // files stored before linking: linked once, so copies in several games take the space of one
    if (!localStorage.getItem('momogram.assetsLinked')) {
      await storage.linkAssets();
      localStorage.setItem('momogram.assetsLinked', '1');
    }
  } finally { hashing = false; }
}
/** what a track sounds like: equal for the same song in different games */
function trackKey(packId: string, ref: string): string {
  const [file, seq] = ref.split('#');
  return (fileHash[packId + '/' + file]?.split('|')[1] ?? packId + '/' + file) + (seq ? '#' + seq : '');
}
const idKey = (id: string) => { const i = id.indexOf('/'); return i < 0 ? id : trackKey(id.slice(0, i), id.slice(i + 1)); };
/** one entry per song (the first game that has it) */
function uniqTracks(list: Track[]): Track[] {
  const seen = new Set<string>();
  return list.filter(x => { const k = trackKey(x.pack.id, x.ref); if (seen.has(k)) return false; seen.add(k); return true; });
}
/** the games that have this song */
function gamesWith(id: string): Pack[] {
  const k = idKey(id);
  return themePacks().filter(p => songsOf(p.theme).some(ref => trackKey(p.id, ref) === k));
}

let lastTrack = '';
/** music while playing: random from this game (default), random from all games, or the game's main track */
function playMusicFor(pack: Pack) {
  themeRoot(packColors(pack));
  let pool: Track[];
  if (settings.musicMode === 'fixed') pool = packTracks(pack).slice(0, 1);
  else if (settings.musicMode === 'random-all' || !packTracks(pack).length) pool = themePacks().flatMap(packTracks); // games without music borrow
  else pool = packTracks(pack);
  pool = uniqTracks(pool);
  if (!pool.length) { Snd.stop(); return; }
  const choices = pool.length > 1 ? pool.filter(x => trackKey(x.pack.id, x.ref) !== lastTrack) : pool;
  const tr = choices[Math.floor(Math.random() * choices.length)];
  lastTrack = trackKey(tr.pack.id, tr.ref);
  Snd.playPack(tr.pack.id, tr.ref);
}

/** colours of the pack's original game (or null for MomoGram's own), with its board graphics when it has them */
function packColors(pack: Pack | null, exact = false, key?: string): ThemeColors | null {
  if (!settings.packColors && !exact) return null;
  if (!pack) return null;
  // the game's chosen design (Options), or `key`
  let d: Design = { pack, key: key ?? '' };
  // one design for every game (Options): that one, while its game is still there; "random": the one rolled for
  // the puzzle being played (menus keep the game's own)
  if (settings.designPack === RANDOM_DESIGN && !exact) { if (rolled && rolled.pack === pack.id) d = rolled.design; }
  else if (settings.designPack && !exact) d = designOf(settings.designPack) ?? d;
  const pal = designPalette(d);
  if (!pal) return null;
  const c = themeColors(pal);
  const sp = skins.get(d.pack.id.replace(MODE_SUFFIX_RE, ''));
  if (sp) c.board = { ...c.board, sprites: sp };
  return c;
}

/** the board graphics of packs with a skin (see PackTheme.skin), once loaded */
const skins = new Map<string, Sprites>();
function makeSprites(cell: number, pics: Map<string, { w: number; h: number; rgba: Uint8Array }>, tint?: boolean): Sprites | null {
  const one = (key: string): Sprite | undefined => {
    const p = pics.get(key);
    if (!p || !p.w || !p.h || p.rgba.length !== p.w * p.h * 4 || p.w > 512 || p.h > 512) return undefined;
    const c = document.createElement('canvas');
    c.width = p.w; c.height = p.h;
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(p.rgba), p.w, p.h), 0, 0);
    // a filled cell or ✕ is drawn centred on its cell. Some games keep the visible part off-centre in its picture
    // (My Nintendo Picross: Zelda's ink blot sits in the top left): that part is moved to the middle.
    if (key === 'fill' || key === 'cross') {
      let x0 = p.w, y0 = p.h, x1 = -1, y1 = -1;
      for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (p.rgba[(y * p.w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const dx = Math.round((p.w - (x1 - x0 + 1)) / 2 - x0), dy = Math.round((p.h - (y1 - y0 + 1)) / 2 - y0);
      if (x1 >= 0 && (Math.abs(dx) >= 1 || Math.abs(dy) >= 1)) {
        const m = document.createElement('canvas');
        m.width = p.w; m.height = p.h;
        m.getContext('2d')!.drawImage(c, dx, dy);
        return { img: m, w: p.w, h: p.h };
      }
    }
    return { img: c, w: p.w, h: p.h };
  };
  const fill = one('fill'), cross = one('cross'), cursor = one('cursor');
  if (!(fill || cross || cursor) || !(cell > 0 && cell < 256)) return null;
  const digits = { n: new Map<number, Sprite>(), d: new Map<number, Sprite>(), c: new Map<number, Sprite>() };
  for (const k of pics.keys()) {
    const m = /^([ndcw])(\d{1,2})$/.exec(k);
    // (a solid square is no number: the 3DS games' sheets have one right after the 15, read as the 16 – the number is then
    // put together from its digits)
    const g = m && !(+m[2] > 9 && isSolid(pics.get(k)!)) ? one(k) : undefined;
    // w: white digits (tint), used for every state
    if (g && m?.[1] === 'w') g.tint = true;
    if (m && g) for (const st of m[1] === 'w' ? ['n', 'd', 'c'] as const : [m[1] as 'n' | 'd' | 'c']) digits[st].set(+m[2], g);
  }
  return { cell, fill, cross, cursor, tint: !!tint, digits: digits.n.size ? digits : undefined };
}

/** a game's look and one of its tracks ('menu', 'clear' …) */
function usePack(pack: Pack | null, role: 'menu' | 'play' | 'clear', loop = true) {
  themeRoot(packColors(pack));
  if (role === 'menu') return menuMusic(pack);
  // several songs for a role: one of them at random
  const refs = roleSongs(pack?.theme, role).filter(r => pack && !isOff(pack, r));
  const ref = refs[Math.floor(Math.random() * refs.length)];
  if (pack && ref && settings.packMusic) Snd.playPack(pack.id, ref, loop);
}

/** readable name of a track ref: "stage_jazz_SEQ" → "stage jazz", "Bgm_Home.bcstm" → "Bgm Home", "x#gb:5" → "Song 5" */
function trackName(ref: string): string {
  const [file, seq] = ref.split('#');
  const m = seq?.match(/^(gb|spc|snes):(\d+)/i);
  if (m) return t('songN', { n: m[1] === 'gb' ? +m[2] : (+m[2] & 0x3f) + 1 });
  return (seq ?? file).replace(/\.(bcstm|sdat|gbsnd|spc|ogg)$/i, '').replace(/_SEQ$/i, '').replace(/[_-]+/g, ' ').trim();
}

/** "♪ track · game" on the home screen; a tap skips, a long press edits this song the way the sound test does */
function nowPlaying(): HTMLElement {
  let hold = 0, held = false;
  const el = h('button', { class: 'now-playing', title: t('skipTrack'), onClick: () => {
    if (held) { held = false; return; }
    const cur = idKey(Snd.current());
    const pool = uniqTracks(themePacks().flatMap(p => [...menuTracks(p), ...packTracks(p)])).filter(x => trackKey(x.pack.id, x.ref) !== cur);
    if (!pool.length) return;
    const tr = pool[Math.floor(Math.random() * pool.length)];
    Snd.playPack(tr.pack.id, tr.ref);
  } });
  const arm = () => { held = false; window.clearTimeout(hold); hold = window.setTimeout(() => { held = true; songMenu(); }, 520); };
  el.addEventListener('pointerdown', arm);
  el.addEventListener('pointerup', () => window.clearTimeout(hold));
  el.addEventListener('pointercancel', () => window.clearTimeout(hold));
  el.addEventListener('pointerleave', () => window.clearTimeout(hold));
  const show = (id: string) => {
    const i = id.indexOf('/'), pack = themePacks().find(p => p.id === id.slice(0, i));
    el.hidden = !id || !pack;
    // the same song in other games: "<game title> +4"
    const others = id && pack ? gamesWith(id).filter(p => p.id !== pack.id).length : 0;
    el.title = id && pack && others ? t('skipTrack') + '\n' + gamesWith(id).map(p => pickAny(p.title, packLang())).join(', ') : t('skipTrack');
    el.replaceChildren(h('span', { class: 'np-note' }, '♪'), h('b', {}, id ? trackName(id.slice(i + 1)) : ''), h('small', {}, pack ? pickAny(pack.title, packLang()) + (others ? ` +${others}` : '') : ''), h('span', { class: 'np-skip' }, '⏭'));
  };
  // drawn at once (the element isn't on the page yet), then on every change while it is shown
  show(Snd.current());
  const on = (id: string) => { if (el.isConnected) show(id); else Snd.offChange(on); };
  queueMicrotask(() => Snd.onChange(on));
  return el;
}

/** title and menu tracks of a game */
function menuTracks(pack: Pack): Track[] {
  if (!pack.theme || !settings.packMusic) return [];
  return [...new Set([...roleSongs(pack.theme, 'title'), ...roleSongs(pack.theme, 'menu')].filter(r => !isOff(pack, r)))].map(ref => ({ pack, ref }));
}

/**
 * Menu music: a random title / menu track — from the game whose screens are open (unless "random from all
 * games" is set), on the home screen from all games. A track that fits keeps playing between menus.
 */
function menuMusic(pack: Pack | null = null, fresh = false) {
  let pool = pack && settings.musicMode !== 'random-all' ? menuTracks(pack) : [];
  if (!pool.length) pool = themePacks().flatMap(menuTracks);
  if (!pool.length) { Snd.stop(); return; }
  // the same song from another game also fits: it keeps playing
  const cur = idKey(Snd.current());
  if (!fresh && pool.some(x => trackKey(x.pack.id, x.ref) === cur)) return;
  pool = uniqTracks(pool);
  if (fresh && pool.length > 1) pool = pool.filter(x => trackKey(x.pack.id, x.ref) !== cur);
  const tr = pool[Math.floor(Math.random() * pool.length)];
  Snd.playPack(tr.pack.id, tr.ref);
}

// ---------------------------------------------------------------- daily nonogram

/** seeded random numbers (the same daily selection all day) */
function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; }; }

/** every plain puzzle of the visible games (never Mega/Color views — Daily and Random ignore the mode switch) */
function puzzlePool(stable = false, mode: Mode = 'normal'): Array<{ pack: Pack; lv: PackLevel; i: number }> {
  const out: Array<{ pack: Pack; lv: PackLevel; i: number }> = [];
  // the puzzles of the mode that is on (their ids carry the mode, so a solve counts there)
  const hidden = libPrefs().hidden;
  let packs = [STARTER, ...ctx.packs].map(p => viewOf(p, mode)).filter(p => p.levels.length && !hidden.includes(p.id));
  // the daily puzzles must not change when the library is arranged differently: then the packs go by id
  if (stable) packs = packs.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  for (const p of packs) for (const lv of p.levels) lv.puzzles.forEach((z, i) => { if (z.rows.some(r => r.includes('#'))) out.push({ pack: p, lv, i }); });
  return out;
}

/** the longer side: 5×5, 10×10, 15×15, or bigger */
function sizeBucket(rows: string[]): 5 | 10 | 15 | 0 {
  let w = 0;
  for (const r of rows) if (r.length > w) w = r.length;
  const m = Math.max(w, rows.length);
  return m <= 5 ? 5 : m <= 10 ? 10 : m <= 15 ? 15 : 0;
}

/** n puzzles of a size, drawn at random. The daily categories use this; the random picker stays on difficulty. */
function drawBySize(rand: () => number, bucket: 5 | 10 | 15 | 0, n: number, skip = new Set<string>(), stable = false, mode: Mode = curMode()) {
  // the size first, then the picks (a rare size in a big library is found every time, not by luck)
  const pool = puzzlePool(stable, mode).filter(e => sizeBucket(e.lv.puzzles[e.i].rows) === bucket);
  const out: Array<{ pack: Pack; lv: PackLevel; i: number }> = [];
  while (out.length < n && pool.length) {
    const k = Math.floor(rand() * pool.length);
    const e = pool[k]; pool[k] = pool[pool.length - 1]; pool.pop();
    const key = e.lv.puzzles[e.i].rows.join('/');
    if (skip.has(key)) continue;
    out.push(e); skip.add(key);
  }
  return out;
}

/** a short id for a puzzle's pattern (FNV-1a, 2 × 32 bit) */
function patternId(rows: string[]): string {
  let a = 0x811c9dc5, b = 0x01000193 ^ rows.length;
  for (const ch of rows.join('/')) { const c = ch.charCodeAt(0); a = Math.imul(a ^ c, 0x01000193) >>> 0; b = Math.imul(b ^ c, 0x5bd1e995) >>> 0; }
  return a.toString(36) + b.toString(36);
}

export const fromText = (e: { pack: Pack; lv: PackLevel }) => `${pickAny(e.pack.title, packLang())} · ${pickAny(e.lv.title, packLang())}`;

/**
 * Daily puzzles solved before they counted in their own game too (MomoGram < 0.13): find the game's puzzle by
 * its pattern and record the solve there. Runs once per profile and game list change; does nothing twice.
 */
let dailyChecked = '';
function dailyToGames() {
  const done = packProgress('daily').filter(([, p]) => p.cleared && p.best !== undefined);
  // the plain puzzles only: a daily solve isn't a solve of the Mega or Color puzzle of the same picture
  const packs = [STARTER, ...ctx.packs].map(plainView);
  const key = activeProfile().id + ':' + packs.length + ':' + done.length;
  if (!done.length || key === dailyChecked) return;
  dailyChecked = key;
  const byPattern = new Map<string, [string, string]>();
  for (const pk of packs) if (pk.id !== 'daily') for (const lv of pk.levels) for (const pz of lv.puzzles) {
    const k = patternId(pz.rows);
    if (!byPattern.has(k)) byPattern.set(k, [pk.id, pz.id]);
  }
  let left = 0;
  for (const [id, p] of done) {
    const m = id.match(/^daily-\d+-(.+)$/), target = m && byPattern.get(m[1]);
    // the oldest daily ids name no picture: nothing to move them to
    if (!target) { if (m && m[1].length > 6) left++; continue; }
    if (getProgress(target[0], target[1]).cleared) continue;
    const rules = (['platinum', 'free', 'hard', 'normal', 'easy'] as const).find(r => p.times?.[r] !== undefined);
    recordClear(target[0], target[1], rules ? p.times![rules]! : p.best!, !!p.underLimit, p.medal, rules);
  }
  // every old daily solve is on its game now (daily solves are recorded there directly): the old list goes
  if (!left) resetProgress('daily');
}

/**
 * 20 puzzles a day, 5 per size (5×5 / 10×10 / 15×15 / Big), from all visible games.
 * Daily always uses Normal/Silver rules and plain (non-Mega, non-Color) pictures — document that for players.
 * Clears score once on the original puzzle via `origin` (see progressOf / solved).
 */
/** a date as YYYY-MM-DD (local) */
const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** daily puzzles whose game isn't on this device: puzzle id → the server pack it is in */
/** solves recorded since the app started (play recordings) */
let sessionSolves = 0;
const dailyNeeds = new Map<string, { pack: string; title: string; update?: boolean }>();
/** a daily puzzle's par time as the server worked it out (before the mode's factor): for puzzles not here yet */
const serverPar = new Map<string, number>();
/** extra points for a daily puzzle solved on its day, by size */
/** a daily puzzle solved on its day: this share of its points once more, on the bonus account */
export const DAILY_BONUS = 0.5;
/** the mode of the week: a quarter of every solve's points once more, on the bonus account. The same for everyone:
 *  the weeks counted from Monday 2024-01-01, the modes but Normal in turn */
export const WEEK_BONUS = 0.25;
export function weekMode(d = new Date()): Mode {
  const days = Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(2024, 0, 1)) / 86400000);
  const list = MODES.filter(m => m !== 'normal');
  return list[((Math.floor(days / 7) % list.length) + list.length) % list.length];
}
/** the rainbow: all of a size of today's daily solved that day (one puzzle of every mode, wherever played); more for
 *  the bigger ones (ten 10×10 are far more work than ten 5×5). Once a day, its highest size: not added up */
export const RAINBOW_BONUS: Record<string, number> = { s5: 25, s10: 75, s15: 150, big: 250 };
/** today's daily, per size: how many of its puzzles are solved today (their daily bonus taken), and the rainbow */
function rainbowState() {
  const today = dayKey(new Date()), log = bonusLog();
  // (the rainbow of a day is one bonus: its highest size reached)
  const had = log[`${today}|rainbow/day`] ?? 0;
  return (todayDaily?.date === today ? todayDaily.sizes : []).map(x => {
    const done = x.origins.filter(o => log[`${today}|${o}`]).length, bonus = RAINBOW_BONUS[x.size] ?? 0;
    return { size: x.size, title: x.title, n: x.origins.length, done, bonus, got: done === x.origins.length && x.origins.length > 0 && had >= bonus,
      modes: x.origins.map(o => ({ m: modeOf(o), ok: !!log[`${today}|${o}`] })) };
  });
}
/** the rainbow itself, drawn: pale until a size of the day is done */
function rainbowArt(): Element {
  const tpl = document.createElement('template');
  const c = ['#e8433a', '#f39a2c', '#e8c21a', '#3cb557', '#1f9be0', '#8a52c8'];
  tpl.innerHTML = `<svg class="rb-art" viewBox="0 0 300 120" aria-hidden="true">${c.map((k, i) => `<path style="--i:${i}" pathLength="1" d="M${18 + i * 11} 119 A${132 - i * 11} ${108 - i * 11} 0 0 1 ${282 - i * 11} 119" stroke="${k}" stroke-width="10.6" fill="none"/>`).join('')}</svg>`;
  return tpl.content.firstElementChild!;
}
/** the daily's page: the rainbow with today's bonus, a card per size (a cell per puzzle, in its mode's colour once
 *  solved today), the mode of the week. An earlier day: the cards only */
function dailyPage(pack: Pack, levels: PackLevel[], open: (lv: PackLevel) => void): HTMLElement {
  const today = !!dailyDate && dailyDate === dayKey(new Date());
  const r = today ? rainbowState() : [], wm = weekMode();
  const best = r.filter(x => x.n && x.done === x.n).sort((a, b) => b.bonus - a.bonus)[0];
  const most = Math.max(0, ...r.map(x => x.bonus));
  const card = (lv: PackLevel) => {
    const x = r.find(q => lv.id.endsWith('-' + q.size));
    const cells = x ? x.modes : lv.puzzles.map(z => ({ m: modeOf(z.id), ok: !!progressOf(pack, z).cleared }));
    const done = cells.filter(c => c.ok).length, full = done === cells.length && done > 0;
    const which = h('span', { class: 'dz-cells' }, ...cells.map(c => h('i', { class: c.ok ? 'ok ms-' + c.m : '', title: modeLabel(c.m) })));
    return h('button', { class: 'daily-size' + (full ? ' full' : ''), onClick: () => open(lv) },
      h('b', {}, pickAny(lv.title, packLang())), which,
      h('span', { class: 'dz-line' }, h('span', {}, full ? t('sizeDone') : `${done} / ${cells.length}`), x && !blind() ? h('em', {}, '🌈 +' + x.bonus) : null));
  };
  return h('div', { class: 'daily-page' },
    r.length && !blind() ? h('div', { class: 'rb-hero' + (best ? ' got' : '') }, rainbowArt(), h('b', {}, best ? '+' + best.bonus : t('upTo', { n: most })), h('p', {}, t('rainbowHelp'))) : null,
    h('div', { class: 'daily-sizes' }, ...levels.map(card)),
    blind() ? null : h('div', { class: 'week-card ms-' + wm, title: t('weekModeHelp') }, tinyArt(wm), h('span', { class: 'wk-text' }, h('small', {}, t('weekMode')), h('b', {}, modeLabel(wm))), h('span', { class: 'wm-pts' }, '+' + Math.round(WEEK_BONUS * 100) + ' %')));
}

/**
 * The daily: 40 puzzles a day, per size (5×5 / 10×10 / 15×15 / Big) one of every mode. With a server: picked from the
 * server's draw of each mode (the same for every player, any earlier day too: calendar); otherwise drawn on this device.
 * Clears score once on the original puzzle via `origin` (see progressOf / solved); on its day with a bonus.
 */
/** on the daily button: the bonus there is to win, or what today's daily puzzles brought so far */
function dailyBonusChip(): HTMLElement {
  const today = dayKey(new Date()) + '|';
  let got = 0;
  // (the daily holds puzzles of every mode: all of today's bonus)
  for (const [k, v] of Object.entries(bonusLog())) if (k.startsWith(today) && typeof v === 'number') got += v;
  return h('small', { class: 'bonus-chip', title: t('dailyBonusHelp') }, got ? t('bonusGot', { n: got }) : t('bonusOffer', { n: Math.round(DAILY_BONUS * 100) }));
}
let dailyBusy = false;
async function daily(date = dayKey(new Date())) {
  // one at a time (a second tap waits for the first), with a note when the server takes a moment
  if (dailyBusy) return;
  dailyBusy = true;
  const gen = navGen;
  const note = setTimeout(() => toast('⏳ ' + t('daily') + ' …'), 400);
  try { await dailyNow(date, gen); } finally { dailyBusy = false; clearTimeout(note); hideToast(); }
}
/** a daily puzzle as the server sent it, as played here (from this device's copy of its game, or downloaded first) */
function dailyPuzzle(e: Sync.DailyEntry, mode: Mode, seed: number, size: number): PackPuzzle & { sure?: boolean } {
  const sfx = modeSuffix(mode);
  // (the whole game: a Mega or colour daily can be one of its Mega-only or colour-only puzzles)
  const plain = new Map([STARTER, ...ctx.packs].map(p => [p.id, p] as const));
  // a game the server still has under an older id (an importer now makes it under a new one, see
  // Importer.replaces): the puzzle is played from the new game, found by its picture
  const replaced = replacedPackIds();
  const sz = { size };
      let packId = e.pack, puzzleId = e.puzzle;
      let mine = plain.get(e.pack), lv = mine?.levels.find(l => l.id === e.level), z = lv?.puzzles.find(q => q.id === e.puzzle);
      // (the game here may keep it in another folder)
      if (mine && !z) for (const l of mine.levels) { const q = l.puzzles.find(x => x.id === e.puzzle); if (q) { lv = l; z = q; break; } }
      const now = replaced[e.pack];
      if (!z && now && plain.get(now)) {
        // the game under its new id: the puzzle by its picture (older answers) or by its id
        const np = plain.get(now)!, key = e.rows?.join('/');
        for (const l of np.levels) { const q = l.puzzles.find(x => key ? x.rows.join('/') === key : x.id === e.puzzle); if (q) { mine = np; lv = l; z = q; packId = np.id; puzzleId = q.id; break; } }
      }
      // its id: by its picture when the answer brought it (older servers: so played days keep their ids), else by
      // where it is – the same before and after the game is downloaded
      const id = `daily-${seed}-${e.rows ? patternId(e.rows) : patternId([`${e.pack}/${e.puzzle}`])}` + sfx;
      const title = pickAny((e.title ?? { en: e.pack }) as Partial<Record<Lang, string>>, packLang());
      // the game isn't here, or this copy of it doesn't have the puzzle (an older version): it is downloaded first.
      // Never played from the empty stand-in board (that would count as solved at once).
      if (!mine || !z) dailyNeeds.set(id, { pack: now ?? e.pack, title, update: !!mine }); else dailyNeeds.delete(id);
      if (typeof e.par === 'number') serverPar.set(id, e.par);
      // the picture: from this device's copy of the game; until it is downloaded an empty board of its size
      const w = e.w ?? (e.rows ? Math.max(...e.rows.map(r => r.length)) : z?.width ?? (sz.size || 20)), hgt = e.h ?? e.rows?.length ?? z?.height ?? w;
      const rows = z?.rows ?? e.rows ?? Array.from({ length: hgt }, () => '.'.repeat(w));
      return { ...(z ?? {}), ...(e.color ? { color: e.color, colorGame: e.colorGame } : {}), ...(e.mega ? { mega: e.mega } : {}), ...(e.sure ? { sure: true } : {}), ...(typeof e.mx === 'string' && VARIANT_OF[mode] ? { mx: { [VARIANT_OF[mode]!]: e.mx } } : {}),
        id, width: z?.width ?? w, height: z?.height ?? hgt, rows, name: undefined,
        from: mine && lv ? fromText({ pack: mine, lv }) : title, origin: `${packId}/${puzzleId}` + sfx } as PackPuzzle;
}
/** whether this device can play a daily puzzle in its mode (an older server's draw can hold any puzzle; colour
 *  pictures of older packs are checked here) */
const dailyPlayable = (z: PackPuzzle & { sure?: boolean }, mode: Mode) => z.sure ? true : mode === 'color' ? CHECKS.c.test(z) : mode === 'torus' ? torusCheck(z.rows).ok : true;
const dropSure = ({ sure: _s, ...z }: PackPuzzle & { sure?: boolean }) => z as PackPuzzle;
/** a day's daily puzzles of one mode, by size (in the server's or the seeded draw's order), and whether they were
 *  drawn on this device */
async function dailyLevels(date: string, mode: Mode): Promise<{ levels: PackLevel[]; local: boolean }> {
  const seed = Number(date.replace(/-/g, ''));
  let levels: PackLevel[] = [];
  const sfx = modeSuffix(mode);
  if (Sync.account()) {
    try {
      // today's (fetched at the start) or a calendar day's draw for every mode; one mode's from an older server
      const d = (await Sync.dailyAll(date))?.[mode] ?? await Sync.daily(date, mode);
      levels = d.sizes.map(sz => dailyLevel(seed, sz.size, sz.puzzles.map(e => dailyPuzzle(e, mode, seed, sz.size)).filter(z => dailyNeeds.has(z.id) || dailyPlayable(z, mode)).slice(0, 5).map(dropSure))).filter(l => l.puzzles.length);
    } catch (e) { console.warn('daily from the server', e); }
  }
  const local = !levels.length;
  if (local) {
    // without a server (or offline): drawn from this device's games
    const rand = rng(seed), seen = new Set<string>();
    levels = ([5, 10, 15, 0] as const).map(b => dailyLevel(seed, b,
      // a daily puzzle is known by its pattern: the same puzzle has the same id on every device
      drawBySize(rand, b, 5, seen, true, mode).map(e => ({ ...e.lv.puzzles[e.i], id: `daily-${seed}-${patternId(e.lv.puzzles[e.i].rows)}` + sfx, from: fromText(e), origin: `${e.pack.id}/${e.lv.puzzles[e.i].id}`, name: undefined })))).filter(l => l.puzzles.length);
  }
  return { levels, local };
}
const dailyLevel = (seed: number, b: number, puzzles: PackPuzzle[]): PackLevel => ({ id: `daily-${seed}-${b ? 's' + b : 'big'}`, title: { [packLang()]: b ? `${b}×${b}` : t('sizeBig') }, rules: 'normal', puzzles });
/** the daily's puzzles drawn on this device (no server, offline): no bonus for them */
const dailyLocalIds = new Set<string>();
/**
 * The daily nonogram, the same in every mode: per size one puzzle of every mode's daily draw (10 per size), the same
 * for everyone that day (a seeded pick from the mode's draw). Each is played and counted in its own mode.
 */
async function dailyNow(date: string, gen: number) {
  const d = await buildDaily(date);
  dailyLocalIds.clear();
  for (const id of d.localIds) dailyLocalIds.add(id);
  return showDaily(date, gen, d.levels, d.local);
}
/** today's daily as far as it counts (served, not drawn here): per size its puzzles, by origin. A puzzle of it solved
 *  anywhere (its own game, another mode's view) is today's daily puzzle too: bonus and rainbow */
let todayDaily: { date: string; sizes: Array<{ size: string; title: string; origins: string[] }> } | null = null;
/** today's daily known (fetched quietly: at the start, on the home screen, on a puzzle's start screen), so a puzzle of
 *  it counts wherever it is solved */
let knowing = '';
function knowToday() {
  const d = dayKey(new Date());
  if (!Sync.account() || todayDaily?.date === d || knowing === d) return;
  knowing = d;
  void buildDaily(d).catch(e => console.warn('daily', e)).finally(() => { if (todayDaily?.date !== d) knowing = ''; });
}
async function buildDaily(date: string): Promise<{ levels: PackLevel[]; local: boolean; localIds: Set<string> }> {
  const r = await drawDaily(date);
  if (date === dayKey(new Date()) && !r.local) todayDaily = { date, sizes: r.levels.map(l => ({ size: l.id.slice(l.id.lastIndexOf('-') + 1), title: pickAny(l.title, packLang()),
    origins: l.puzzles.filter(z => z.origin && !r.localIds.has(z.id)).map(z => z.origin!) })) };
  return r;
}
async function drawDaily(date: string): Promise<{ levels: PackLevel[]; local: boolean; localIds: Set<string> }> {
  const seed = Number(date.replace(/-/g, ''));
  const localIds = new Set<string>();
  // the server's daily (0.67.1 and later servers): per size one puzzle of every mode, colour with candidates
  const mixed = Sync.account() ? await Sync.dailyMix(date).catch(e => { console.warn('daily from the server', e); return null; }) : null;
  if (mixed) {
    const pick = async (sz: Sync.DailyDay['sizes'][number], m: Mode) => {
      const zs = sz.puzzles.filter(e => e.mode === m).map(e => dailyPuzzle(e, m, seed, sz.size));
      if (m !== 'mega') return zs.find(z => dailyNeeds.has(z.id) || dailyPlayable(z, m));
      // Mega: the first one that has Mega numbers (a day drawn by an older server has one puzzle only: that one)
      for (const z of zs) if (z.sure || dailyNeeds.has(z.id) || await megaPlays(z)) return z;
      return zs[0];
    };
    const levels = (await Promise.all(mixed.sizes.map(async sz => dailyLevel(seed, sz.size, (await Promise.all(MODES.map(m => pick(sz, m)))).flatMap(z => (z ? [dropSure(z)] : [])))))).filter(l => l.puzzles.length);
    if (levels.length) return { levels, local: false, localIds };
  }
  // an older server (each mode's draw: one of them per mode) or none (drawn here)
  const all = await Promise.all(MODES.map(async m => ({ m, ...(await dailyLevels(date, m)) })));
  const levels = (await Promise.all(([5, 10, 15, 0] as const).map(async b => {
    const id = dailyLevel(seed, b, []).id;
    return dailyLevel(seed, b, (await Promise.all(all.map(async ({ m, levels: ls, local: loc }) => {
      const l = ls.find(x => x.id === id);
      if (!l?.puzzles.length) return [];
      const rand = rng(seed * 31 + b * 7 + MODES.indexOf(m) * 1013);
      const at = Math.floor(rand() * l.puzzles.length);
      let z = l.puzzles[at];
      if (m === 'mega') for (let k = 0; k < l.puzzles.length; k++) { const q = l.puzzles[(at + k) % l.puzzles.length]; if (dailyNeeds.has(q.id) || await megaPlays(q)) { z = q; break; } }
      if (loc) localIds.add(z.id);
      return [z];
    }))).flat());
  }))).filter(l => l.puzzles.length);
  return { levels, local: all.every(d => d.local), localIds };
}
/** the daily's list */
async function showDaily(date: string, gen: number, levels: PackLevel[], local: boolean) {
  if (!levels.length) return;
  // each size from the easiest to the hardest (by par time, in the puzzle's mode); puzzles of a game this device
  // doesn't have yet (difficulty unknown until it is downloaded) come last
  // (a puzzle not here yet: by the par time the server worked out from the pack's numbers, before the mode's factor)
  const rank = (z: PackPuzzle) => { const k = modeOf(z.id); return dailyNeeds.has(z.id) ? (serverPar.has(z.id) ? serverPar.get(z.id)! * parFactor(k) : Infinity) : puzzleRating(z.rows, k).par; };
  levels = levels.map(l => ({ ...l, puzzles: [...l.puzzles].sort((a, b) => rank(a) - rank(b) || 0) }));
  // coloured pictures of the games the puzzles come from (only those, not every game in the library)
  const from = new Set(levels.flatMap(l => l.puzzles.map(z => z.origin?.slice(0, z.origin.indexOf('/')))).filter((x): x is string => !!x));
  for (const id of from) { const p = ctx.packs.find(x => x.id === id); if (p?.theme?.pictures) await loadExtras(p).catch(e => console.warn('pictures', e)); }
  // the player went somewhere else meanwhile: the daily list doesn't jump in over it
  if (gen !== navGen) return;
  const today = date === dayKey(new Date());
  const name = t('daily');
  const pack: Pack = { format: 'momogram-pack', version: 1, id: 'daily', title: { [packLang()]: today ? name : `${name} · ${new Date(date + 'T12:00').toLocaleDateString()}` }, source: { game: 'MomoGram', platform: 'MomoGram' }, levels };
  dailyDate = date; dailyPack = pack; dailyLocal = local;
  packLevels(pack, dailyBack);
}
let dailyDate = '', dailyPack: Pack | null = null, dailyLocal = false;
const dailyBack = () => home();
/** a daily puzzle that counts with a bonus (not drawn on this device) */
const dailyServed = (id: string) => !dailyLocal && !dailyLocalIds.has(id);
/** a mode's logo on its own colour, small (any size: the CSS around it sets it) */
export function tinyArt(m: Mode): HTMLElement { const a = modeArt(m); a.classList.add('tiny-art', 'ms-' + m); return a; }

/** the calendar: an earlier day's daily puzzles */
function dailyCalendar() {
  const input = h('input', { type: 'date', max: dayKey(new Date()), min: '2024-01-01', value: dailyDate || dayKey(new Date()) }) as HTMLInputElement;
  const box = h('div', { class: 'modal' }, h('div', { class: 'card daily-cal' }, h('h2', {}, '📅 ' + t('dailyCalendar')), input,
    h('div', { class: 'row' }, h('button', { class: 'btn', onClick: () => box.remove() }, t('back')),
      h('button', { class: 'btn primary', onClick: () => { const v = input.value; box.remove(); if (/^\d{4}-\d{2}-\d{2}$/.test(v)) void daily(v); } }, t('dailyOpen')))));
  document.body.append(box);
  Gamepads.modal(box, () => box.remove(), box.firstElementChild as HTMLElement);
  input.focus();
}

/** a daily puzzle from a game this device doesn't have: download it first (asked) */
async function needPack(pz: PackPuzzle): Promise<boolean> {
  const need = dailyNeeds.get(pz.id);
  if (!need) return true;
  if (needBusy) return false;
  needBusy = true;
  try {
    // (the whole game is downloaded – puzzles, pictures and, if wanted, its music, as in the list of packs)
    const sp = await Sync.serverPacks().then(l => l.find(x => x.id === need.pack)).catch(() => undefined);
    // the server no longer has it, or has no newer version than this one: nothing to get
    if (!sp || (need.update && ctx.packs.some(p => p.id === need.pack && packRev(p) >= (sp.meta?.rev ?? 1)))) { await message(t('dailyGone', { name: need.title })); return false; }
    return await needPackGet(pz, need, sp);
  } finally { needBusy = false; }
}
let needBusy = false;
async function needPackGet(pz: PackPuzzle, need: { pack: string; title: string; update?: boolean }, sp: Sync.ServerPack): Promise<boolean> {
  const ok = await confirmDownload(t(need.update ? 'dailyNeedUpdate' : 'dailyNeedPack', { name: need.title }), t(need.update ? 'update' : 'download'), sp.music);
  if (!ok) return false;
  const note = h('p', { class: 'update-note' }, '⬇ ' + need.title + ' …');
  const box = h('div', { class: 'modal' }, h('div', { class: 'card' }, note));
  document.body.append(box);
  // (a download runs to its end: back does nothing meanwhile)
  Gamepads.modal(box, () => {}, box.firstElementChild as HTMLElement);
  try {
    await fetchServerPacks({ packs: () => ctx.packs, setPacks: ps => { ctx.packs = ps; packsChanged(); } }, [sp], text => { note.textContent = '⬇ ' + need.title + ' · ' + text; }, ok.music);
    dailyNeeds.delete(pz.id);
    return true;
  } catch (e) { void message(serverError(e)); return false; }
  finally { box.remove(); }
}

/** "Surprise me": pick a size (the daily puzzles' four), then a random puzzle of it from the whole library */
type Bucket = 5 | 10 | 15 | 0;
/** a run of "Surprise me" puzzles: "next" draws another one of the same size instead of the next in its game */
let randomRun: { bucket: Bucket; key: string; any?: boolean } | null = null;
const runKey = (pack: Pack, lv: PackLevel, i: number) => `${pack.id}/${lv.id}/${lv.puzzles[i]?.id}`;
const inRandomRun = (pack: Pack, lv: PackLevel, i: number) => randomRun?.key === runKey(pack, lv, i);
async function randomNext(bucket: Bucket, after?: string[], any = false) {
  // any: a mode drawn too (one that has a puzzle of the size); the home screen goes back to the player's mode
  const modes = any ? [...MODES].sort(() => Math.random() - 0.5) : [curMode()];
  let e: ReturnType<typeof drawBySize>[number] | undefined, m = curMode();
  for (const x of modes) { [e] = drawBySize(Math.random, bucket, 1, new Set(after ? [after.join('/')] : []), false, x); if (e) { m = x; break; } }
  if (!e) return;
  if (m !== curMode()) playIn(m);
  await loadExtras(e.pack);
  randomRun = { bucket, key: runKey(e.pack, e.lv, e.i), any };
  puzzleStart(e.pack, e.lv, e.i, home);
}

function randomPuzzle() {
  const sizes = (any: boolean): Array<[string, () => void]> => ([[5, '5×5'], [10, '10×10'], [15, '15×15'], [0, t('sizeBig')]] as const).map(([b, l]) => [l, () => { void randomNext(b, undefined, any); }]);
  choose(t('randomFrom'), [...sizes(false), ['🎲 ' + t('randomAnyMode'), () => { void choose(t('randomAnyMode'), [...sizes(true), [t('back'), () => {}]]); }], [t('back'), () => {}]]);
}

// ---------------------------------------------------------------- play

/** design "random": every puzzle a new one, out of the designs the design list shows (each look once); its
 *  board graphics are loaded before the board is shown (else the plain numbers showed first and then popped) */
let rolling = false;
function play(pack: Pack, lv: PackLevel, index: number, back: () => void, restore?: any, fresh = false) {
  // a board without a single filled cell is no puzzle (a stand-in): it would count as solved at once
  if (!lv.puzzles[index]?.rows.some(r => r.includes('#'))) { void message(t('dailyGone', { name: pickAny(pack.title, lang()) })); return; }
  if (settings.packColors && settings.designPack === RANDOM_DESIGN) {
    // a board left earlier goes on in the design it was rolled with (still there); a new one rolls
    const kept = fresh ? null : (restore ?? getBoard(pack.id, lv.id, lv.puzzles[index].id)?.state) as { design?: string } | null | undefined;
    const keptDesign = typeof kept?.design === 'string' ? designOf(kept.design) : null;
    const gs = designGroups();
    rolled = keptDesign ? { pack: pack.id, design: keptDesign } : gs.length ? { pack: pack.id, design: gs[Math.floor(Math.random() * gs.length)].design } : null;
    if (rolled && !ctx.pcks.has(rolled.design.pack.id)) {
      // (a second tap while the design loads starts nothing more; leaving meanwhile starts nothing at all)
      if (rolling) return;
      rolling = true;
      const gen = navGen;
      void loadExtras(rolled.design.pack).catch(() => {}).then(() => { rolling = false; if (gen === navGen) playNow(pack, lv, index, back, restore, fresh); });
      return;
    }
  }
  playNow(pack, lv, index, back, restore, fresh);
}
function playNow(pack: Pack, lv: PackLevel, index: number, back: () => void, restore?: any, fresh = false) {
  const pz = lv.puzzles[index];
  lastPlayed = `${pack.id}/${lv.id}/${pz.id}`;
  // a Torus puzzle is checked again when it is opened (a few ms): a pack from elsewhere must not bring one that
  // has no single solution
  if (pz.id.endsWith(TORUS) && !torusCheck(pz.rows).ok) { void message(t('torusBroken')); back(); return; }
  // a board left earlier is picked up again
  if (!restore && !fresh) restore = getBoard(pack.id, lv.id, pz.id)?.state;
  // a paused board goes on with the rules it was started with (changing the difficulty meanwhile must not turn an
  // Easy start into a Platinum solve, nor leave a Hard trial layer on a board that has no trial button)
  const saved = (restore as any)?.rules;
  const rules: PlayRules = saved === 'easy' || saved === 'normal' || saved === 'free' ? saved : rulesFor(lv);
  const board = new Board(pz.rows, rules, megaPairsOf(pz), colorOfPz(pz), pz.id.endsWith(TORUS), variantOfPz(pz));
  if (restore) board.restore(restore); else board.crossEmptyLines();
  // a trial layer only exists on Hard (older saves didn't keep their rules): drop it elsewhere, it could never be kept
  if (rules !== 'free' && board.trial) board.discardTrial();
  // on Hard, lazy stays off until this puzzle turns it on: it costs gold and platinum
  const lazyFromSave = !!(restore as any)?.usedLazy;
  board.lazy = !!settings.lazy && (rules !== 'free' || lazyFromSave);
  if (board.lazy) board.crossSolvedLines();
  // opt-in play recording (Options): every move from here on, sent when the puzzle is solved
  const recorder = settings.telemetry && Sync.account() && !(pack.id.startsWith('my-')) ? new PlayRecorder() : null;
  // the moves are always kept on the device for a debug report (debug.ts); sent only with the option above
  const debugRec = recorder ?? new PlayRecorder();
  debugRec.start = Array.from(board.cells).join(''); board.rec = debugRec.log;
  playMusicFor(pack);

  // slim status bar instead of a second screen: picture, level, LCD timer; the board gets the rest
  const timeEl = h('span', { class: 'time' }, '00:00');
  const mistakesEl = h('span', { class: 'mist' });
  const preview = h('canvas', { class: 'preview' });
  const top = h('section', { class: 'hud' },
    h('div', { class: 'hud-pic' }, preview),
    h('div', { class: 'hud-info' },
      h('div', { class: 'hud-lvl' }, h('span', { class: 'badge ' + rules }, rulesName(rules).slice(0, 1)), h('b', {}, pickAny(lv.title, packLang()) + ' · ' + levelLetter(index))),
      h('div', { class: 'hud-size' }, h('span', { class: 'hud-from' }, `${pz.width}×${pz.height} · ${pz.from ?? pickAny(pack.title, packLang())}`), mistakesEl)),
    // the mode being played: a sign, not a button to look at; a tap explains it (the clock stands meanwhile)
    h('button', { class: 'hud-mode', title: modeLabel(modeOf(pz.id)), 'aria-label': modeLabel(modeOf(pz.id)), onClick: () => modeInfo() }, tinyArt(modeOf(pz.id)), h('span', {}, modeLabel(modeOf(pz.id)))),
    h('div', { class: 'lcd' }, timeEl));
  const canvas = h('canvas', { class: 'board' });
  // bottom bar: one tool button that switches between filling and crossing out, zoom, then hints / undo / try it
  const toolBtn = h('button', { class: 'rbtn tool-toggle', title: t('fill'), 'aria-label': t('fill'), onClick: () => { setTool(view.tool === 'mark' ? lastTool : view.tool === 'fill' ? 'cross' : 'fill'); Snd.sfx(view.tool === 'cross' ? 'toolCross' : 'toolFill'); toolBuzz(view.tool); } },
    toolSwitchArt());
  // zoom: a tap zooms in or out; held and moved, the button steers the zoomed view like a joystick (the further
  // from where it was pressed, the faster)
  const lensBtn = h('button', { class: 'rbtn', title: t('zoomHold'), 'aria-label': t('zoom') }, icon('zoom'));
  {
    let start: { x: number; y: number; id: number } | null = null, stick = { x: 0, y: 0 }, steering = false, raf = 0;
    const tick = () => {
      const d = Math.hypot(stick.x, stick.y), dead = 10;
      if (d > dead) { const sp = Math.min(1, (d - dead) / 70) * 18; view.panBy(stick.x / d * sp, stick.y / d * sp); }
      raf = requestAnimationFrame(tick);
    };
    lensBtn.addEventListener('pointerdown', e => {
      board.rec?.('Z');
      start = { x: e.clientX, y: e.clientY, id: e.pointerId }; stick = { x: 0, y: 0 }; steering = false;
      lensBtn.setPointerCapture(e.pointerId);
    });
    lensBtn.addEventListener('pointermove', e => {
      if (!start || e.pointerId !== start.id) return;
      stick = { x: e.clientX - start.x, y: e.clientY - start.y };
      if (!steering && Math.hypot(stick.x, stick.y) > 12) {
        steering = true;
        if (!view.zoomed) view.toggleZoom();
        lensBtn.classList.add('on', 'steering');
        raf = requestAnimationFrame(tick);
      }
    });
    const end = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      cancelAnimationFrame(raf);
      if (!steering && e.type === 'pointerup') view.toggleZoom();
      start = null; steering = false;
      lensBtn.classList.remove('steering');
      lensBtn.classList.toggle('on', view.zoomed);
    };
    lensBtn.addEventListener('pointerup', end);
    lensBtn.addEventListener('pointercancel', end);
    // keyboard, gamepad (clicks without a pointer: detail 0)
    lensBtn.addEventListener('click', e => { if (e.detail === 0) { view.toggleZoom(); lensBtn.classList.toggle('on', view.zoomed); } });
  }
  const boardWrap = h('section', { class: 'boardwrap' }, canvas);
  const tbtn = (ico: string, label: string, fn: () => void) => h('button', { class: 'rbtn small', title: label, 'aria-label': label, onClick: fn }, icon(ico), h('small', {}, label));
  const undoBtn = tbtn('undo', t('undo'), () => undo());
  const trialBtn = rules === 'free' ? tbtn('trial', t('tryIt'), () => trialToggle()) : null;
  const trialLabel = trialBtn?.querySelector('small') ?? h('small');
  if (board.trial && trialBtn) { trialLabel.textContent = t('keep') + '?'; trialBtn.classList.add('on'); } // resumed in a trial
  // logic hints (blue clue numbers): switched in the game menu
  // (on at the start when the option says so – on Gold too, which then gives no platinum – or when this puzzle had them)
  let logicOn = settings.logicDefault || !!restore?.usedHints;
  async function setLogic(on: boolean) {
    // on Hard, the first switch-on of a puzzle costs the platinum medal: asked first
    if (on && rules === 'free' && !usedHints && !(await confirmBox(t('logicHardAsk'), t('logicHardYes')))) return false;
    // (this puzzle only: the default stays what the options say)
    logicOn = on; view.logicHints = on; if (on) usedHints = true; board.rec?.('g', on ? 1 : 0);
    view.invalidate();
    return true;
  }
  let lazyOn = board.lazy;
  async function setLazy(on: boolean) {
    // on Hard, the first switch-on costs gold and platinum: asked first. Mistakes already made it bronze.
    if (on && rules === 'free' && !usedLazy && !usedWrong && !(await confirmBox(t('lazyAsk'), t('lazyYes')))) return false;
    lazyOn = on; board.lazy = on; if (on) usedLazy = true; board.rec?.('l', on ? 1 : 0);
    settings.lazy = on; saveSettings();
    if (on) {
      board.pushUndo();
      if (!board.crossSolvedLines()) board.undo();
      updateInfo();
    }
    view.invalidate();
    return true;
  }
  const menuBtn = h('button', { class: 'rbtn hud-menu', title: t('menu'), 'aria-label': t('menu'), onClick: () => pauseMenu() }, icon('menu'));
  // third tool: the player's own marks, which stay while the rest is filled and crossed
  const markBtn = h('button', { class: 'rbtn mark-tool', title: t('mark'), 'aria-label': t('mark'), 'aria-pressed': 'false', onClick: () => toggleMark() }, icon('mark'));
  const tools = h('nav', { class: 'tools' }, h('div', { class: 'tool-main' }, toolBtn, markBtn, lensBtn), h('span', { class: 'gap' }), h('div', { class: 'tool-side' }, undoBtn, trialBtn));

  top.append(menuBtn);
  // colour puzzles: the colours to paint with, with the tools at the bottom (or beside the board in landscape),
  // each showing how many of its cells are still missing
  const palette = board.color ? h('div', { class: 'palette', role: 'radiogroup', 'aria-label': t('colorOn') }) : null;
  // the swatches are built once and only updated: rebuilding them on every timer tick swallowed taps
  // whose finger-down and finger-up fell on either side of a rebuild
  let swatches: { btn: HTMLElement; num: HTMLElement }[] = [];
  const drawPalette = () => {
    if (!palette || !board.color) return;
    toolBtn.style.setProperty('--tf', board.color.palette[view.color] ?? '#1a1a1a'); // the fill tool in the colour it paints
    if (swatches.length !== board.color.palette.length) {
      swatches = board.color.palette.map((c, k) => {
        const num = h('span', {});
        const pick = () => { if (view.color !== k) board.rec?.('c', k); view.color = k; setTool('fill'); drawPalette(); };
        const btn = h('button', {
          class: 'swatch', style: `--sw:${c}; --ink:${inkOn(c)}`, role: 'radio', title: `${k + 1}`,
          // react on finger-down: a tap that drifts a little off the small swatch still counts
          onPointerdown: (e: PointerEvent) => { if (e.button === 0) { e.preventDefault(); pick(); } },
          onClick: (e: MouseEvent) => { if (e.detail === 0) pick(); }, // keyboard
        }, num);
        return { btn, num };
      });
      palette.replaceChildren(...swatches.map(s => s.btn));
    }
    const left = board.colorsLeft();
    swatches.forEach(({ btn, num }, k) => {
      btn.classList.toggle('on', view.color === k && view.tool === 'fill');
      btn.classList.toggle('done', left[k] === 0);
      btn.setAttribute('aria-checked', String(view.color === k));
      const txt = left[k] ? String(left[k]) : '✓';
      if (num.textContent !== txt) num.textContent = txt;
    });
  };
  if (palette) tools.prepend(palette);
  // Enigma: the notes for the letters, with the tools (where the colour palette goes)
  const decoder = board.variant?.letters ? decoderBar(board, () => { view.invalidate(); board.rec?.('n'); }) : null;
  if (decoder) tools.prepend(decoder);
  screen(h('div', { class: 'play side-bottom' + (settings.toolsRight ? ' tools-right' : '') + (palette || decoder ? ' colored' : '') }, top, boardWrap, tools));
  // another screen replacing this one without its own buttons (a link, a daily that came back late): the board is
  // kept and everything of the puzzle stops (no clock running on, no keys caught on other screens)
  const leaveHere = () => { if (!finished) { if (board.elapsedMs > 0) keepBoard(); cleanup(); } };
  leaveScreen = leaveHere;
  const colors = packColors(pack);

  // finished lines (all clue numbers greyed): a soft chime for each new one
  const linesDone = () => { let n = 0; for (let y = 0; y < board.h; y++) if (board.rowDone(y).every(Boolean)) n++; for (let x = 0; x < board.w; x++) if (board.colDone(x).every(Boolean)) n++; return n; };
  let doneBefore = linesDone();
  // (play recording: the cell size when the first move is made, before any zooming)
  let cellFirst = 0;
  const view = new BoardView(canvas, board, {
    onChange: r => {
      if (!cellFirst) cellFirst = Math.round(view.cellPx * 10) / 10;
      // finished while trying something out: the trial is kept and counts
      if (board.trialSolves()) { board.commitTrial(); trialLabel.textContent = t('tryIt'); trialBtn?.classList.remove('on'); view.invalidate(); }
      const solvedNow = board.checkSolved(), done = linesDone();
      if (r === 'mistake') Snd.sfx('mistake');
      else if (!solvedNow && done > doneBefore) Snd.sfx('line');
      else if (!solvedNow) Snd.sfx(view.tool === 'cross' ? 'cross' : 'tap');
      doneBefore = done;
      updateInfo();
      if (solvedNow) solved();
    },
    // quick tool switch (Options): a tap beside the puzzle
    onFree: () => { board.rec?.('q'); if (settings.quickTool) { setTool(view.tool === 'mark' ? lastTool : view.tool === 'fill' ? 'cross' : 'fill'); Snd.sfx(view.tool === 'cross' ? 'toolCross' : 'toolFill'); toolBuzz(view.tool); } },
  });
  // a Torus puzzle starts rolled, by an amount of its own (the same for every player)
  view.startRoll(pz.origin ?? pz.id);

  view.setTheme(colors ? colors.board : null);
  // a rolled design from another game: its board graphics may still have to be loaded
  if (rolled && rolled.pack === pack.id && rolled.design.pack.id !== pack.id && !skins.has(rolled.design.pack.id)) {
    const r = rolled;
    void loadExtras(r.design.pack).then(() => { if (rolled === r) { themeRoot(packColors(pack)); view.setTheme(packColors(pack)?.board ?? null); } });
  }
  view.logicHints = logicOn;
  // medal: bronze on Easy, silver on Normal, gold on Hard, platinum on Hard without logic hints. Whether hints
  // were on at any moment of this puzzle is kept (with the saved board too), not only whether they are on at the end.
  let usedHints = logicOn || !!restore?.usedHints;
  // lazy mode at any moment of this puzzle: silver at best (bronze if the rules were Easy, or mistakes were shown)
  let usedLazy = lazyOn || lazyFromSave;
  // "show mistakes" (Normal and Hard): marks wrong cells, the medal is bronze from then on
  let usedWrong = !!(restore as any)?.usedWrong;
  view.showWrong = usedWrong && !!(restore as any)?.wrongOn;
  // roulette spins (PixELO counts each as extra time)
  let roulette = (restore as any)?.roulette ?? 0;
  if (/[?&]debug/.test(location.search)) (window as any).__today = () => todayDaily;
  if (/[?&]debug/.test(location.search)) (window as any).__play = {
    board, view,
    solve() { for (let y = 0; y < board.h; y++) for (let x = 0; x < board.w; x++) { const i = y * board.w + x; board.cells[i] = board.solution[i] ? FILL : CROSS; if (board.color) board.colors[i] = Math.max(0, board.solColor(i)); } board.touch(); view.invalidate(); if (board.checkSolved()) solved(); },
  };

  view.onLayout = () => {
    lensBtn.classList.toggle('on', view.zoomed);
    updateInfo();
  };

  let lastTool: 'fill' | 'cross' = 'fill';
  function setTool(tool: 'fill' | 'cross' | 'mark') {
    if (tool !== view.tool) board.rec?.('t', tool[0]);
    view.tool = tool;
    if (tool !== 'mark') lastTool = tool;
    markBtn.classList.toggle('on', tool === 'mark'); markBtn.setAttribute('aria-pressed', String(tool === 'mark'));
    toolBtn.classList.toggle('idle', tool === 'mark');
    // (its name says which tool it is now)
    toolBtn.setAttribute('aria-label', t(lastTool === 'cross' ? 'cross' : 'fill')); toolBtn.title = t(lastTool === 'cross' ? 'cross' : 'fill');
    if (toolBtn.classList.contains('crossing') !== (lastTool === 'cross')) {
      toolBtn.classList.add('swapping'); setTimeout(() => toolBtn.classList.remove('swapping'), 160);
    }
    toolBtn.classList.toggle('crossing', lastTool === 'cross');
    drawPalette();
    const l = lastTool === 'fill' ? t('fill') : t('cross');
    toolBtn.title = l; toolBtn.setAttribute('aria-label', l);
  }
  function toggleMark() { setTool(view.tool === 'mark' ? lastTool : 'mark'); }

  /** undo; taking back a wrong cell can finish the picture */
  function undo() {
    if (!board.undo()) return;
    showTrial(); view.invalidate(); updateInfo();
    if (board.checkSolved()) solved();
  }

  function trialToggle() {
    if (!board.trial) board.startTrial();
    // switched on by mistake, nothing tried: just off again
    else if (board.trialEmpty()) board.discardTrial();
    else {
      choose(t('tryIt'), [[t('keep'), () => board.commitTrial()], [t('discard'), () => board.discardTrial()], [t('back'), () => { /* stay */ }]]).then(() => {
        showTrial();
        view.invalidate();
        if (board.checkSolved()) solved();
      });
    }
    showTrial();
    view.invalidate();
  }
  /** the Try it button as the board is */
  function showTrial() {
    trialLabel.textContent = board.trial ? t('keep') + '?' : t('tryIt');
    trialBtn?.classList.toggle('on', !!board.trial);
  }

  function updateInfo() {
    drawPalette();
    timeEl.textContent = formatTime(Math.min(board.totalMs, 99 * 60_000 + 59_000));
    timeEl.classList.toggle('over', board.totalMs >= TIME_LIMIT);
    mistakesEl.textContent = board.mistakes ? `✕${board.mistakes}` : '';
    // live picture of the board, with the zoom frame when zoomed in
    const r = preview.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
    if (preview.width !== W || preview.height !== H) { preview.width = W; preview.height = H; }
    const pc = preview.getContext('2d')!;
    const sc = Math.min(W / board.w, H / board.h);
    pc.fillStyle = '#ffffff'; pc.fillRect(0, 0, W, H);
    const ox = (W - board.w * sc) / 2, oy = (H - board.h * sc) / 2;
    for (let y = 0; y < board.h; y++) for (let x = 0; x < board.w; x++) {
      const v = board.at(x, y);
      if (v === FILL) { pc.fillStyle = board.isTrialCell(x, y) ? '#e08a2c' : board.color ? board.color.palette[board.colorAt(x, y)] ?? '#1a1a1a' : '#1a1a1a'; pc.fillRect(ox + x * sc, oy + y * sc, Math.ceil(sc), Math.ceil(sc)); }
    }
    if (view.zoomed) {
      const v = view.visibleCells();
      pc.strokeStyle = '#f0a020'; pc.lineWidth = Math.max(2, dpr * 2);
      pc.strokeRect(ox + v.x * sc, oy + v.y * sc, v.w * sc, v.h * sc);
    }
  }

  // layout
  view.penButton = settings.penButton === 'toggle' ? 'toggle' : 'hold';
  // what a debug report (debug.ts) tells about this board
  setPlayContext(() => ({
    pack: { id: pack.id, title: pickAny(pack.title, 'en'), rev: original(pack).rev, file: original(pack).source.file, importer: (original(pack).source as any).importer, modeGen: original(pack).modeGen },
    level: { id: lv.id, title: pickAny(lv.title, 'en'), rules: lv.rules, index },
    puzzle: { id: pz.id, origin: pz.origin, w: pz.width, h: pz.height, rows: pz.rows, color: pz.color, mega: pz.mega, modes: pz.modes, torus: pz.torus, from: pz.from },
    mode: curMode(), rules, design: designNow(pack),
    board: { cells: Array.from(board.cells).join(''), colors: board.color ? Array.from((board as any).colors ?? []).join(',') : undefined, ms: board.totalMs, play: board.elapsedMs,
      mistakes: board.mistakes, solved: board.solved, lazy: board.lazy, trial: !!board.trial, tool: view.tool, zoomed: view.zoomed, roll: [view.rollX, view.rollY] },
    helps: { hints: usedHints, lazy: usedLazy, wrong: usedWrong }, resumed: !!restore,
    music: Snd.current(), moves: { start: debugRec.start, ev: debugRec.ev.slice(-500), total: debugRec.ev.length },
  }));
  const ro = new ResizeObserver(() => {
    const r = boardWrap.getBoundingClientRect();
    if (Math.floor(r.width) !== view.width || Math.floor(r.height) !== view.height) view.resize(Math.floor(r.width), Math.floor(r.height));
  });
  ro.observe(boardWrap);

  // timer. A hidden tab delays the next tick by the whole gap, so that gap must not count.
  let last = performance.now(), running = true, finished = false, away = document.visibilityState === 'hidden';
  const modeInfo = () => {
    if (finished || !running) return;
    const m = modeOf(pz.id);
    running = false;
    panel((box, close) => {
      const end = () => { close(); last = performance.now(); if (!view.spinning) running = true; };
      box.append(h('h3', { class: 'mode-info' }, tinyArt(m), modeLabel(m)), h('p', { class: 'dialog-text' }, t(m + 'Remind')), h('button', { class: 'btn primary', onClick: end }, t('ok')));
      return end;
    });
  };
  const tick = () => {
    if (finished) return;
    const now = performance.now();
    if (running && !board.solved && !away && document.visibilityState !== 'hidden') board.elapsedMs += now - last;
    last = now;
    updateInfo();
    timerId = window.setTimeout(tick, 250);
  };
  let timerId = window.setTimeout(tick, 250);
  updateInfo();

  // keyboard & gamepad
  let held: number | null = null; // painting value while A/B is held
  const key = (e: KeyboardEvent) => {
    // Esc that just closed a window (the menu) must not open the menu again
    if (e.defaultPrevented || document.querySelector('.modal')) return;
    const k = e.key;
    const dirs: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], a: [-1, 0], d: [1, 0], w: [0, -1], s: [0, 1] };
    // torus: Ctrl + arrows (or I J K L) roll the board
    const rolls: Record<string, [number, number]> = { i: [0, -1], k: [0, 1], j: [-1, 0], l: [1, 0] };
    if (board.torus && ((e.ctrlKey && dirs[k] && k.startsWith('Arrow')) || rolls[k])) { e.preventDefault(); const [dx, dy] = rolls[k] ?? dirs[k]; view.roll(dx, dy); return; }
    if (dirs[k]) { e.preventDefault(); view.moveCursor(dirs[k][0], dirs[k][1], held as any); return; }
    if ((k === 'z' || k === 'Z') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); undo(); return; }
    if ((k === 'z' || k === ' ' || k === 'Enter') && !e.repeat) { held = view.pressAtCursor(view.tool === 'mark' ? 'mark' : 'fill'); }
    else if (k === 'v' && !e.repeat) { held = view.pressAtCursor('mark'); }
    else if ((k === 'x' || k === 'Shift') && !e.repeat) { held = view.pressAtCursor('cross'); }
    else if (k === 'c') view.toggleZoom();
    else if (k === 'Escape') pauseMenu();
    else if (k === 'u') undo();
    // Enigma: N opens the code (the letters' notes)
    else if ((k === 'n' || k === 'N') && decoder) { e.preventDefault(); (decoder as any).openCode(); }
  };
  const keyUp = (e: KeyboardEvent) => { if (['z', 'x', 'v', ' ', 'Enter', 'Shift'].includes(e.key)) held = null; };
  window.addEventListener('keydown', key);
  window.addEventListener('keyup', keyUp);
  const gp = Gamepads.onPlay({
    move: (dx, dy) => view.moveCursor(dx, dy, held as any),
    a: down => { held = down ? view.pressAtCursor(view.tool === 'mark' ? 'mark' : 'fill') : null; },
    b: down => { held = down ? view.pressAtCursor('cross') : null; },
    y: () => view.toggleZoom(),
    start: () => pauseMenu(),
    l: () => undo(),
    r: () => trialBtn ? trialToggle() : toggleMark(),
    roll: (dx, dy) => view.roll(dx, dy),
    // the View / Select button: Enigma's code
    select: () => (decoder as any)?.openCode?.(),
  });

  /** keep the board as it is, to come back to (pause menu, or when the app is put away) */
  function keepBoard() {
    if (finished) return;
    saveBoard({ packId: pack.id, levelId: lv.id, puzzleId: pz.id, state: { ...board.snapshot(), rules, usedHints, roulette, usedWrong, usedLazy, wrongOn: view.showWrong,
        // (design "random": the one rolled, so the board goes on in it)
        design: settings.designPack === RANDOM_DESIGN && rolled && rolled.pack === pack.id ? designId(rolled.design) : undefined } as any,
      puzzle: pz, level: { title: lv.title, rules: lv.rules }, packTitle: pack.title });
  }
  const onHide = () => {
    away = document.visibilityState === 'hidden' || !!(window as any).__appAway;
    board.rec?.(away ? 'h' : 'v');
    last = performance.now();
    if (away && board.elapsedMs > 0) keepBoard();
  };
  const onLeave = () => { if (board.elapsedMs > 0) keepBoard(); };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', onLeave);

  /** no clock, keys or buttons any more; the board is still drawn */
  function stopPlay() {
    window.clearTimeout(rouletteWait);
    leaveScreen = null;
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', onLeave);
    finished = true;
    clearTimeout(timerId);
    window.removeEventListener('keydown', key);
    window.removeEventListener('keyup', keyUp);
    gp();
    if (board.solved) boardWrap.parentElement?.classList.add('done');
  }
  function cleanup() {
    stopPlay();
    setPlayContext(null);
    ro.disconnect();
    view.destroy();
  }

  /** the game menu: stays open for music and hints; "End" asks whether to keep the board */
  async function pauseMenu() {
    if (finished) return;
    running = false;
    board.rec?.('p');
    // "End" closes the menu and then asks what to do with the board: the clock stays stopped until that's answered
    let asking = false;
    await new Promise<void>(done => panel((box, close) => {
      const end = () => { close(); done(); };
      const btn = (label: string, fn: () => void, cls = 'btn') => { const b = h('button', { class: cls, onClick: fn }, label); return b; };
      const cap = (m: Medal) => h('span', { class: 'cap ' + m }, t('maxMedal', { m: rulesName(m === 'bronze' ? 'easy' : m === 'silver' ? 'normal' : 'free') }));
      const row = (label: string, ctl: Node, limit?: Medal | null) => h('div', { class: 'opt' }, h('div', { class: 'opt-label' }, h('span', {}, label, limit ? cap(limit) : null)), ctl);
      const sw = (label: string, on: boolean, fn: () => void) => h('button', { class: 'switch' + (on ? ' on' : ''), role: 'switch', 'aria-checked': String(on), 'aria-label': label, onClick: fn }, h('i'));
      queueMicrotask(() => box.closest('.modal')?.classList.add('sheet'));
      const draw = () => {
        box.replaceChildren(h('div', { class: 'sheet-head' }, h('h3', {}, t('pause')), h('span', { class: 'lcd' }, h('span', { class: 'time' }, formatTime(board.totalMs)))));
        const rows = h('div', { class: 'opt-card' });
        // (what a help costs is only said where it takes something away: with the medal played for now)
        rows.append(row(t('menuTips'), sw(t('menuTips'), logicOn, async () => { await setLogic(!logicOn); draw(); }), rules === 'free' ? 'gold' : null));
        rows.append(row(t('lazyOpt'), sw(t('lazyOpt'), lazyOn, async () => {
          if (!(await setLazy(!lazyOn))) return;
          if (board.solved) { end(); solved(); return; }
          draw();
        }), rules === 'free' ? 'silver' : null));
        // one look at the mistakes per attempt; the next touch on the board clears the marks and play goes on
        if (rules !== 'easy' && !usedWrong) rows.append(row(t('menuErrors'), btn(t('show'), async () => {
          if (!(await confirmBox(t(blind() ? 'wrongAskBlind' : 'wrongAsk'), t('wrongYes')))) return;
          usedWrong = true; view.showWrong = true; view.invalidate(); board.rec?.('w');
          end();
        }), 'bronze'));
        box.append(rows);
        if (board.hasMarks()) {
          box.append(h('div', { class: 'menu-row' },
            board.color ? null : btn(t('fillMarks'), () => { end(); board.pushUndo(); if (board.fillMarks()) Snd.sfx('mistake'); view.invalidate(); updateInfo(); if (board.checkSolved()) solved(); }),
            btn(t('clearMarks'), () => { end(); board.pushUndo(); board.clearMarks(); view.invalidate(); updateInfo(); })));
        }
        box.append(nowPlaying());
        const dn = designNow(pack);
        box.append(h('div', { class: 'menu-row' },
          btn('↺ ' + t('restart'), async () => { if (!(await askRestart(board.totalMs))) return; end(); cleanup(); clearBoard(pack.id, lv.id, pz.id); play(pack, lv, index, back, undefined, true); }),
          btn(t('endGame'), async () => {
            // keep the board (continue later) or throw it away: asked each time; nothing to ask about an untouched one
            let choice = 'stay' as 'save' | 'drop' | 'stay';
            if (board.elapsedMs < 3000 && board.cells.every(v => v === 0)) choice = 'drop';
            else await choose(t('endAsk'), [[t('endDrop'), () => { choice = 'drop'; }], [t('endSave'), () => { choice = 'save'; }], [t('cancel'), () => {}]]);
            if (choice === 'stay') return; // (the pause menu is still open)
            asking = true;
            end();
            if (choice === 'save') { keepBoard(); cleanup(); } else { cleanup(); clearBoard(pack.id, lv.id, pz.id); }
            back();
          })));
        box.append(h('button', { class: 'btn primary big', onClick: end }, icon('play'), h('b', {}, t('resume'))));
        // almost hidden: a debug report of this moment (the menu closes for the screenshot, the clock stays stopped)
        box.append(h('div', { class: 'sheet-foot' }, h('span', { class: 'fine' }, dn ? t('design') + ': ' + dn : ''), debugButton(() => box.closest<HTMLElement>('.modal'))));
      };
      draw();
      return end; // back: continue playing
    }));
    if (asking) return;
    board.rec?.('r');
    last = performance.now();
    running = true;
  }

  // hint roulette at a fresh start: always on Easy, as set in the options on Normal, never on Hard
  let rouletteWait = 0;
  if (!restore && rules !== 'free' && pz.width * pz.height > 25) {
    const ask = settings.hints; // asked on Easy too (the default), never on Hard
    const go = async () => {
      running = false;
      const row = Math.floor(Math.random() * board.h), col = Math.floor(Math.random() * board.w);
      await view.roulette(row, col, () => Snd.sfx('tap'));
      roulette++; board.rec?.('R');
      board.pushUndo(); board.revealHint(Math.random, row, col);
      Snd.sfx('clear');
      view.invalidate(); updateInfo();
      last = performance.now(); running = true;
    };
    if (ask === 'always') rouletteWait = window.setTimeout(() => { rouletteWait = 0; if (!finished) void go(); }, 350);
    else if (ask === 'ask') { running = false; choose(t('useHints'), [[t('yes'), () => { go(); }], [t('no'), () => {}]]).then(() => { last = performance.now(); if (!view.spinning) running = true; }); }
  }

  async function solved() {
    if (finished) return;
    finished = true;
    Snd.sfx('line');
    const under = board.totalMs < TIME_LIMIT;
    const medal: Medal = rules === 'easy' || usedWrong ? 'bronze' : rules === 'normal' || usedLazy ? 'silver' : usedHints ? 'gold' : 'platinum';
    // points and PixELO once on the original puzzle; daily UI links via origin (no second recordClear)
    // the puzzle's own mode (its id says), which is the mode its daily or random puzzle was drawn for
    const pid = pz.origin ?? pz.id;
    const mode: Mode = modeOf(pid), mega = mode === 'mega';
    // shown mistakes → Easy. Lazy on Hard → Normal. Platinum keeps its own times/rated slot (not shared with gold).
    const rr: Rules = usedWrong ? 'easy' : usedLazy && rules === 'free' ? 'normal' : medal === 'platinum' ? 'platinum' : rules;
    const { pr, par } = puzzleRating(pz.rows, mode);
    const before = localStats(mode);
    const extra = {
      rated: { pr, s: perfScore(board.totalMs, par, rr as RatedRules, { logic: usedHints, roulette }), firstMs: board.totalMs, v: RATING.version,
        pen: board.penaltyMs, mist: board.mistakes, logic: usedHints, spins: roulette, wrong: usedWrong, lazy: usedLazy, play: rules },
      pts: (p: PuzzleProgress) => bestPoints(pz.rows, mode, p, par),
    };
    const target = pz.origin ? [pz.origin.slice(0, pz.origin.indexOf('/')), pz.origin.slice(pz.origin.indexOf('/') + 1)] : [pack.id, pz.id];
    const wasRated = !willRate(getProgress(target[0], target[1]));
    const newMedal = recordClear(target[0], target[1], board.totalMs, under, medal, rr, extra);
    if (recorder) {
      sessionSolves++;
      const after = localStats(mode);
      void Sync.sendRecording({
        v: 2, app: (window as any).MOMOGRAM_VERSION, rv: RATING.version, at: nowIso(), pack: target[0], puzzle: target[1], mode, w: board.w, h: board.h,
        rows: pz.rows, color: pz.color ?? null, mega: megaPairsOf(pz), rules, counted: rr, medal, first: !wasRated, resumed: !!restore,
        start: recorder.start, ms: board.totalMs, play: board.elapsedMs, penalty: board.penaltyMs, mistakes: board.mistakes,
        hints: usedHints, lazy: usedLazy, wrong: usedWrong, spins: roulette, quickTool: !!settings.quickTool, lefty: !!settings.lefty,
        touch: navigator.maxTouchPoints || 0, screen: `${innerWidth}x${innerHeight}`,
        // (recordings v2) what can't be worked out later from the rest:
        // the variant's data (given letters, sums...); where it was played (daily: its level id, a mix: the mix)
        mx: pz.mx ?? null, daily: pack.id === 'daily' ? lv.id : null, via: pz.origin && pack.id !== 'daily' ? pack.id : null,
        // the mode of the week (more points: maybe played differently); the mode's two sentences were on the start
        // screen (always in the daily, else the mode's first ten solves)
        week: mode === weekMode(), note: pack.id === 'daily' || before.solved < 10,
        // the player's skill in this mode before the solve, and what the app showed and gave
        elo: Math.round(before.elo), rated: before.rated, par: Math.round(par * 10) / 10, pr: Math.round(pr), points: after.points - before.points,
        // how it looked and on what: the design, the cell size at the first move and at the end, the device
        design: designNow(pack) || null, cell: [cellFirst, Math.round(view.cellPx * 10) / 10],
        platform: (window as any).Capacitor ? 'android' : /Electron/.test(navigator.userAgent) ? 'desktop' : matchMedia('(display-mode: standalone)').matches ? 'webapp' : 'browser',
        dpr: Math.round(devicePixelRatio * 100) / 100,
        // when: the local time's offset (minutes east of UTC), minutes since the app started, solves this session
        tz: -new Date().getTimezoneOffset(), uptime: Math.round(performance.now() / 60000), session: sessionSolves,
        ev: recorder.ev,
      }).catch(() => { /* kept for the next one */ });
    }
    // a daily puzzle solved on its day: half its points once more, on the bonus account (store.ts addDailyBonus)
    const dm = pack.id === 'daily' ? lv.id.match(/^daily-(\d{8})-(s5|s10|s15|big)$/) : null;
    const today = dayKey(new Date());
    // (not for the draw made on this device: that's not everyone's daily, and offline anyone could pick their own)
    // (a puzzle of today's daily played somewhere else, in its own game: today's daily puzzle as well)
    const key = `${target[0]}/${target[1]}`, ofToday = todayDaily?.date === today && todayDaily.sizes.some(x => x.origins.includes(key));
    const bonus = (dm && dailyServed(pz.id) && dm[1] === today.replace(/-/g, '')) || (!dm && ofToday) ? addDailyBonus(today, target[0], target[1], points(pz.rows, mode, medal, board.totalMs, par) * DAILY_BONUS) : 0;
    const after = localStats(mode);
    // the mode of the week: a quarter of the points this solve brought, once more
    const week = mode === weekMode() && after.points > before.points ? addBonus(`${today}|week:${target[0]}/${target[1]}`, (after.points - before.points) * WEEK_BONUS, true) : 0;
    // the rainbow: with this one, today's daily solved in every mode it has
    let rainbow = 0, rainbowOf = '';
    if (bonus || ofToday) {
      // the highest size finished today; what it is worth more than the rainbow already given today
      const done = rainbowState().filter(x => x.n && x.done === x.n).sort((a, b) => b.bonus - a.bonus)[0];
      if (done) { rainbow = addDailyBonus(today, 'rainbow', 'day', done.bonus); rainbowOf = done.title; }
    }
    clearBoard(pack.id, lv.id, pz.id);
    // everything is saved already. The finished board stays until the finger is off it, and a moment longer
    stopPlay();
    let left = false;
    leaveScreen = () => { left = true; cleanup(); };
    const pause = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
    // (ten seconds at most, should the system never report the finger as lifted)
    await Promise.race([view.released(), pause(10_000)]);
    // a new tap or key goes on at once (not in the first moment: a fast player's next stroke isn't meant for this)
    let skip = () => {};
    const tapped = new Promise<void>(r => { skip = () => r(); });
    const wait = pause(SOLVED_WAIT);
    await pause(250);
    window.addEventListener('pointerdown', skip); window.addEventListener('keydown', skip);
    await Promise.race([wait, tapped]);
    window.removeEventListener('pointerdown', skip); window.removeEventListener('keydown', skip);
    if (left) return;
    cleanup();
    if (roleSongs(pack.theme, 'clear').length && settings.packMusic) usePack(pack, 'clear', false);
    else { Snd.stop(); Snd.sfx('clear'); }
    showSolved(pack, lv, index, board, under, pckOf(pack), back, medal, newMedal, { elo: after.elo - before.elo, rated: !wasRated, points: after.points - before.points, total: after.points, now: after.elo, bonus, week, rainbow, rainbowOf });
  }
}

export function medalEl(m: Medal, big = false) {
  return h('span', { class: 'medal ' + m + (big ? ' big' : ''), title: t(m) }, big ? t(m) : '');
}

/** a rainbow made: a banner and rainbow confetti over the solved screen, gone by itself (nothing to tap away) */
function rainbowParty(title: string, n: number) {
  const layer = h('div', { class: 'rb-party', 'aria-live': 'polite' },
    h('div', { class: 'rb-banner' }, h('span', { class: 'rb-arc', 'aria-hidden': 'true' }, '🌈'), h('b', {}, t('rainbowMade', { size: title })), h('span', { class: 'rb-plus' }, '+' + n)));
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const cols = ['#e8433a', '#f39a2c', '#e8c21a', '#3cb557', '#1f9be0', '#8a52c8'];
    for (let i = 0; i < 90; i++) {
      const c = h('i', { class: 'rb-bit', style: `--x:${Math.random() * 100}vw;--dx:${(Math.random() - 0.5) * 30}vw;--r:${Math.random() * 900 - 450}deg;--d:${Math.random() * 0.6}s;--t:${2.2 + Math.random() * 1.4}s;--c:${cols[i % 6]};--w:${5 + Math.random() * 6}px` });
      layer.append(c);
    }
  }
  document.body.append(layer);
  setTimeout(() => layer.classList.add('out'), 3600);
  setTimeout(() => layer.remove(), 4300);
}

function showSolved(pack: Pack, lv: PackLevel, index: number, board: Board, under: boolean, pck: PckGetter | null, back: () => void, medal?: Medal, newMedal = false,
  score?: { elo: number; rated: boolean; points: number; total: number; now: number; bonus?: number; week?: number; rainbow?: number; rainbowOf?: string }) {
  const pz = lv.puzzles[index];
  if (score?.rainbow) setTimeout(() => rainbowParty(score.rainbowOf ?? '', score.rainbow!), 450);
  const cv = h('canvas', { class: 'solved-pic' });
  const anim = new PictureAnimator(pz as any, pck, pack.id);
  const best = progressOf(pack, pz).best;
  // the next one is solved already: straight on to the next one not solved yet. Both go to the
  // puzzle's start screen, not straight into it: its mode (the daily changes it one to the next) and rules first
  const nextPr = index + 1 < lv.puzzles.length ? progressOf(pack, lv.puzzles[index + 1]) : null;
  const open = lv.puzzles.findIndex((z, k) => k > index && !progressOf(pack, z).cleared);
  const rnd = inRandomRun(pack, lv, index);
  const next = rnd ? h('button', { class: 'btn primary', onClick: () => { stop(); void randomNext(randomRun!.bucket, pz.rows, randomRun!.any); } }, '🎲 ' + t('next') + ' ›')
    : nextPr ? h('button', { class: 'btn' + (nextPr.cleared && open >= 0 ? '' : ' primary'), onClick: () => { stop(); puzzleStart(pack, lv, index + 1, back); } },
    t('next') + (nextPr.cleared ? ' ✓' : '') + ' ›') : null;
  const nextOpen = !rnd && nextPr?.cleared && open >= 0 ? h('button', { class: 'btn primary', title: t('nextOpen'), onClick: () => { stop(); puzzleStart(pack, lv, open, back); } }, `${t('puzzleNo')} ${open + 1} ›`) : null;
  screen(h('div', { class: 'solved' },
    h('div', { class: 'stamp' }, t('cleared')),
    medal ? h('div', { class: 'medal-row' + (newMedal ? ' new' : '') }, medalEl(medal, true)) : null,
    under ? h('div', { class: 'pic-frame' }, cv) : h('p', { class: 'over' }, t('overLimit')),
    h('h2', {}, pickText(pz.name, packLang()) || `${pz.width}×${pz.height}`),
    // where it is from: the game (a daily or mix puzzle's own game), its level and the puzzle's id
    h('p', { class: 'solved-from' }, (pz.from ?? `${pickAny(pack.title, packLang())} · ${pickAny(lv.title, packLang())}`) + ' · ', puzzleTag(pack, pz)),
    h('div', { class: 'result' },
      h('div', {}, t('time'), h('b', {}, formatTime(board.totalMs))),
      board.mistakes ? h('div', {}, t('penalty'), h('b', {}, '+' + formatTime(board.penaltyMs))) : null,
      best !== undefined ? h('div', {}, t('best'), h('b', {}, formatTime(best))) : null),
    score && !blind() ? h('div', { class: 'score-gain' },
      h('span', { class: 'pts' + (score.points ? ' up' : '') }, (score.points ? '+' + score.points : '±0') + ' ' + t('pointsShort')),
      score.bonus ? h('span', { class: 'pts bonus up', title: t('dailyBonusHelp') }, '+' + score.bonus + ' ' + t('bonusShort')) : null,
      score.week ? h('span', { class: 'pts bonus up', title: t('weekModeHelp') }, '+' + score.week + ' ' + t('weekBonusShort')) : null,
      score.rainbow ? h('span', { class: 'pts bonus up rainbow-pts', title: t('rainbowHelp') }, '🌈 +' + score.rainbow) : null,
      h('span', { class: 'elo' + (score.elo > 0 ? ' up' : score.elo < 0 ? ' down' : '') }, score.rated ? `${score.elo >= 0 ? '+' : ''}${score.elo} PixELO · ${score.now}` : t('unratedReplay'))) : null,
    fastestOf(pack, pz)
    // .back: the phone's/browser's back key and gamepad B go to the list instead of leaving the app
    ), h('div', { class: 'foot solved-foot' }, h('button', { class: 'btn back', onClick: () => { stop(); back(); } }, t('toList')), nextOpen ?? next));
  // menu music after the clear jingle; cancelled when the player moves on before (it would stop the next puzzle's song)
  const musicTimer = setTimeout(() => { Snd.stop(); usePack(pack, 'menu'); }, roleSongs(pack.theme, 'clear').length ? 4500 : 1500);
  let raf = 0, last = performance.now();
  const loop = () => {
    const r = cv.getBoundingClientRect();
    const size = Math.floor(Math.min(r.width, r.height)) || 192;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== size * dpr) { cv.width = size * dpr; cv.height = size * dpr; }
    const g = cv.getContext('2d')!;
    const now = performance.now();
    anim.tick(now - last); last = now;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    anim.draw(g, 0, 0, cv.width);
    raf = requestAnimationFrame(loop);
  };
  if (under) loop();
  function stop() { cancelAnimationFrame(raf); clearTimeout(musicTimer); if (leaveScreen === stop) leaveScreen = null; }
  leaveScreen = stop;
}

// ---------------------------------------------------------------- dialogs

/** yes / no */

// ---------------------------------------------------------------- packs

function editorScreen() {
  themeRoot(null);
  editorHome({
    packs: () => ctx.packs,
    setPacks: p => { ctx.packs = p.sort((a, b) => pickAny(a.title, 'en').localeCompare(pickAny(b.title, 'en'))); packsChanged(); },
    header: (title, back) => header(title, back),
    screen, home, choose,
    test: (pack, lv, i, back) => play(pack, lv, i, back),
    author: activeProfile().name,
  });
}

function packsScreen(back: () => void = home) {
  setRoute('packs');
  themeRoot(null);
  openPackManager({
    root: root(),
    packs: () => ctx.packs,
    setPacks: p => { ctx.packs = p; packsChanged(); },
    header: (title: string, right?: Node | null) => header(title, back, right),
    screen,
    openPack: (p: Pack) => openPack(p, () => packsScreen(back)),
  });
}

// ---------------------------------------------------------------- save file

/** older save files (one unnamed save, no per-pack times) → current format */
function upgradeSave(x: any): SaveFile | null {
  if (isSaveFile(x)) return x;
  if (x?.format !== 'momogram-save' || x.version !== 1) return null;
  const packs: SaveFile['packs'] = {};
  for (const [k, v] of Object.entries<any>(x.progress ?? {})) {
    const i = k.indexOf('/'), id = k.slice(0, i);
    (packs[id] ??= { updated: x.saved ?? '1970-01-01T00:00:00.000Z', progress: {} }).progress[k.slice(i + 1)] = v;
  }
  return { format: 'momogram-save', version: 2, profile: { id: 'v1-' + (x.name || 'player').toLowerCase().replace(/\W+/g, '-'), name: x.name || 'Player' }, saved: x.saved, packs, quick: x.quick ?? null, settings: x.settings };
}

/** the active profile's save: export it (compressed) and import saves from other devices */
function saveSection(): HTMLElement {
  const me = activeProfile();
  const sum = progressSummary();
  const known = new Set([STARTER.id, ...ctx.packs.map(p => p.id)]);
  const waiting = [...sum.entries()].filter(([id, n]) => n && !known.has(id) && id !== 'daily').length;
  const exportSave = () => {
    const file = me.name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-') || 'MomoGram';
    download(`${file}.momosave`, packSave(makeSave()), 'application/octet-stream');
  };
  const importFile = async () => {
    const f = await pickFile('.momosave,.json,application/octet-stream');
    if (!f) return;
    let s: SaveFile | null = null;
    try { s = upgradeSave(unpackSave(new Uint8Array(await f.arrayBuffer()))); } catch { s = null; }
    if (!s) { await message(t('notASave')); return; }
    const r = importSave(s);
    scheduleRebuild(); // solves of an older rating formula in the file are worked out again
    await message(r.created ? t('saveNewProfile', { name: r.profile }) : t('saveMerged', { name: r.profile, a: r.packsTaken, b: r.packsKept }));
    optionsScreen('save');
  };
  return h('div', { class: 'save-box' },
    h('div', { class: 'opt' }, h('span', {}, t('profile')), h('button', { class: 'btn', onClick: () => profileDialog(() => optionsScreen('save')) }, '👤 ' + me.name)),
    waiting ? h('p', { class: 'fine' }, t('saveWaiting', { n: waiting })) : null,
    h('div', { class: 'row wrap' },
      h('button', { class: 'btn primary', onClick: exportSave }, '⤓ ' + t('saveExport')),
      h('button', { class: 'btn', onClick: importFile }, '⤒ ' + t('saveImport'))),
    h('p', { class: 'fine' }, t('saveHelp', { name: me.name })));
}

export function serverError(e: any): string {
  if (e instanceof Sync.ServerError) {
    // blob truncated / hash mismatch from the wire → same wording as a damaged download
    if (e.code === 'truncated' || e.code === 'hash') return t('downloadBroken');
    const s = t('err.' + e.code);
    return s === 'err.' + e.code ? t('err.other', { code: e.code }) : s;
  }
  // plain Error from our own checks (validatePack, SHA-1, …): keep the message (incl. which file)
  const msg = String(e?.message || e || '');
  return msg || t('err.other', { code: '?' });
}

/** all lessons in one place: the three tutorials and the three technique lessons, per mode */
export function tutorialsScreen(from: () => void = () => practiceScreen()) {
  themeRoot(null);
  const back = () => tutorialsScreen(from);
  // a line per mode: its tutorial, and the techniques for harder puzzles
  const LESSON: Partial<Record<Mode, 'basic'>> = { normal: 'basic' };
  screen(header(t('tutorials'), from), h('div', { class: 'tut-lines' }, ...MODES.map(m => h('div', { class: 'tut-line' }, tinyArt(m),
    h('b', {}, modeLabel(m)),
    h('button', { class: 'btn', onClick: () => tutorialScreen(back, (LESSON[m] ?? m) as any) }, t('tutorial')),
    h('button', { class: 'btn', onClick: () => techniqueScreen(back, (m === 'normal' ? 'advanced' : m + 'Advanced') as Technique) }, t('techniques'))))));
}

/** the server: its address (this device), and the active profile's account there */
function serverSection(): HTMLElement {
  const box = h('div', { class: 'server-box' });
  const msg = h('p', { class: 'fine left server-msg' });
  const say = (s: string, bad = false) => { msg.textContent = s; msg.classList.toggle('bad', bad); };
  // the address without its "https://", which stands fixed in front of it: always HTTPS
  const url = h('input', { type: 'text', inputmode: 'url', class: 'text', placeholder: 'momo.example.com', value: Sync.serverHost(), 'aria-label': t('serverUrl'), autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement;
  url.addEventListener('input', () => { if (/^[a-z]+:\/\//i.test(url.value)) url.value = Sync.serverHost(url.value); });
  const connect = async () => {
    Sync.setServerUrl(url.value); url.value = Sync.serverHost();
    if (!url.value) { draw(); return; }
    draw();
    try { await Sync.serverInfo(); say(t('serverOk')); } catch (e) { say(serverError(e), true); }
  };
  const draw = () => {
    box.innerHTML = '';
    box.append(h('label', { class: 'field' }, h('span', {}, t('serverUrl')), h('div', { class: 'row' }, h('span', { class: 'url-box' }, h('span', { class: 'url-prefix' }, 'https://'), url), h('button', { class: 'btn', onClick: connect }, t('serverConnect')))));
    const a = Sync.account();
    if (a) {
      const st = Sync.syncState();
      const when = a.synced ? new Date(a.synced).toLocaleString() : '–';
      box.append(
        h('p', { class: 'fine left' }, '☁ ' + t('loggedIn', { name: a.name }) + ' · ' + (st.state === 'syncing' ? t('syncing') : t('syncedAt', { when }))),
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn primary', onClick: async () => { say(t('syncing')); const c = await Sync.sync(); const s = Sync.syncState(); say(s.error ? serverError(new Sync.ServerError(s.error, 0)) : t('syncedAt', { when: new Date().toLocaleString() }), !!s.error); if (c) optionsScreen('server'); else draw(); } }, '⟳ ' + t('syncNow')),
          h('button', { class: 'btn', onClick: async () => { await Sync.signOut(); draw(); } }, t('logout'))));
      if (st.error) say(serverError(new Sync.ServerError(st.error, 0)), true);
      if (a.admin) box.append(h('button', { class: 'btn ghost', onClick: () => accountsDialog() }, '👥 ' + t('accounts')));
    } else if (Sync.serverUrl()) {
      if (Sync.loggedOut()) say(t('loggedOutMsg', { name: Sync.loggedOut()! }), true);
      const name = h('input', { type: 'text', class: 'text', autocomplete: 'username', value: Sync.loggedOut() ?? activeProfile().name, 'aria-label': t('accName') }) as HTMLInputElement;
      const pass = h('input', { type: 'password', class: 'text', autocomplete: 'current-password', 'aria-label': t('accPassword') }) as HTMLInputElement;
      const invite = h('input', { type: 'text', class: 'text', placeholder: t('accInviteNote'), autocapitalize: 'off', 'aria-label': t('accInvite') }) as HTMLInputElement;
      const ask = (q: { local: string; remote: string }) => new Promise<'merge' | 'separate'>(res =>
        choose(t('mergeAsk', q), [[t('mergeYes'), () => res('merge')], [t('mergeNo'), () => res('separate')]]));
      const go = async (register: boolean) => {
        say('…');
        try {
          Sync.setServerUrl(url.value);
          await Sync.signIn(name.value.trim(), pass.value, register ? invite.value.trim() : undefined, ask);
          optionsScreen('server');
          askRecording();
        } catch (e) { say(serverError(e), true); }
      };
      box.append(
        h('label', { class: 'field' }, h('span', {}, t('accName')), name),
        h('label', { class: 'field' }, h('span', {}, t('accPassword')), pass),
        h('label', { class: 'field' }, h('span', {}, t('accInvite')), invite),
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn primary', onClick: () => go(false) }, t('login')),
          h('button', { class: 'btn', onClick: () => go(true) }, t('register'))));
    }
    box.append(msg);
  };
  draw();
  return box;
}

/** admin: the server's accounts. A new password for someone who forgot theirs, lock / unlock, delete, and new
 * accounts (with no invite code in config.php the only way in). Your own account can't be locked or deleted. */
async function accountsDialog() {
  let users: Sync.ServerUser[] = [];
  const load = async () => { try { users = await Sync.serverUsers(); return true; } catch (e) { await message(serverError(e)); return false; } };
  if (!(await load())) return;
  panel((box, close) => {
    const act = async (fn: () => Promise<unknown>, done?: string) => {
      try { await fn(); if (done) await message(done); } catch (e) { await message(serverError(e)); }
      if (await load()) draw();
    };
    const draw = () => {
      const when = (d?: string | null) => (d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '–');
      box.replaceChildren(h('h3', {}, '👥 ' + t('accounts')),
        h('div', { class: 'acct-list' }, ...users.map(u => h('div', { class: 'acct' + (u.locked ? ' locked' : '') },
          h('div', { class: 'acct-who' }, h('b', {}, (u.admin ? '★ ' : '') + u.name + (u.me ? ' (' + t('you') + ')' : '')),
            h('small', {}, (u.locked ? '🔒 ' + t('accountLocked') + ' · ' : '') + t('accountSeen', { d: when(u.seen) }))),
          h('div', { class: 'acct-actions' },
            h('button', { class: 'btn small', title: t('newPassword'), onClick: async () => {
              const pw = await askText(t('newPasswordFor', { name: u.name }), '');
              if (pw) await act(() => Sync.setPassword(u.name, pw), t('passwordSet', { name: u.name }));
            } }, '🔑'),
            u.me ? null : h('button', { class: 'btn small', title: u.locked ? t('accountUnlock') : t('accountLock'), onClick: () => act(() => Sync.lockUser(u.name, !u.locked)) }, u.locked ? '🔓' : '🔒'),
            u.me ? null : h('button', { class: 'btn small danger', title: t('accountDelete'), onClick: async () => {
              if (await confirmBox(t('accountDeleteAsk', { name: u.name }), t('accountDelete'), true)) await act(() => Sync.deleteUser(u.name));
            } }, '🗑'))))),
        h('button', { class: 'btn', onClick: async () => {
          const name = (await askText(t('accountNewName'), ''))?.trim();
          if (!name) return;
          const pw = await askText(t('newPasswordFor', { name }), '');
          if (pw) await act(() => Sync.addUser(name, pw), t('accountCreated', { name }));
        } }, '＋ ' + t('accountNew')),
        h('button', { class: 'btn primary', onClick: close }, t('ok')));
    };
    draw();
  });
}

/** switch, create, rename or delete profiles */
function profileDialog(after: () => void) {
  const me = activeProfile();
  const opts: Array<[string, () => void]> = profiles().map(p => [(p.id === me.id ? '✓ ' : '') + p.name, () => { switchProfile(p.id); }]);
  opts.push(['✚ ' + t('newProfile'), async () => { const n = await askText(t('profileName'), ''); if (n) createProfile(n); }]);
  opts.push(['✎ ' + t('renameProfile'), async () => { const n = await askText(t('profileName'), me.name); if (n) renameProfile(n); }]);
  if (profiles().length > 1) opts.push(['🗑 ' + t('deleteProfile', { name: me.name }), async () => { if (await confirmBox(t('deleteProfile', { name: me.name }) + '?', t('delete'), true)) { if (Sync.account()) await Sync.signOut(); deleteProfile(me.id); } }]);
  opts.push([t('back'), () => {}]);
  // each profile has its own settings: its language and look come along
  const settle = () => { const want = (settings.lang || navigator.language.slice(0, 2)) as Lang; setLang((want in LANG_NAMES ? want : 'en') as Lang); applyLook(); after(); };
  choose(t('profile'), opts).then(() => { settle(); if (Sync.account()) Sync.sync().then(c => { if (c) settle(); }); });
}

// ---------------------------------------------------------------- options

/** every game's songs, with what they play for; tap one to hear it */
/** where a song file comes from, for games with the songs of several releases (3DS and Switch) */
function songPlatform(ref: string): string {
  const f = ref.split('#')[0].toLowerCase();
  // .ogg is used on Switch and Android — don't label it Switch (wrong for Android packs)
  return f.endsWith('.bcstm') ? '3DS' : f.endsWith('.mp3') ? 'Android' : f.endsWith('.ogg') ? 'Ogg' : f.endsWith('.sdat') ? 'DS' : f.endsWith('.gbsnd') ? 'Game Boy' : f.endsWith('.spcsnap') ? 'Super Famicom' : '';
}

/** change where a game plays its songs (sound test): saved in the pack as a new revision, so it goes to the server */
async function editSongs(view: Pack, fn: (th: PackTheme) => void) {
  const p = original(view);
  const th: PackTheme = p.theme = { ...(p.theme ?? {}) };
  th.music = { ...(th.music ?? {}) };
  fn(th);
  for (const k of Object.keys(th.music) as Array<keyof NonNullable<PackTheme['music']>>) if (!th.music[k]) delete th.music[k];
  th.edited = Date.now();
  p.rev = newRev();
  view.theme = th; view.rev = p.rev;
  await storage.savePack(p);
}

// song lengths (streams only: sequenced music has no fixed length), kept on this device by content
const LEN_KEY = 'momogram.songLength';
const songLen: Record<string, [number, number?, number?]> = (() => { try { return JSON.parse(localStorage.getItem(LEN_KEY) || '{}'); } catch { return {}; } })();
async function lengthOf(p: Pack, ref: string): Promise<[number, number?, number?] | null> {
  const [file, seq] = ref.split('#');
  if (seq || !/\.(ogg|bcstm)$/i.test(file)) return null;
  const k = trackKey(p.id, ref);
  if (songLen[k]) return songLen[k];
  const d = await storage.loadAsset(p.id, file).catch(() => undefined);
  if (!d) return null;
  const r = /\.ogg$/i.test(file) ? oggLength(d) : bcstmLength(d);
  if (!r) return null;
  songLen[k] = r.loop ? [r.sec, r.loop[0], r.loop[1]] : [r.sec];
  try { localStorage.setItem(LEN_KEY, JSON.stringify(songLen)); } catch { /* full */ }
  return songLen[k];
}
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** role chips, off, and the broken flag with its note — shared by the sound test and the player's long-press menu */
function songTools(p: Pack, ref: string, all: Array<{ p: Pack; ref: string }>, after: () => void): HTMLElement {
  const ROLES: Array<[SongRole, string]> = [['title', t('roleTitle')], ['menu', t('roleMenu')], ['play', t('rolePlay')], ['clear', t('roleClear')]];
  const off = isOff(p, ref);
  const has = (role: SongRole) => roleSongs(p.theme, role).includes(ref);
  const everywhere = async (fn: (th: PackTheme, r: string) => void) => { for (const x of all) await editSongs(x.p, th => fn(th, x.ref)); };
  const key = trackKey(p.id, ref);
  const mark = songMark(key);
  const note = h('input', { type: 'text', class: 'text song-note', maxlength: '200', placeholder: t('songNotePh'), value: mark?.note ?? '', 'aria-label': t('songNote') }) as HTMLInputElement;
  note.addEventListener('change', () => { const m = songMark(key); setSongMark(key, { broken: !!m?.broken, note: note.value }); after(); });
  return h('div', { class: 'song-tools' },
    h('div', { class: 'chips' }, ...ROLES.map(([role, label]) => h('button', {
      class: 'chip' + (has(role) ? ' on' : ''), 'aria-pressed': String(has(role)), disabled: p === STARTER || off ? true : undefined,
      onClick: async () => {
        const on = !has(role);
        await everywhere((th, r) => { const cur = roleSongs(th, role).filter(x => x !== r); setRoleSongs(th, role, on ? [...cur, r] : cur); });
        after();
      } }, label)),
      h('button', { class: 'chip off' + (off ? ' on' : ''), title: t('songOffTitle'), 'aria-pressed': String(off), disabled: p === STARTER ? true : undefined,
        onClick: async () => { await everywhere((th, r) => { const o = new Set(th.off ?? []); if (off) o.delete(r); else o.add(r); th.off = [...o]; if (!th.off.length) delete th.off; }); after(); } }, '⊘ ' + t('songOff')),
      h('button', { class: 'chip' + (mark?.broken ? ' on broken' : ''), 'aria-pressed': String(!!mark?.broken),
        onClick: () => { const m = songMark(key); setSongMark(key, { broken: !m?.broken, note: m?.note }); after(); } }, '⚠ ' + t('songBroken'))),
    note);
}

/** long-press on the player: the current song's sound-test settings */
function songMenu() {
  const id = Snd.current();
  const i = id.indexOf('/');
  const pack = i < 0 ? undefined : themePacks().find(p => p.id === id.slice(0, i));
  if (!pack) return;
  const ref = id.slice(i + 1);
  const key = trackKey(pack.id, ref);
  const all = gamesWith(id).map(p => ({ p, ref: songsOf(p.theme).find(r => trackKey(p.id, r) === key) ?? ref }));
  panel((box, close) => {
    const host = h('div');
    const draw = () => host.replaceChildren(songTools(pack, ref, all.length ? all : [{ p: pack, ref }], draw));
    box.append(h('h3', {}, trackName(ref)), host, h('button', { class: 'btn primary', onClick: close }, t('ok')));
    draw();
  });
}

/**
 * Every song of every game, playable, one collapsible section per game. The buttons beside a song set where the
 * games play it, switch it off, or mark it broken with a note. A song that several games have is one song.
 */
function soundTest(filter: 'all' | 'once' | 'off' = 'all') {
  const body = h('div', { class: 'soundtest' });
  const sc = screen(header(t('soundTest'), () => optionsScreen('sound')), body);
  if (!settings.music || !settings.packMusic) body.append(h('p', { class: 'fine' }, t('soundTestOff')));
  const games = new Map<string, Array<{ p: Pack; ref: string }>>();
  for (const p of themePacks()) for (const ref of songsOf(p.theme)) {
    const k = trackKey(p.id, ref);
    const l = games.get(k) ?? [];
    if (!l.some(x => x.p === p)) l.push({ p, ref });
    games.set(k, l);
  }
  // what is open: systems, games, and the songs whose settings are shown (they stay open when the list is redrawn)
  const start = Snd.current(), now = themePacks().find(p => start.startsWith(p.id + '/'));
  const open = new Set<string>(now ? ['s:' + now.source.platform, 'g:' + now.id] : []);
  let search = '';
  const find = h('input', { type: 'search', class: 'pack-search', placeholder: '🔍 ' + t('search'), 'aria-label': t('search') }) as HTMLInputElement;
  find.addEventListener('input', () => { search = find.value.trim().toLowerCase(); draw(); });
  const bar = h('div', { class: 'st-bar' }), host = h('div', { class: 'st-games' });
  body.append(find, bar, host);
  let buttons: Array<[string, HTMLElement]> = [];

  /** a game's songs that the filter and the search let through */
  const songsShown = (p: Pack): string[] => {
    const seen = new Set<string>(), inTitle = !search || Object.values(p.title).some(x => x?.toLowerCase().includes(search)) || p.source.platform.toLowerCase().includes(search);
    return songsOf(p.theme).filter(ref => {
      const key = trackKey(p.id, ref);
      if (seen.has(key)) return false;
      seen.add(key);
      if (filter === 'once' && games.get(key)?.[0].p !== p) return false;
      if (filter === 'off' && !isOff(p, ref) && !songMark(key)?.broken) return false;
      return inTitle || trackName(ref).toLowerCase().includes(search);
    });
  };
  const songRow = (p: Pack, ref: string, several: boolean) => {
    const key = trackKey(p.id, ref), all = games.get(key) ?? [{ p, ref }], first = all[0].p !== p ? all[0].p : null, off = isOff(p, ref);
    const clear = roleSongs(p.theme, 'clear').includes(ref), others = all.filter(x => x.p !== p), id = 't:' + p.id + '/' + ref;
    const lenEl = h('small', { class: 'len' });
    const extra = [several ? songPlatform(ref) : '', first ? t('sameAs', { game: pickAny(first.title, packLang()) }) : others.length ? t('alsoIn', { n: others.length }) : '', songMark(key)?.note ?? ''].filter(Boolean).join(' · ');
    const playBtn = h('button', { class: 'btn track', title: others.length ? t('alsoInList') + '\n' + others.map(x => pickAny(x.p.title, packLang())).join('\n') : '',
      onClick: () => { void Snd.playPack(p.id, ref, !clear && !/jingle|jng|_j_|jg_\d/i.test(ref)); } },
      h('b', {}, '▶ ' + trackName(ref)), h('span', { class: 'song-info' }, lenEl, extra ? h('small', {}, extra) : null));
    void lengthOf(p, ref).then(l => {
      if (l && lenEl.isConnected) lenEl.textContent = mmss(l[0]) + (l[1] !== undefined && (l[1] > 0.5 || (l[2] ?? l[0]) < l[0] - 0.5) ? ` · ↻ ${mmss(l[1])}–${mmss(l[2] ?? l[0])}` : l[1] !== undefined ? ' · ↻' : '');
    });
    buttons.push([p.id + '/' + ref, playBtn]);
    const set = h('button', { class: 'btn ghost song-set' + (open.has(id) ? ' on' : ''), 'aria-label': t('settingsOf'), title: t('settingsOf'), 'aria-expanded': String(open.has(id)),
      onClick: () => { if (!open.delete(id)) open.add(id); draw(); } }, '⋮');
    return h('div', { class: 'song' + (first ? ' dup' : '') + (off ? ' is-off' : '') + (songMark(key)?.broken ? ' broken' : '') }, playBtn, set, open.has(id) ? songTools(p, ref, all, draw) : null);
  };
  /** a part that opens and closes; what is in it is only made while it is open */
  const fold = (id: string, cls: string, title: string, n: string, fill: () => Array<Node | null>, forced = false) => {
    const is = forced || open.has(id);
    return h('section', { class: cls }, h('button', { class: 'fold' + (is ? ' open' : ''), 'aria-expanded': String(is), onClick: () => { if (!open.delete(id)) open.add(id); draw(); } },
      h('b', {}, title), h('small', {}, n), h('span', { class: 'chev', 'aria-hidden': 'true' }, icon('next'))), ...(is ? fill() : []));
  };
  function draw() {
    const keep = sc.scrollTop;
    bar.replaceChildren(
      ...([['all', t('stAll')], ['once', t('stOnce')], ['off', t('stOff')]] as const).map(([f, label]) =>
        h('button', { class: 'chip' + (filter === f ? ' on' : ''), onClick: () => { filter = f; draw(); } }, label)),
      h('span', { class: 'gap' }), h('button', { class: 'btn ghost', 'aria-label': t('stop'), title: t('stop'), onClick: () => Snd.stop() }, '■'));
    buttons = [];
    const systems = new Map<string, Array<{ p: Pack; songs: string[] }>>();
    for (const p of themePacks()) {
      const songs = songsShown(p);
      if (!songs.length) continue;
      const l = systems.get(p.source.platform) ?? [];
      l.push({ p, songs }); systems.set(p.source.platform, l);
    }
    const narrow = !!search || filter === 'off';
    host.replaceChildren(...[...systems.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([name, list]) =>
      fold('s:' + name, 'opt-lines fold-group', name, String(list.length), () => list.map(({ p, songs }) => {
        const several = new Set(songsOf(p.theme).map(songPlatform)).size > 1;
        return fold('g:' + p.id, 'st-game', pickAny(p.title, packLang()), String(songs.length), () => [h('div', { class: 'tracks' }, ...songs.map(ref => songRow(p, ref, several)))], filter === 'off');
      }), narrow)));
    if (!systems.size) host.append(h('p', { class: 'fine' }, t('soundTestNone')));
    mark(Snd.current());
    sc.scrollTop = keep;
  }
  function mark(cur: string) { for (const [id, b] of buttons) b.classList.toggle('on', id === cur); }
  draw();
  const on = (id: string) => { if (body.isConnected) mark(id); else Snd.offChange(on); };
  queueMicrotask(() => Snd.onChange(on));
}

/** Options → server: the opt-in play recordings and how many the server keeps of yours. Admins can stop the
 * server taking new ones (the players' option stays; while stopped, solves are simply not kept). */
function recordingsRow(row: (label: string, ctl: Node, note?: string) => HTMLElement, toggle: (key: keyof typeof settings, after?: () => void) => HTMLElement): HTMLElement {
  const info = h('small', { class: 'rec-info' });
  const box = h('div', {}, row(t('recordOpt'), toggle('telemetry'), t('recordHelp')), h('div', { class: 'rec-line' }, info));
  void Sync.recordingCount().then(({ n, paused, total, users, per }) => {
    info.textContent = t('recordCount', { n }) + (paused ? ' · ' + t('recordPausedNote') : '');
    if (!Sync.account()?.admin) return;
    // admins: everything on the server, and per player
    if (total !== undefined) box.append(h('div', { class: 'rec-all' }, h('b', {}, t('recordAll', { n: total, users: users ?? 0 })),
      per && Object.keys(per).length ? h('small', {}, Object.entries(per).map(([who, k]) => `${who} ${k}`).join(' · ')) : null));
    // admins: the server takes recordings (on) or not (off)
    const sw = h('button', { class: 'switch' + (paused ? '' : ' on'), role: 'switch', 'aria-checked': String(!paused), onClick: async () => {
      const want = sw.classList.contains('on'); // on → pause
      try { const now = await Sync.pauseRecordings(want); sw.classList.toggle('on', !now); sw.setAttribute('aria-checked', String(!now)); info.textContent = t('recordCount', { n }) + (now ? ' · ' + t('recordPausedNote') : ''); }
      catch { info.textContent = t('scoresOffline'); }
    } }, h('i'));
    box.append(row(t('recordServerOpt'), sw, t('recordServerHelp')));
  }).catch(() => { info.textContent = ''; });
  return box;
}

type OptionsPage = '' | 'play' | 'controls' | 'look' | 'sound' | 'save' | 'server' | 'about';
/** the options: one screen with what is switched often and a line per topic (with what is set now), each topic on a
 *  short page of its own */
function optionsScreen(page: OptionsPage = '') {
  setRoute('options');
  // a choice that redraws the options keeps the place on the page (it jumped back to the top)
  const redraw = () => {
    const top = document.querySelector<HTMLElement>('.screen')?.scrollTop ?? 0;
    // (and the focus stays on the choice just made: keyboard and gamepad would start from "back" again)
    const had = (document.activeElement as HTMLElement | null)?.dataset?.k;
    optionsScreen(page);
    const sc = document.querySelector<HTMLElement>('.screen');
    if (sc) sc.scrollTop = top;
    if (had) document.querySelector<HTMLElement>(`[data-k="${CSS.escape(had)}"]`)?.focus({ preventScroll: true });
  };
  // games with the same design are offered once, as soon as their board graphics are compared
  void readDesigns().then(n => { if (n && document.querySelector('.design-pick select')) redraw(); });
  // switch, segmented choice and slider in one consistent style
  const toggle = (key: keyof typeof settings, after?: () => void) => {
    const b = h('button', { class: 'switch' + (settings[key] ? ' on' : ''), role: 'switch', 'aria-checked': String(!!settings[key]), 'data-k': String(key),
      onClick: () => { (settings as any)[key] = !settings[key]; saveSettings(); b.classList.toggle('on', !!settings[key]); b.setAttribute('aria-checked', String(!!settings[key])); after?.(); } }, h('i'));
    return b;
  };
  const seg = (key: keyof typeof settings, opts: Array<[string, string]>, after?: () => void) => h('div', { class: 'seg mini', role: 'group' }, ...opts.map(([v, l]) =>
    h('button', { class: 'segbtn' + (String(settings[key]) === v ? ' on' : ''), 'aria-pressed': String(String(settings[key]) === v), 'data-k': `${String(key)}=${v}`, onClick: () => { (settings as any)[key] = v; saveSettings(); after?.(); redraw(); } }, l)));
  const vol = (key: 'musicVolume' | 'sfxVolume', on: boolean, art: string, label: string, set: (v: number) => void, after?: () => void) => h('label', { class: 'vol' + (on ? '' : ' off') }, pix(art),
    h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: settings[key], disabled: on ? undefined : true, 'aria-label': label, 'data-k': key,
      onInput: (e: Event) => { settings[key] = +(e.target as HTMLInputElement).value; saveSettings(); set(settings[key]); }, onChange: () => after?.() }));
  const langSel = h('select', { 'aria-label': t('language'), onChange: (e: Event) => { settings.lang = (e.target as HTMLSelectElement).value as any; saveSettings(); setLang((settings.lang || navigator.language.slice(0, 2)) as Lang); redraw(); } },
    ...[['', t('langAuto')], ...(Object.entries(LANG_NAMES) as Array<[string, string]>)].map(([v, l]) => h('option', { value: v, selected: (settings.lang ?? '') === v ? true : undefined },
      v && !hasTexts(v as Lang) ? `${l} (${t('titlesOnly')})` : l)));
  const row = (label: string, ctl: Node, note?: string) => {
    // a switch or a group of choices is read out with its label (screen readers said only "switch, off")
    if (ctl instanceof HTMLElement && !ctl.getAttribute('aria-label')) ctl.setAttribute('aria-label', label);
    return h('div', { class: 'opt' }, h('div', { class: 'opt-label' }, h('span', {}, label), note ? h('small', {}, note) : null), ctl);
  };
  const show = (title: string, ...cards: Array<Node | null>) => screen(header(title, () => optionsScreen()), h('div', { class: 'options' }, ...cards));
  const card = (...rows: Array<Node | null>) => h('section', { class: 'opt-card' }, ...rows);
  const capped = (label: string, medal: string) => h('span', { class: 'cap ' + medal }, t('maxMedal', { m: label }));
  const designChoice = !settings.packColors ? 'momogram' : settings.designPack === RANDOM_DESIGN ? 'random' : settings.designPack ? 'fixed' : 'game';
  const designs = [['game', t('designGame')], ['momogram', t('designMomo')], ...(designPacks().length ? [['fixed', t('designFixed')], ['random', t('designRandom')]] : [])] as Array<[string, string]>;
  const songs: Array<[string, string]> = [['random-pack', t('musicRandomPack')], ['random-all', t('musicRandomAll')], ['fixed', t('musicFixed')]];
  // a group of choices under its label, over the full width
  const wide = (el: HTMLElement) => { el.classList.add('stacked'); return el; };
  const limited = (el: HTMLElement, chip: HTMLElement) => { el.querySelector('.opt-label > span')!.append(' ', chip); return el; };

  if (page === 'play') { show(t('secPlay'), card(
    wide(row(t('hints'), seg('hints', [['ask', t('ask')], ['always', t('always')], ['never', t('never')]]))),
    limited(row(t('logicDefault'), toggle('logicDefault')), capped(t('hard'), 'gold')),
    limited(row(t('lazyOpt'), toggle('lazy'), t('lazyHelp')), capped(t('normal'), 'silver')),
    row(t('blindOpt'), toggle('blind'), t('blindHelp')),
    row(t('unlockAll'), toggle('unlockAll')))); return; }
  // how the board is played: the tools, and what a touch gives back
  if (page === 'controls') { show(t('secControls'), card(
    row(t('toolsRight'), toggle('toolsRight')),
    row(t('quickTool'), toggle('quickTool'), t('quickToolHelp')),
    // only on a device a pen has been used on
    settings.penSeen ? (settings.penButton = settings.penButton ?? 'hold', wide(row(t('penButton'), seg('penButton', [['hold', t('penHold')], ['toggle', t('penToggle')]]), t('penButtonHelp')))) : null,
    touchDevice() ? row(t('haptics'), toggle('haptics')) : null,
    settings.sfx ? row(t('uiSounds'), toggle('uiSounds')) : null)); return; }
  if (page === 'look') { show(t('secLook'), card(
    wide(row(t('design'), h('div', { class: 'design-pick' },
      h('div', { class: 'seg mini' }, ...designs.map(([v, l]) =>
        h('button', { class: 'segbtn' + (designChoice === v ? ' on' : ''), 'data-k': 'design=' + v, onClick: () => {
          settings.packColors = v !== 'momogram';
          settings.designPack = v === 'random' ? RANDOM_DESIGN : v === 'fixed' ? (settings.designPack && settings.designPack !== RANDOM_DESIGN ? settings.designPack : designPacks()[0]?.id ?? '') : '';
          saveSettings(); redraw();
        } }, l))),
      settings.packColors && settings.designPack && settings.designPack !== RANDOM_DESIGN ? h('select', { 'aria-label': t('designPick'), onChange: async (e: Event) => {
        settings.designPack = (e.target as HTMLSelectElement).value; saveSettings();
        const d = designOf(settings.designPack); if (d) await loadExtras(d.pack);
      } }, ...designGroups().map(({ design, all }) => {
        const on = all.some(x => designId(x) === settings.designPack);
        return h('option', { value: on ? settings.designPack : designId(design), selected: on ? true : undefined, title: all.length > 1 ? all.map(designName).join(', ') : undefined },
          designName(design) + (all.length > 1 ? ` +${all.length - 1}` : ''));
      })) : null))),
    wide(row(t('megaOrbOpt'), seg('megaMark', [['none', t('megaMarkNone')], ['mark', t('megaMarkDot')], ['only', t('megaMarkOnly')]]))),
    row(t('colorAssist'), toggle('colorAssist', () => setColorAssist(settings.colorAssist === true))))); return; }
  if (page === 'sound') { show(t('secMusic'), card(wide(row(t('musicMode'), seg('musicMode', songs)))),
    settings.music ? h('button', { class: 'btn', onClick: () => soundTest() }, '♪ ' + t('soundTest')) : null); return; }
  if (page === 'save') { show(t('secSave'), card(saveSection())); return; }
  if (page === 'server') { show(t('secServer'), card(serverSection(), Sync.account() ? recordingsRow(row, toggle) : null,
    h('details', { class: 'opt-more' }, h('summary', {}, t('more')), h('p', { class: 'fine left' }, t('serverHelp'))))); return; }
  if (page === 'about') { show(t('secAbout'),
    card(h('p', { class: 'about-name' }, 'MomoGram ' + (window as any).MOMOGRAM_VERSION),
      h('details', { class: 'opt-more' }, h('summary', {}, t('secControls')), h('p', { class: 'fine left' }, t('controls'))),
      h('details', { class: 'opt-more' }, h('summary', {}, t('moreHelp')), h('p', { class: 'fine left' }, t('musicNote')), h('p', { class: 'fine left' }, t('noGameData') + ' · GPL-3.0'))),
    h('button', { class: 'btn', onClick: () => tutorialsScreen(() => optionsScreen('about')) }, '🎓 ' + t('tutorials')),
    h('button', { class: 'btn', onClick: () => galleryScreen() }, '🔍 ' + t('gallery')),
    /[?&]debug/.test(location.search) ? h('button', { class: 'btn', onClick: () => textureInspector(screen, header('3DS textures', () => optionsScreen('about'))) }, '3DS textures (debug)') : null,
    // almost hidden: a debug report (the last puzzle played is in it), and for admins the reports sent here
    h('div', { class: 'row debug-row-opt' }, debugButton(), Sync.account()?.admin ? h('button', { class: 'btn ghost debug-btn', onClick: () => void reportsDialog() }, '🐞 ' + t('debugReports')) : null)); return; }

  // ---- the overview
  const quick = (key: 'music' | 'sfx' | 'haptics', art: string, colour: string, label: string, after?: () => void) => h('button', { class: 'quick-tile' + (settings[key] ? ' on' : ''), style: `--c:${colour}`,
    role: 'switch', 'aria-checked': String(!!settings[key]), 'data-k': 'q-' + key, onClick: () => { settings[key] = !settings[key]; saveSettings(); after?.(); redraw(); } }, pix(art), h('b', {}, label), h('small', {}, t(settings[key] ? 'on' : 'off')));
  const LOOKS = ['auto', 'light', 'dark'] as const, look = (settings.look ?? 'auto') as typeof LOOKS[number];
  const line = (art: string, colour: string, label: string, value: string, go: OptionsPage) => h('button', { class: 'opt-line', 'data-k': 'p-' + go, onClick: () => optionsScreen(go) },
    pixTile(art, colour), h('b', {}, label), h('small', {}, value), h('span', { class: 'chev', 'aria-hidden': 'true' }, icon('next')));
  // the server: who is logged in and how the sync stands; after an error the reason comes with its page
  const serverLine = line('cloud', '#2f6fd0', t('secServer'), '', 'server');
  const failed = () => !!Sync.account() && Sync.syncState().state === 'error';
  serverLine.addEventListener('click', () => { if (failed()) syncErrorBox(); });
  followSync(serverLine, () => {
    const s = syncStatus(), a = Sync.account(), small = serverLine.querySelector('small')!;
    small.textContent = a ? `${a.name} · ${s.short}` : s.short || t('loggedOutShort');
    small.classList.toggle('bad', s.kind === 'bad');
  });
  screen(header(t('options'), home), h('div', { class: 'options main' },
    h('div', { class: 'quick-tiles' },
      quick('music', 'note', '#1a7fbd', t('music'), () => { if (settings.music) menuMusic(null, true); else Snd.stop(); }),
      quick('sfx', 'speaker', '#2a8a4d', t('effects')),
      h('button', { class: 'quick-tile', 'data-k': 'q-look', onClick: () => { settings.look = LOOKS[(LOOKS.indexOf(look) + 1) % 3]; saveSettings(); applyLook(); redraw(); } },
        pix('moon'), h('b', {}, t('look')), h('small', {}, t(look === 'auto' ? 'lookAuto' : look === 'light' ? 'lookLight' : 'lookDark')))),
    h('div', { class: 'vols' },
      vol('musicVolume', settings.music, 'note', t('volume'), v => Snd.setVolume(v)),
      // (letting go plays a sound at the new volume)
      vol('sfxVolume', settings.sfx, 'speaker', t('sfxVolume'), v => Snd.setSfxVolume(v), () => Snd.sfx('tap'))),
    h('section', { class: 'opt-lines' },
      line('pad', '#c4690b', t('secPlay'), settings.blind ? t('blindOpt') : settings.lazy ? t('lazyOpt') : '', 'play'),
      line('hand', '#2f9a55', t('secControls'), t(settings.toolsRight ? 'toolsRight' : 'toolsLeft'), 'controls'),
      line('palette', '#cf3f85', t('secLook'), designs.find(d => d[0] === designChoice)?.[1] ?? '', 'look'),
      line('note', '#1a7fbd', t('secMusic'), settings.music ? songs.find(x => x[0] === settings.musicMode)?.[1] ?? '' : t('off'), 'sound'),
      h('label', { class: 'opt-line' }, pixTile('globe', '#17938f'), h('b', {}, t('language')), langSel)),
    h('section', { class: 'opt-lines' },
      updateDot(h('button', { class: 'opt-line', 'data-k': 'packs', onClick: () => packsScreen(() => optionsScreen()) }, pixTile('box', '#a8642a'), h('b', {}, t('packs')), h('small', {}, String(ctx.packs.length)), h('span', { class: 'chev', 'aria-hidden': 'true' }, icon('next')))),
      h('button', { class: 'opt-line', 'data-k': 'editor', onClick: () => editorScreen() }, pixTile('pen', '#2f9a55'), h('b', {}, t('editor')), h('small'), h('span', { class: 'chev', 'aria-hidden': 'true' }, icon('next'))),
      line('man', '#8a52c8', t('secSave'), activeProfile().name, 'save'),
      serverLine,
      line('bulb', '#b98200', t('secAbout'), (window as any).MOMOGRAM_VERSION, 'about'))));
}

/**
 * Check every game at a glance (debug): per game a few puzzles, each as a half-solved board in the game's look and
 * as its solved picture. Tap a picture to look at it big (pinch, wheel or the buttons zoom; drag moves).
 */
function galleryScreen(mode: 'games' | 'designs' = 'games') {
  setRoute('check');
  const body = h('div', { class: 'gallery' });
  screen(header(t('gallery'), () => optionsScreen('about')), body);
  body.append(h('div', { class: 'seg mini gal-mode' }, ...(['games', 'designs'] as const).map(v =>
    h('button', { class: 'segbtn' + (mode === v ? ' on' : ''), onClick: () => galleryScreen(v) }, t(v === 'games' ? 'galleryGames' : 'galleryDesigns')))));
  const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); (e.target as any).__load?.(); } }, { rootMargin: '400px' });
  if (mode === 'designs') { void designGallery(body, io); return; }
  for (const pack of allPacks()) {
    const puzzles = pack.levels.flatMap(l => l.puzzles.map((z, i) => ({ l, z, i })));
    if (!puzzles.length) continue;
    const pick = [...new Set([0, Math.floor(puzzles.length / 2), puzzles.length - 1])].map(i => puzzles[i]);
    const row = h('div', { class: 'gal-row' });
    const card = h('section', { class: 'opt-card gal-card' }, h('h2', {}, pickAny(pack.title, packLang()) + ` · ${pack.source.platform}`), row);
    (card as any).__load = async () => {
      await loadExtras(pack);
      for (const { l, z } of pick) {
        const cell = h('div', { class: 'gal-item' });
        row.append(cell);
        cell.append(await boardShot(pack, z), thumbnail(z, pckOf(pack), 160, pack.id), h('small', {}, `${pickAny(l.title, packLang())} · ${z.width}×${z.height}`));
        for (const el of cell.querySelectorAll('img, canvas')) el.addEventListener('click', () => zoomView(el as HTMLElement));
      }
    };
    io.observe(card);
    body.append(card);
  }
}

/** every design once (MomoGram's, then the games'), each with a few half-solved boards: small, large, Mega */
async function designGallery(body: HTMLElement, io: IntersectionObserver) {
  await readDesigns();
  const entries: Array<{ title: string; others: string; pack: Pack; design: Design | null }> = [{ title: t('designMomo'), others: '', pack: STARTER, design: null }];
  for (const g of designGroups()) {
    // examples from a game with puzzles (a pack can be a design only)
    const src = g.all.find(d => d.pack.levels.some(l => l.puzzles.length))?.pack ?? g.design.pack;
    entries.push({ title: designName(g.design) + (g.all.length > 1 ? ` +${g.all.length - 1}` : ''), others: g.all.slice(1).map(designName).join(', '), pack: src, design: g.design });
  }
  for (const e of entries) {
    const row = h('div', { class: 'gal-row' });
    const card = h('section', { class: 'opt-card gal-card' }, h('h2', {}, e.title), e.others ? h('p', { class: 'fine' }, t('designAlso', { list: e.others })) : null, row);
    (card as any).__load = async () => {
      if (e.design) await loadExtras(e.design.pack);
      const all = e.pack.levels.flatMap(l => l.puzzles).filter(z => !colorOfPz(z));
      const bySize = [...all].sort((a, b) => a.width * a.height - b.width * b.height);
      const small = bySize.find(z => z.width >= 10) ?? bySize[0], big = bySize[bySize.length - 1];
      const mega = megaView(e.pack).levels.flatMap(l => l.puzzles).find(z => z.width >= 10 && z.width <= 15);
      for (const [z, label] of [[small, ''], [big, ''], [mega, 'Mega']] as const) {
        if (!z) continue;
        const cell = h('div', { class: 'gal-item' });
        row.append(cell);
        cell.append(await boardShot(e.pack, z, e.design), h('small', {}, `${label ? label + ' · ' : ''}${z.width}×${z.height}`));
        for (const el of cell.querySelectorAll('img')) el.addEventListener('click', () => zoomView(el as HTMLElement));
      }
    };
    io.observe(card);
    body.append(card);
  }
}

/** a picture of a puzzle's board, half solved (filled and crossed cells, greyed clues), in its game's look (or in `design`'s; null: MomoGram's) */
async function boardShot(pack: Pack, pz: PackPuzzle, design?: Design | null): Promise<HTMLImageElement> {
  const board = new Board(pz.rows, 'free', megaPairsOf(pz), colorOfPz(pz), pz.id.endsWith(TORUS), variantOfPz(pz));
  for (let y = 0; y < board.h; y++) for (let x = 0; x < board.w; x++) {
    if (y >= board.h / 2 && (x + y) % 3) continue;
    board.cells[y * board.w + x] = board.solution[y * board.w + x] ? FILL : CROSS;
  }
  board.touch();
  const cv = h('canvas') as HTMLCanvasElement;
  const host = h('div', { style: 'position:fixed;left:-2000px;top:0;width:360px;height:360px' }, cv);
  document.body.append(host);
  const view = new BoardView(cv, board, { onChange: () => {} });
  view.setTheme((design === undefined ? packColors(pack) : design ? packColors(design.pack, true, design.key) : null)?.board ?? null);
  view.resize(360, 360);
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const img = h('img', { class: 'gal-board', alt: '' }) as HTMLImageElement;
  img.src = cv.toDataURL();
  view.destroy(); host.remove();
  return img;
}

/** a picture big, with zoom (pinch, wheel, buttons) and moving by dragging */
function zoomView(src: HTMLElement) {
  const img = (src instanceof HTMLCanvasElement ? Object.assign(h('img') as HTMLImageElement, { src: src.toDataURL() }) : h('img', { src: (src as HTMLImageElement).src })) as HTMLImageElement;
  img.className = 'zoom-img';
  let k = 1, x = 0, y = 0;
  const apply = () => { img.style.transform = `translate(${x}px, ${y}px) scale(${k})`; };
  const by = (f: number) => { k = Math.max(0.5, Math.min(16, k * f)); apply(); };
  const pts = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  const stage = h('div', { class: 'zoom-stage' }, img);
  stage.addEventListener('pointerdown', e => { stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); } });
  stage.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p) return;
    if (pts.size === 1) { x += e.clientX - p.x; y += e.clientY - p.y; apply(); }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) by(d / pinch); pinch = d; }
  });
  const up = (e: PointerEvent) => { pts.delete(e.pointerId); pinch = 0; };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  stage.addEventListener('wheel', e => { e.preventDefault(); by(e.deltaY < 0 ? 1.15 : 1 / 1.15); }, { passive: false });
  const m = h('div', { class: 'modal zoom-modal' }, stage,
    h('div', { class: 'zoom-bar' },
      h('button', { class: 'btn', onClick: () => by(1 / 1.5) }, '−'),
      h('button', { class: 'btn', onClick: () => { k = 1; x = 0; y = 0; apply(); } }, '1:1'),
      h('button', { class: 'btn', onClick: () => by(1.5) }, '+'),
      h('button', { class: 'btn primary', onClick: () => m.remove() }, '✕')));
  document.body.append(m);
  Gamepads.modal(m, () => m.remove(), m.querySelector('.zoom-bar') as HTMLElement);
  // start as big as fits
  requestAnimationFrame(() => { const r = stage.getBoundingClientRect(), w = img.naturalWidth || 160, hh = img.naturalHeight || 160; k = Math.max(1, Math.min(r.width / w, r.height / hh) * 0.95); apply(); });
}

export { CROSS };
