import { Gamepads } from '../input';
// The game library on the home screen: game cards, folders, order and hidden games, update and Mega marks.
import { t } from '../i18n';
import { Pack, PackLevel, pickAny, safeColor } from '../packs/format';
import { seriesOf } from '../packs/importers/series';
import { packRev } from '../packs/io';
import { themeColors } from '../packs/theme';
import { getProgress, libPrefs, saveSettings, setLibPrefs, settings, type LibPrefs } from '../store';
export { libPrefs };
import * as Sync from '../sync';
import { confirmBox, message, panel } from './dialog';
import { icon } from './icons';
import { fetchServerPacks } from './packs';
import { allPacks, countPack, ctx, curMode, h, header, home, openPack, packHasGameMega, packLang, packsChanged, screen, serverError, themeRoot } from '../app';

// ---------------------------------------------------------------- library: folders, order, hidden games

export let libEdit = false;

/** the folder a game is shown in with the library's grouping ('' : none) */
export const libGroupKey = (p: Pack) => groupKey(p, libPrefs().group);
const groupKey = (p: Pack, mode: LibPrefs['group']) => p.id === 'momogram-starter' ? '' : mode === 'system' ? p.source.platform : mode === 'series' ? seriesOf(p) : '';

/** visible games in the player's order (hidden ones only while arranging). Pass `from` to reuse one allPacks() result. */
export function libraryPacks(includeHidden = false, from?: Pack[]): Pack[] {
  const pr = libPrefs();
  const order = new Map(pr.order.map((id, i) => [id, i]));
  const idx = (id: string) => order.get(id) ?? 1e6;
  return (from ?? allPacks()).filter(p => includeHidden || !pr.hidden.includes(p.id)).sort((a, b) => idx(a.id) - idx(b.id));
}

function megaOrb(packs: Pack[]): HTMLElement | null {
  if (curMode() !== 'mega' || settings.megaMark !== 'mark' || !packs.some(packHasGameMega)) return null;
  return megaDot();
}
/** the one mark for Mega puzzles that come from the game (lists, folders, levels, badges) */
export const megaDot = () => h('span', { class: 'mega-orb', title: t('megaFromGameHelp'), 'aria-label': t('megaFromGame') });
/** the same dot on a game's modes and levels, so the way to its own Mega puzzles is marked all along (only where they are) */
export function megaOrbLevels(lvs: PackLevel[]): HTMLElement | null {
  if (curMode() !== 'mega' || settings.megaMark !== 'mark' || !lvs.some(l => l.puzzles.some(z => z.mega))) return null;
  return megaDot();
}

/** a newer version of this game is on the server (someone imported it again) */
const hasUpdate = (p: Pack) => (Sync.knownServerRevs().get(p.id) ?? 0) > packRev(p);
/** opening a game with a newer version on the server: asks first whether to download it */
async function offerUpdate(p: Pack, open: () => void) {
  if (!hasUpdate(p) || !Sync.account() || !(await confirmBox(t('updateAsk', { name: pickAny(p.title, packLang()) }), t('update')))) { open(); return; }
  const note = h('p', { class: 'update-note' }, '⬆ ' + t('update') + ' …');
  const box = h('div', { class: 'modal' }, h('div', { class: 'card' }, note));
  document.body.append(box);
  Gamepads.modal(box, () => {}, box.firstElementChild as HTMLElement);
  try {
    const sp = (await Sync.serverPacks()).find(x => x.id === p.id);
    if (sp) await fetchServerPacks({ packs: () => ctx.packs, setPacks: ps => { ctx.packs = ps; ctx.pcks.delete(p.id); packsChanged(); } }, [sp], text => { note.textContent = '⬆ ' + text; });
  } catch (e) { message(serverError(e)); }
  finally { box.remove(); }
  open();
}
function gameCard(p: Pack, onOpen: () => void): HTMLElement {
  const [a, b] = countPack(p);
  const col = p.theme?.palette && settings.packColors ? safeColor(themeColors(p.theme.palette).accent, '') || null : null;
  return h('button', { class: 'btn game', style: col ? `--game:${col}` : undefined, title: [pickAny(p.title, packLang()), p.source.platform, p.source.year].filter(Boolean).join(' · '), onClick: onOpen },
    h('b', {}, pickAny(p.title, packLang()), megaOrb([p]), hasUpdate(p) ? h('span', { class: 'update-orb', title: t('updateAvailable'), 'aria-label': t('updateAvailable') }) : null),
    cardFoot([p], a, b));
}
/** under a card's title: the icons of its games (the first ones and "+7" for the rest), then the bar with how many
 *  puzzles are solved. The numbers have their line's room: the bar gives way, never they */
const cardFoot = (packs: Pack[], a: number, b: number) => {
  const shown = packs.length > 4 ? 3 : packs.length;
  return h('span', { class: 'game-foot' },
    h('span', { class: 'game-row' }, ...packs.slice(0, shown).map(p => hasIcon(p) ? iconCanvas(p.icon!) : markIcon(p)),
      packs.length > shown ? h('small', { class: 'more-games', 'aria-label': t('gamesCount', { n: packs.length }) }, `+${packs.length - shown}`) : null),
    h('span', { class: 'game-bar' }, h('span', { class: 'bar-outer slim' }, h('span', { class: 'bar-inner', style: `width:${b ? (a / b) * 100 : 0}%` })),
      h('small', { class: 'count', 'aria-label': t('solvedCount', { a, b }) }, `${a}/${b}`)));
};

/**
 * The library grid: single games as cards, several games of a series (or system) as a folder. While arranging, a tap
 * picks an entry; the bar at the bottom moves or hides it. `from` reuses home's allPacks() result.
 */
export function renderLibrary(el: HTMLElement, folder: string | null, from?: Pack[]) {
  const pr = libPrefs();
  const packs = libraryPacks(libEdit, from);
  const byKey = new Map<string, Pack[]>();
  const entries: Array<{ key: string; packs: Pack[] }> = [];
  for (const p of packs) {
    const k = folder !== null ? p.id : groupKey(p, pr.group) || p.id;
    if (folder !== null && (groupKey(p, pr.group) || p.id) !== folder) continue;
    let list = byKey.get(k);
    if (!list) { list = []; byKey.set(k, list); entries.push({ key: k, packs: list }); }
    list.push(p);
  }
  el.replaceChildren();
  el.classList.remove('v-cards', 'v-tiles', 'v-list');
  el.classList.add(pr.view === 'list' ? 'v-list' : 'v-cards');
  const redraw = () => renderLibrary(el, folder, from);
  const move = (e: { packs: Pack[] }, d: number) => {
    // order is kept per game; moving an entry moves all games in it past the neighbour entry
    const flat = entries.flatMap(x => x.packs.map(p => p.id));
    const i = entries.indexOf(e as any), j = i + d;
    if (j < 0 || j >= entries.length) return;
    [entries[i], entries[j]] = [entries[j], entries[i]];
    const order = entries.flatMap(x => x.packs.map(p => p.id));
    const rest = pr.order.filter(id => !flat.includes(id));
    setLibPrefs({ ...pr, order: [...order, ...rest] });
    redraw();
  };
  for (const e of entries) {
    const hidden = e.packs.every(p => pr.hidden.includes(p.id));
    const card = e.packs.length === 1
      ? gameCard(e.packs[0], () => offerUpdate(e.packs[0], () => openPack(allPacks().find(x => x.id === e.packs[0].id) ?? e.packs[0], folder !== null ? () => folderScreen(folder) : home)))
      : folderCard(e.key, e.packs);
    const wrap = h('div', { class: 'lib-entry' + (hidden ? ' hidden' : '') }, card);
    el.append(wrap);
    if (!libEdit) continue;
    // arranging: the tap picks the entry (the card's own click never runs)
    wrap.classList.toggle('picked', picked === e.key);
    wrap.addEventListener('click', ev => { ev.stopPropagation(); ev.preventDefault(); picked = picked === e.key ? '' : e.key; redraw(); }, true);
  }
  if (!libEdit) return;
  const e = entries.find(x => x.key === picked);
  const hidden = !!e && e.packs.every(p => pr.hidden.includes(p.id));
  const off = e ? undefined : true, k = e ? entries.indexOf(e) : -1;
  theBar().replaceChildren(
    h('button', { class: 'btn', disabled: off ?? (k === 0 ? true : undefined), 'aria-label': t('moveLeft'), onClick: () => move(e!, -1) }, icon('prev')),
    h('button', { class: 'btn', disabled: off ?? (k === entries.length - 1 ? true : undefined), 'aria-label': t('moveRight'), onClick: () => move(e!, 1) }, icon('next')),
    h('button', { class: 'btn', disabled: off, onClick: () => {
      const ids = e!.packs.map(p => p.id);
      setLibPrefs({ ...pr, hidden: hidden ? pr.hidden.filter(id => !ids.includes(id)) : [...pr.hidden, ...ids] });
      redraw();
    } }, hidden ? t('show') : t('hide')),
    h('button', { class: 'btn primary', onClick: () => { libEdit = false; picked = ''; home(); } }, t('done')));
}
/** arranging: the entry picked, and the bar that moves or hides it */
let picked = '';
let barEl: HTMLElement | null = null;
const theBar = () => (barEl ??= h('div', { class: 'foot lib-bar' }));

/** the library's menu: folders, cards or a list, pages, and arranging */
export function libraryMenu(after: () => void) {
  panel((box, close) => {
    const draw = () => {
      const pr = libPrefs();
      const seg = (label: string, now: string, opts: string[][], set: (v: string) => void) => h('div', { class: 'opt stacked' }, h('div', { class: 'opt-label' }, h('span', {}, label)),
        h('div', { class: 'seg mini' }, ...opts.map(([v, l]) => h('button', { class: 'segbtn' + (now === v ? ' on' : ''), onClick: () => { set(v); after(); draw(); } }, l))));
      box.classList.add('lib-menu');
      box.replaceChildren(h('h3', {}, t('library')), h('div', { class: 'opt-card' },
        seg(t('groupBy'), pr.group, ['series', 'system', 'none'].map(m => [m, t('group_' + m)]), v => setLibPrefs({ ...libPrefs(), group: v as LibPrefs['group'] })),
        seg(t('viewAs'), pr.view === 'list' ? 'list' : 'cards', ['cards', 'list'].map(m => [m, t('view_' + m)]), v => setLibPrefs({ ...libPrefs(), view: v as LibPrefs['view'] })),
        h('div', { class: 'opt' }, h('div', { class: 'opt-label' }, h('span', {}, t('pagesOpt'))), h('button', { class: 'switch' + (settings.libPages ? ' on' : ''), role: 'switch', 'aria-checked': String(!!settings.libPages), 'aria-label': t('pagesOpt'),
          onClick: () => { settings.libPages = !settings.libPages; saveSettings(); after(); draw(); } }, h('i')))),
        h('button', { class: 'btn', onClick: () => { close(); libEdit = true; picked = ''; after(); } }, '⇅ ' + t('sortGames')),
        h('button', { class: 'btn primary', onClick: close }, t('ok')));
    };
    draw();
  });
}

/**
 * If the player wants it (the library's menu), the library is turned in pages instead of scrolled on a phone held
 * upright: as many rows as the screen has room for. (A list, arranging, wide screens and very small ones scroll as before.)
 */
let libPage = 0;
export function pageLibrary(el: HTMLElement, pager: HTMLElement) {
  if (libEdit) { el.parentElement?.append(theBar()); return; }
  const sc = el.closest<HTMLElement>('.screen');
  if (!sc || !settings.libPages) return;
  const items = [...el.children] as HTMLElement[];
  const show = (per: number) => {
    const n = per ? Math.ceil(items.length / per) : 1;
    libPage = Math.max(0, Math.min(libPage, n - 1));
    items.forEach((x, i) => { x.hidden = n > 1 && Math.floor(i / per) !== libPage; });
    if (n < 2) { pager.replaceChildren(); return; }
    const go = (d: number) => { libPage += d; show(per); };
    (el as any).__go = go;
    pager.replaceChildren(
      h('button', { class: 'pg-btn', disabled: libPage === 0 ? true : undefined, 'aria-label': t('pageN', { a: libPage, b: n }), onClick: () => go(-1) }, icon('prev')),
      h('span', { class: 'pg-dots', 'aria-label': t('pageN', { a: libPage + 1, b: n }) }, ...Array.from({ length: n }, (_, i) => h('i', { class: i === libPage ? 'on' : '' }))),
      h('button', { class: 'pg-btn', disabled: libPage === n - 1 ? true : undefined, 'aria-label': t('pageN', { a: libPage + 2, b: n }), onClick: () => go(1) }, icon('next')));
  };
  const fit = () => {
    if (!el.isConnected) { ro.disconnect(); return; }
    (el as any).__go = null;
    items.forEach(x => { x.hidden = false; });
    if (innerWidth >= 700 || innerWidth > innerHeight || items.length < 7) { show(0); return; }
    const gap = parseFloat(getComputedStyle(el).rowGap) || 0, row = Math.max(...items.map(x => x.offsetHeight));
    const cols = Math.max(1, items.filter(x => x.offsetTop === items[0].offsetTop).length);
    const room = sc.clientHeight - ((el.parentElement as HTMLElement).scrollHeight - el.offsetHeight);
    const rows = Math.floor((room + gap) / (row + gap));
    show(rows >= 3 ? rows * cols : 0);
  };
  const ro = new ResizeObserver(() => requestAnimationFrame(fit));
  ro.observe(sc);
  // (the line with the song comes and goes)
  const np = el.parentElement?.querySelector('.now-playing'); if (np) ro.observe(np);
  // a swipe turns the page
  let x0 = 0, y0 = 0;
  el.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', e => { const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) (el as any).__go?.(dx < 0 ? 1 : -1); });
}

/** an icon with a picture on it (some files have a blank one: all white, or all one colour) */
const iconCache = new Map<string, boolean>();
function hasIcon(p: Pack): boolean {
  const ic = p.icon;
  if (!ic) return false;
  let v = iconCache.get(ic.rgba);
  if (v === undefined) {
    const bin = atob(ic.rgba);
    const seen = new Set<number>();
    for (let i = 0; i + 3 < bin.length && seen.size < 3; i += 4) {
      if (bin.charCodeAt(i + 3) < 32) continue;
      seen.add((bin.charCodeAt(i) >> 3) << 10 | (bin.charCodeAt(i + 1) >> 3) << 5 | bin.charCodeAt(i + 2) >> 3);
    }
    v = seen.size >= 3;
    iconCache.set(ic.rgba, v);
  }
  return v;
}

/** a game's own icon (read from the user's file), drawn pixel-sharp */
function iconCanvas(ic: NonNullable<Pack['icon']>): HTMLCanvasElement {
  const c = h('canvas', { class: 'game-icon', width: ic.w, height: ic.h, 'aria-hidden': 'true' });
  const bin = atob(ic.rgba), px = new Uint8ClampedArray(bin.length);
  for (let i = 0; i < bin.length; i++) px[i] = bin.charCodeAt(i);
  c.getContext('2d')!.putImageData(new ImageData(px, ic.w, ic.h), 0, 0);
  return c;
}

/** side stripe: one band per game, in that game's colour (a single game keeps a solid stripe) */
function folderStripe(packs: Pack[]): string {
  const colors = packs.map(p => safeColor(p.theme?.palette ? themeColors(p.theme.palette).accent : '#1f9be0'));
  if (colors.length <= 1) return colors[0];
  const step = 100 / colors.length;
  return `linear-gradient(180deg, ${colors.map((c, i) => `${c} ${i * step}% ${(i + 1) * step}%`).join(', ')})`;
}

/** a small mark for a game whose file has no icon: its own colour, a different pattern per game, no borrowed art */
function markIcon(p: Pack): HTMLCanvasElement {
  const c = h('canvas', { class: 'game-icon made', width: 16, height: 16, 'aria-hidden': 'true' });
  const g = c.getContext('2d')!;
  const col = safeColor(p.theme?.palette ? themeColors(p.theme.palette).accent : '#1f9be0');
  let n = 2166136261;
  for (const ch of p.id) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  g.fillStyle = '#f4f8fb';
  g.fillRect(0, 0, 16, 16);
  g.fillStyle = col;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    n = Math.imul(n ^ (x + y * 4 + 1), 16777619);
    if ((n >>> 28) < 10) g.fillRect(x * 4, y * 4, 3, 3);
  }
  return c;
}

function folderCard(key: string, packs: Pack[]): HTMLElement {
  let a = 0, b = 0;
  for (const p of packs) { const [x, y] = countPack(p); a += x; b += y; }
  return h('button', { class: 'btn game folder', style: `--stripe:${folderStripe(packs)};--game:${safeColor(packs[0].theme?.palette ? themeColors(packs[0].theme.palette).accent : '#1f9be0')}`, title: `${key} · ${t('gamesCount', { n: packs.length })}`, onClick: () => folderScreen(key) },
    h('b', {}, key, megaOrb(packs)), cardFoot(packs, a, b));
}

function folderScreen(key: string) {
  themeRoot(null);
  const lib = h('div', { class: 'library' });
  renderLibrary(lib, key);
  screen(header(key, home), h('div', { class: 'home' }, lib));
  if (libEdit) lib.parentElement?.append(theBar());
}

export function progressText(pack: Pack, levels: PackLevel[]) {
  let a = 0, b = 0;
  for (const l of levels) for (const p of l.puzzles) { b++; if (getProgress(pack.id, p.id).cleared) a++; }
  return t('solvedCount', { a, b });
}
