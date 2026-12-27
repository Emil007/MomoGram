// Pack manager: the installed packs, adding games and pack files, exporting .momopack files, and the packs on the
// MomoGram server (download, update, upload).
import { Pack, PackTheme, pickAny, mergePacks, scansOf, joinScans, songsOf, roleSongs, setRoleSongs, SongRole, validatePack, matchPuzzles, slimIcon } from '../packs/format';
import { readEntries, momopackOf, momopackName, packRev, newRev } from '../packs/io';
import { keepTorusMarks, TORUS_GEN } from '../game/torus-check';
import { checkPackModes, modesReady } from '../game/mode-check';
import { importFileSet, setImportAsk } from '../packs/importers/index';
import { storage, rekeyPuzzles } from '../store';
import { t, lang } from '../i18n';
import { h, pickFiles, serverError } from '../app';
import { choose, confirmBox, message, panel } from './dialog';
import { icon } from './icons';
import * as Sync from '../sync';
import { download, makeZip, unzipAll, sha1 } from '../util/files';
import { extractAll, isArchive } from '../util/archive';

interface PM {
  root: HTMLElement;
  packs(): Pack[];
  setPacks(p: Pack[]): void;
  header(title: string, right?: Node | null): HTMLElement;
  screen(...kids: Array<Node | null>): HTMLElement;
  openPack(p: Pack): void;
}

/** open files of any kind: loose, archives (.zip/.7z/.rar), .momopack; returns the entries inside */
export async function filesToEntries(f: { name: string; data?: Uint8Array; file?: File }): Promise<Array<{ name: string; data: Uint8Array }>> {
  const data = f.data ?? new Uint8Array(await f.file!.arrayBuffer());
  if (/\.zip$/i.test(f.name)) { try { return unzipAll(data); } catch { /* not a plain zip: libarchive below */ } }
  if (isArchive(f.name)) return extractAll(f.file ?? new File([data as Uint8Array<ArrayBuffer>], f.name));
  return [{ name: f.name, data }];
}

// a game file of another version than the importer knows: the player decides
setImportAsk(q => confirmBox(t('apkVersionAsk', { game: q.game, have: q.have, want: q.want }), t('tryAnyway')));

export function openPackManager(pm: PM) {
  const list = h('div', { class: 'packlist' });
  const pickBar = h('div', { class: 'pick-bar' });
  const marked = new Set<string>();
  let picking = false;
  // the click that ends a long-press must not also toggle the pack the finger is still on
  let ignoreClickUntil = 0;
  let withMusicOn = true;
  const count = (p: Pack) => p.levels.reduce((a, l) => a + l.puzzles.length, 0);

  async function deleteMarked() {
    const ps = pm.packs().filter(p => marked.has(p.id));
    if (!ps.length) return;
    const q = ps.length === 1 ? t('delete') + ': ' + pickAny(ps[0].title, lang()) + '?' : t('deleteAsk', { n: ps.length });
    if (!(await confirmBox(q, t('delete'), true))) return;
    for (const p of ps) {
      await storage.deletePack(p.id);
      await storage.deleteAssets(p.id).catch(() => {});
      setExpected(p.id, []);
    }
    const drop = new Set(ps.map(p => p.id));
    pm.setPacks(pm.packs().filter(x => !drop.has(x.id)));
    marked.clear(); picking = false;
    render(); renderOnline();
  }

  async function updateMarked(btn: HTMLButtonElement) {
    const ps = pm.packs().filter(p => marked.has(p.id));
    if (!ps.length) return;
    if (!Sync.account()) { await message(t('serverLogin')); return; }
    const label = btn.textContent;
    btn.disabled = true;
    try {
      const server = await Sync.serverPacks();
      const byId = new Map(server.map(s => [s.id, s]));
      const want: Sync.ServerPack[] = [];
      for (const p of ps) {
        const sp = byId.get(p.id);
        if (!sp) continue;
        if ((sp.meta?.rev ?? 1) > packRev(p) || await missingFiles(p.id)) want.push(sp);
      }
      if (!want.length) { await message(t('noneToUpdate')); btn.disabled = false; btn.textContent = label; return; }
      await fetchServerPacks(pm, want, text => { btn.textContent = text; }, withMusicOn);
      marked.clear(); picking = false;
      render(); renderOnline();
    } catch (e) { await message(serverError(e)); btn.disabled = false; btn.textContent = label; }
  }

  // ---- one list for every game: on this device, on the server, or both (with what can be done) ----
  type State = 'local' | 'new' | 'update' | 'same' | 'newer-here';
  let serverList: Sync.ServerPack[] | null = null;
  let incomplete = new Set<string>();
  let serverError_: string | null = null;
  let filter: 'all' | 'updates' | 'installed' | 'server' = 'all';
  let search = '';
  const top = h('div', { class: 'pack-top' });
  const chips = h('div', { class: 'pack-chips' });
  const searchBox = h('input', { type: 'search', class: 'pack-search', placeholder: '🔍 ' + t('search'), 'aria-label': t('search'), onInput: () => { search = searchBox.value.trim().toLowerCase(); render(); } }) as HTMLInputElement;
  const upSlot = h('div', { class: 'up-slot' });
  const msg = h('p', { class: 'fine server-msg' });
  const bad = (e: unknown) => { msg.textContent = serverError(e); msg.classList.add('bad'); };
  const mb = (n: number) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`);
  const stateOf = (local: Pack | undefined, sp: Sync.ServerPack | undefined): State => {
    if (!sp) return 'local';
    if (!local) return 'new';
    if (incomplete.has(sp.id)) return 'update';
    const a = packRev(local), b = sp.meta?.rev ?? 1;
    return b > a ? 'update' : a > b ? 'newer-here' : 'same';
  };
  // download (install or update) one or several: one after the other, with the progress in the button.
  // Split packs: files this device has already (any pack's) aren't downloaded; music can be left out.
  const fetchPacks = async (sps: Sync.ServerPack[], btn: HTMLButtonElement, music = withMusicOn) => {
    const label = btn.textContent;
    btn.disabled = true;
    msg.textContent = ''; msg.classList.remove('bad');
    try {
      await fetchServerPacks(pm, sps, text => { btn.textContent = text; }, music);
      await loadServer();
    } catch (e) { bad(e); btn.disabled = false; btn.textContent = label; }
  };
  // installed packs whose music was left out
  const musicMissing = async (p: Pack) => {
    const have = new Set(await storage.assetNames(p.id).catch(() => [] as string[]));
    return songsOf(p.theme).some(r => !have.has(r.split('#')[0]));
  };

  /** the bar at the top: update everything, download the new ones (music or not), upload */
  function renderTop(items: Array<{ st: State; sp?: Sync.ServerPack }>) {
    top.replaceChildren();
    if (!Sync.account()) { if (Sync.serverUrl()) top.append(h('p', { class: 'fine' }, t('serverLogin'))); return; }
    top.append(msg);
    if (!serverList) { if (!serverError_) top.append(h('p', { class: 'fine' }, '☁ …')); return; }
    // only what there is to do: update what is newer there, get what isn't here yet
    const updates = items.filter(i => i.st === 'update').map(i => i.sp!), fresh = items.filter(i => i.st === 'new').map(i => i.sp!);
    const get = (sps: Sync.ServerPack[], label: string, cls: string) => {
      const b = h('button', { class: 'btn ' + cls }, `${label} (${sps.length})`) as HTMLButtonElement;
      b.onclick = () => fetchPacks(sps, b);
      return b;
    };
    if (updates.length || fresh.length) {
      const music = h('input', { type: 'checkbox', checked: withMusicOn ? true : undefined, onChange: () => { withMusicOn = music.checked; } }) as HTMLInputElement;
      top.append(h('div', { class: 'row pack-get' }, updates.length ? get(updates, '⟳ ' + t('updateAll'), 'primary') : null, fresh.length ? get(fresh, '⤓ ' + t('downloadNew'), updates.length ? '' : 'primary') : null),
        h('label', { class: 'with-music' }, music, ' ♪ ' + t('withMusic')));
    }
    top.append(upSlot);
  }

  /** upload: a checklist of this device's packs, newer here or not on the server ticked */
  function uploadList() {
    if (upSlot.childNodes.length) { upSlot.replaceChildren(); return; }
    const onServer = new Map((serverList ?? []).map(s => [s.id, s]));
    const box = h('div', { class: 'uplist' });
    const checks = pm.packs().map(p => {
      const s = onServer.get(p.id);
      const want = !s || packRev(p) > (s.meta?.rev ?? 1);
      const c = h('input', { type: 'checkbox', checked: want ? true : undefined }) as HTMLInputElement;
      box.append(h('label', {}, c, pickAny(p.title, lang()) + (s ? (want ? ' (☁ ' + t('older') + ')' : ' (☁ ✓)') : '')));
      return [p, c] as const;
    });
    const bar = h('div', { class: 'bar-inner', style: 'width:0%' });
    const go = h('button', { class: 'btn primary' }, '⇧ ' + t('upload')) as HTMLButtonElement;
    go.onclick = async () => {
      const pick = checks.filter(([, c]) => c.checked).map(([p]) => p);
      go.disabled = true;
      // packs that weren't sent: the server has a newer version, or the pack is someone else's there
      const newer: string[] = [], theirs: string[] = [];
      try {
        for (let i = 0; i < pick.length; i++) {
          const p = pick[i];
          // torus: every puzzle checked for Torus mode, so devices that download it need not check (game/torus-check.ts)
          const meta = { title: p.title, puzzles: count(p), platform: p.source.platform, rev: packRev(p), ...(modesReady(p) ? { torus: TORUS_GEN, modeGen: p.modeGen } : {}) };
          const prog = (d: number) => { bar.style.width = ((i + d) / pick.length) * 100 + '%'; };
          if (await Sync.serverApi() >= 2) {
            // pack.json + files by hash: files the server has (from other packs) aren't sent again
            const { assets: _a, ...json } = p;
            if (!validatePack(json)) throw new Error(t('downloadBroken') + ' (pack)');
            const musicFiles = new Set(songsOf(p.theme).map(r => r.split('#')[0]));
            const files = [];
            for (const name of await storage.assetNames(p.id)) {
              const data = await storage.loadAsset(p.id, name);
              if (!data) continue;
              const hash = await sha1(data);
              files.push({ name, hash, size: data.length, music: musicFiles.has(name), data: async () => data });
            }
            try { if (await Sync.uploadPackSplit(p.id, meta, json, files, prog) === 'newer') newer.push(pickAny(p.title, lang())); }
            catch (e) { if (e instanceof Sync.ServerError && e.code === 'owner') theirs.push(pickAny(p.title, lang())); else throw e; }
          } else {
            try { if (await Sync.uploadPack(p.id, meta, await momopackOf(p), prog) === 'newer') newer.push(pickAny(p.title, lang())); }
            catch (e) { if (e instanceof Sync.ServerError && e.code === 'owner') theirs.push(pickAny(p.title, lang())); else throw e; }
          }
        }
        upSlot.replaceChildren();
        await loadServer();
        if (newer.length || theirs.length) await message([newer.length ? t('upNewer', { list: newer.join(', ') }) : '', theirs.length ? t('upTheirs', { list: theirs.join(', ') }) : ''].filter(Boolean).join('\n\n'));
      } catch (e) { bad(e); go.disabled = false; }
    };
    box.append(h('div', { class: 'bar-outer' }, bar), go);
    upSlot.replaceChildren(box);
  }

  /** the server's list (and which installed packs miss files), then everything drawn again */
  let loadGen = 0;
  async function loadServer() {
    const gen = ++loadGen;
    if (!Sync.account()) { serverList = null; render(); return; }
    try {
      const l = await Sync.serverPacks();
      const local = new Set(pm.packs().map(p => p.id));
      const inc = new Set<string>();
      for (const sp of l) if (local.has(sp.id) && await missingFiles(sp.id)) inc.add(sp.id);
      if (gen !== loadGen) return;
      serverList = l; incomplete = inc; serverError_ = null;
      notePackUpdates(l, pm.packs());
    } catch (e) { if (gen !== loadGen) return; serverError_ = serverError(e); msg.textContent = serverError_; msg.classList.add('bad'); }
    render();
  }

  const render = () => {
    list.innerHTML = '';
    const packs = pm.packs();
    for (const id of [...marked]) if (!packs.some(p => p.id === id)) marked.delete(id);
    const local = new Map(packs.map(p => [p.id, p]));
    const server = new Map((serverList ?? []).map(s => [s.id, s]));
    const items = [...new Set([...local.keys(), ...server.keys()])].map(id => {
      const p = local.get(id), sp = server.get(id);
      const title = p ? pickAny(p.title, lang()) : pickAny(sp?.meta?.title, lang()) || id;
      return { id, p, sp, title, st: stateOf(p, sp) };
    });
    renderTop(items);
    // updates first, then the games alphabetically
    const order: Record<State, number> = { update: 0, 'newer-here': 1, same: 2, local: 2, new: 3 };
    items.sort((x, y) => order[x.st] - order[y.st] || x.title.localeCompare(y.title, lang()));
    const n = { all: items.length, updates: items.filter(i => i.st === 'update').length, installed: items.filter(i => i.p).length, server: items.filter(i => i.st === 'new').length };
    chips.replaceChildren(...(['all', 'updates', 'installed', 'server'] as const).filter(k => k === 'all' || k === 'installed' ? serverList : serverList && n[k]).map(k =>
      h('button', { class: 'chip' + (filter === k ? ' on' : ''), 'aria-pressed': String(filter === k), disabled: n[k] || k === 'all' ? undefined : true, onClick: () => { filter = k; render(); } },
        `${t(k === 'all' ? 'filterAll' : k === 'updates' ? 'filterUpdates' : k === 'installed' ? 'filterInstalled' : 'filterNew')} (${n[k]})`)));
    if (filter !== 'all' && !n[filter]) filter = 'all';
    pickBar.replaceChildren();
    if (picking) {
      const k = marked.size;
      const del = h('button', { class: 'btn danger', disabled: k ? undefined : true, onClick: () => deleteMarked() }, '🗑 ' + t('delete')) as HTMLButtonElement;
      const dl = h('button', { class: 'btn', disabled: k ? undefined : true, onClick: () => exportAll(packs.filter(p => marked.has(p.id))) }, '⤓ ' + t('download')) as HTMLButtonElement;
      const upd = h('button', { class: 'btn', disabled: k ? undefined : true }, '⟳ ' + t('update')) as HTMLButtonElement;
      upd.onclick = () => updateMarked(upd);
      pickBar.append(h('b', {}, t('markedN', { n: k })), del, dl, upd,
        h('button', { class: 'btn ghost', onClick: () => { marked.clear(); picking = false; render(); } }, t('back')));
    }
    if (!items.length) { list.append(h('p', { class: 'fine' }, t('noPacks'))); return; }
    const shown = items.filter(i => (filter === 'all' || (filter === 'updates' ? i.st === 'update' : filter === 'installed' ? !!i.p : i.st === 'new'))
      && (!search || i.title.toLowerCase().includes(search) || (i.p?.source.platform ?? i.sp?.meta?.platform ?? '').toLowerCase().includes(search)));
    if (!shown.length) list.append(h('p', { class: 'fine' }, t('nothingFound')));
    const acc = Sync.account();
    // by system, each part closed until it is wanted; what has an update stands open at the top
    const groups = new Map<string, HTMLElement[]>(), UPD = t('filterUpdates');
    for (const { p, sp, title, st } of shown) {
      const note = st === 'update' ? (sp && incomplete.has(sp.id) ? '⚠ ' + t('filesMissing') : '⬆ ' + t('updateAvailable')) : st === 'new' ? '☁ ' + t('notInstalled') : st === 'newer-here' ? '⇧ ' + t('newerHere') : st === 'same' ? '☁ ✓' : '';
      const system = p?.source.platform ?? sp?.meta?.platform ?? '?';
      const info = [st === 'update' ? system : '', p?.source.region, `${p ? count(p) : sp?.meta?.puzzles ?? '?'} ${t('puzzles')}`,
        p ? (p.theme?.music ? '♪' : '') : sp ? mb(sp.size) + (sp.music ? ` (♪ ${mb(sp.music)})` : '') : ''].filter(Boolean).join(' · ');
      const row = h('button', { class: 'opt-line pack-line' + (p && marked.has(p.id) ? ' marked' : '') + (p ? '' : ' remote') },
        h('span', { class: 'pack-name' }, h('b', {}, (p && marked.has(p.id) ? '✓ ' : '') + title), h('small', {}, info)),
        note ? h('small', { class: 'pack-state st-' + st }, note) : null) as HTMLButtonElement;
      if (p) holdToMark(row, p, () => packSheet(p, sp, title, st));
      else row.onclick = () => { if (!picking) packSheet(p, sp, title, st); };
      const g = st === 'update' ? UPD : system;
      groups.set(g, [...groups.get(g) ?? [], row]);
    }
    const all = picking || !!search || filter === 'updates' || filter === 'server';
    for (const [g, rows] of [...groups].sort((a, b) => (a[0] === UPD ? -1 : b[0] === UPD ? 1 : a[0].localeCompare(b[0])))) {
      const is = all || g === UPD || openSystems.has(g);
      list.append(h('section', { class: 'opt-lines fold-group' }, h('button', { class: 'fold' + (is ? ' open' : ''), 'aria-expanded': String(is), onClick: () => { if (!openSystems.delete(g)) openSystems.add(g); render(); } },
        h('b', {}, g), h('small', {}, String(rows.length)), h('span', { class: 'chev', 'aria-hidden': 'true' }, icon('next'))), ...(is ? rows : [])));
    }
  };

  /** a pack's own window: what can be done with it */
  function packSheet(p: Pack | undefined, sp: Sync.ServerPack | undefined, title: string, st: State) {
    const acc = Sync.account();
    panel((box, close) => {
      box.classList.add('pack-sheet');
      const add = (label: string, cls: string, fn: () => unknown) => { const b = h('button', { class: 'btn ' + cls, onClick: async () => { await fn(); } }, label) as HTMLButtonElement; box.append(b); return b; };
      // (downloading: the progress in the button, then the window goes)
      const fetchHere = (label: string, cls: string, music = withMusicOn) => { const b = add(label, cls, async () => { await fetchPacks([sp!], b, music); if (!msg.classList.contains('bad')) close(); }); return b; };
      box.append(h('h3', {}, title), h('p', { class: 'dialog-text' }, [p ? p.source.platform : sp?.meta?.platform, `${p ? count(p) : sp?.meta?.puzzles ?? '?'} ${t('puzzles')}`, sp ? mb(sp.size) : '', sp?.by ? t('uploadedBy', { name: sp.by }) : ''].filter(Boolean).join(' · ')));
      if (sp && st === 'update') fetchHere('⟳ ' + t('update'), 'primary');
      if (sp && st === 'new') fetchHere('⤓ ' + t('download'), 'primary');
      if (p) add('▶ ' + t('openGame'), st === 'update' ? '' : 'primary', () => { close(); pm.openPack(p); });
      if (p && sp?.split && sp.music && st !== 'update') {
        // installed without its music: get it now (only the music files are downloaded)
        const b = fetchHere('♪ ' + t('addMusic'), '', true);
        b.hidden = true;
        void musicMissing(p).then(m => { b.hidden = !m; });
      }
      if (p) {
        add('⇩ ' + t('exportPack'), '', async () => { download(momopackName(p), await momopackOf(p)); });
        add('🗑 ' + t('delete'), '', async () => {
          if (!(await confirmBox(t('delete') + ': ' + title + '?', t('delete'), true))) return;
          await storage.deletePack(p.id);
          await storage.deleteAssets(p.id).catch(() => {});
          setExpected(p.id, []);
          pm.setPacks(pm.packs().filter(x => x.id !== p.id));
          close(); render();
        });
      } else if (sp && (sp.by === acc?.name || acc?.admin)) add('🗑 ' + t('delete') + ' (' + t('onServer') + ')', '', async () => {
        if (!(await confirmBox(t('delete') + ' (' + t('onServer') + '): ' + title + '?', t('delete'), true))) return;
        try { await Sync.deleteServerPack(sp.id); } catch (e) { await message(serverError(e)); }
        close(); await loadServer();
      });
      add(t('back'), 'ghost', close);
    });
  }

  /** press and hold (or right-click) marks a pack; then taps mark more */
  function holdToMark(open: HTMLButtonElement, p: Pack, tap: () => void) {
    let timer = 0, held = false, sx = 0, sy = 0;
    const stop = () => { window.clearTimeout(timer); timer = 0; };
    const arm = () => {
      picking = true;
      marked.add(p.id);
      ignoreClickUntil = performance.now() + 700;
      try { navigator.vibrate?.(15); } catch { /* this device doesn't vibrate */ }
      render();
    };
    open.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      held = false; sx = e.clientX; sy = e.clientY;
      timer = window.setTimeout(() => { timer = 0; held = true; arm(); }, 450);
    });
    open.addEventListener('pointermove', e => { if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > 12) stop(); });
    open.addEventListener('pointerup', stop);
    open.addEventListener('pointercancel', stop);
    open.addEventListener('contextmenu', e => { e.preventDefault(); arm(); });
    open.addEventListener('click', () => {
      if (held || performance.now() < ignoreClickUntil) { held = false; return; }
      if (picking) {
        if (marked.has(p.id)) marked.delete(p.id); else marked.add(p.id);
        render();
        return;
      }
      tap();
    });
  }
  // (the old name: the rest of this screen calls it after a change)
  const renderOnline = () => loadServer();

  const status = h('div', { class: 'status' });

  /** stores the packs; returns the titles of those that brought nothing new */
  async function addPacks(incoming: Pack[]): Promise<string[]> {
    pm.setPacks(await storePacks(pm.packs(), incoming));
    const same = incoming.filter(p => unchanged.has(p.id)).map(p => pickAny(p.title, lang()));
    render();
    renderOnline();
    return [...new Set(same)];
  }

  /** one button for everything: games, archives of games, .momopack files and older pack files */
  async function addFiles() {
    const files = await pickFiles('*', true);
    if (!files.length) return;
    const results = h('ul', { class: 'results' });
    status.innerHTML = '';
    status.append(results);
    const made: Pack[] = [];
    let fromPackFiles = 0;
    for (const f of files) {
      const li = h('li', {}, f.name + ' … ' + t('analyzing'));
      results.append(li);
      let entries: Array<{ name: string; data: Uint8Array }>;
      try { entries = await filesToEntries({ name: f.name, file: f }); }
      catch (e: any) { li.textContent = f.name + ': ✕ ' + (e.message || e); continue; }
      const r = await readEntries(entries, lang(), t, pm.packs());
      made.push(...await askPackFiles(r, pm.packs())); fromPackFiles += r.fromPackFiles;
      li.textContent = f.name + ': ' + (importWords(r.msgs, f.name) || '✕ ' + t('unsupported'));
    }
    if (made.length) {
      const same = await addPacks(made);
      for (const n of same) results.append(h('li', {}, `= ${n}: ${t('noNewData')}`));
      const ids = new Set(made.map(p => p.id));
      const unique = pm.packs().filter(p => ids.has(p.id));
      // offering an export only makes sense for packs made from games
      if (made.length > fromPackFiles) results.append(h('li', {}, h('button', { class: 'btn primary', onClick: () => exportAll(unique, 'momogram-new-packs.zip') }, t('exportAll'))));
    }
  }

  /**
   * a folder with everything in it (also subfolders): Switch games are folders (their RomFS), every other file
   * (ROMs, archives, .momopack) is read on its own. Each game is stored as soon as it is read, so a big folder
   * doesn't need all games in memory at once.
   */
  async function addFolder() {
    const files = await new Promise<File[]>(res => {
      const i = h('input', { type: 'file', multiple: true }) as HTMLInputElement;
      i.setAttribute('webkitdirectory', '');
      i.onchange = () => res([...(i.files ?? [])]);
      i.click();
    });
    if (!files.length) return;
    const results = h('ul', { class: 'results' });
    status.innerHTML = '';
    status.append(results);
    const byName = new Map(files.map(f => [(f as any).webkitRelativePath || f.name, f]));
    const names = [...byName.keys()];
    const loose = names.filter(n => /\.(gb|gbc|sfc|smc|bs|nds|srl|3ds|cci|cxi|cia|app|hex|apk|xapk|apkm|apks|zip|7z|rar|momopack)$/i.test(n));
    let done = 0;
    // packs this run added or changed, each counted once (a game in several files is read several times)
    const changed = new Set<string>();
    const count = (ps: Pack[]) => { for (const p of ps) if (!unchanged.has(p.id)) changed.add(p.id); };
    const progress = h('li', { class: 'progress' });
    results.append(progress);
    const step = (what: string) => { progress.textContent = `${t('analyzing')} ${what}`; };
    step('');
    // with the file sizes a game folder read before (a Switch game) is recognised and skipped; without them it was
    // read again on every run (PICROSS S+ then also made its ten Picross e packs anew each time)
    await importFileSet({ names, get: async n => { const f = byName.get(n); return f ? new Uint8Array(await f.arrayBuffer()) : undefined; }, size: n => byName.get(n)?.size }, async r => {
      let same: string[] = [];
      if (r.ok) { const rev = newRev(); for (const p of r.packs) { p.source.file = r.file; p.rev = rev; } same = await addPacks(r.packs); count(r.packs); }
      results.insertBefore(h('li', {}, r.file + ': ' + (r.ok ? (same.length === r.packs.length ? '= ' + t('noNewData') : '✓ ' + r.packs.map(p => pickAny(p.title, lang())).join(', ')) : r.message === 'uptodate' ? '= ' + t('upToDate') : '✕ ' + (r.message === 'unsupported' ? t('unsupported') : r.message))), progress);
    }, pm.packs()).then(s => { for (let i = loose.length - 1; i >= 0; i--) if (s.used(loose[i])) loose.splice(i, 1); });
    for (const n of loose) {
      const f = byName.get(n)!;
      step(`${++done}/${loose.length} · ${n}`);
      const line = h('li', {}, n + ' … ');
      results.insertBefore(line, progress);
      try {
        const r = await readEntries(await filesToEntries({ name: n, file: f }), lang(), t, pm.packs());
        const ok = await askPackFiles(r, pm.packs());
        let same: string[] = [];
        if (ok.length) { same = await addPacks(ok); count(ok); }
        line.textContent = n + ': ' + (same.length && same.length === r.made.length ? '= ' + t('noNewData') : r.msgs.join(' · ') || '✕ ' + t('unsupported'));
      } catch (e: any) { line.textContent = n + ': ✕ ' + (e.message || e); }
    }
    progress.textContent = t('folderDone', { n: changed.size });
  }

  /** several packs: one .zip holding a .momopack per pack (one pack: just its .momopack) */
  async function exportAll(ps: Pack[], name = 'momogram-packs.zip') {
    if (ps.length === 1) { download(momopackName(ps[0]), await momopackOf(ps[0])); return; }
    const entries: Array<{ name: string; data: Uint8Array }> = [];
    for (const p of ps) entries.push({ name: momopackName(p), data: await momopackOf(p) });
    download(name, makeZip(entries), 'application/zip');
  }

  render();
  // adding games: one button at the bottom; the rest that is rarely needed in the header's menu
  const adding = () => panel((box, close) => {
    box.append(h('h3', {}, t('addFiles')), h('p', { class: 'dialog-text' }, t('createShort')),
      h('button', { class: 'btn primary', onClick: () => { close(); void addFiles(); } }, t('pickFilesBtn')),
      h('button', { class: 'btn', onClick: () => { close(); void addFolder(); } }, t('addFolder')),
      h('details', { class: 'opt-more' }, h('summary', {}, t('createWhich')), h('p', { class: 'fine left' }, t('createHelp'))),
      h('button', { class: 'btn ghost', onClick: close }, t('back')));
  });
  const more = h('button', { class: 'btn ghost more-btn', 'aria-label': t('more'), title: t('more'), onClick: () => {
    const has = pm.packs().length > 0;
    void choose(t('packs'), [
      ...(has ? [[t('selectPacks'), () => { picking = true; marked.clear(); render(); }]] : []),
      ...(has && Sync.account() && serverList ? [['⇧ ' + t('uploadPacks'), () => { uploadList(); top.scrollIntoView(); }]] : []),
      ...(has ? [['⇩ ' + t('exportAll'), () => exportAll(pm.packs())]] : []),
      [t('back'), () => {}]] as Array<[string, () => void]>);
  } }, '⋮');
  pm.screen(pm.header(t('packs'), more), h('div', { class: 'packs' },
    top, status, h('div', { class: 'pack-filter' }, searchBox, chips), pickBar, list),
    h('div', { class: 'foot' }, h('button', { class: 'btn primary big', onClick: adding }, h('b', {}, '＋ ' + t('addShort')))));
  void loadServer();
}

/** the systems open in the pack list (they stay open while the app runs) */
const openSystems = new Set<string>();

/** what an import says, without the file's own name in it once more ("game.gba: ✕ game.gba: …") */
export const importWords = (msgs: string[], file: string) => msgs.map(m => m.replace(`${file}: `, '')).join(' · ');

/**
 * Save new packs (from games, pack files or the command line): the same game from several regions (or imported
 * twice) becomes one pack with all names; music and other binaries go to their own store. Returns the new list.
 */
/**
 * A game read from two releases with the same recordings (e.g. .bcstm from a 3DS release, .ogg from its Switch
 * re-release, under names like "Ga_B_00" and "e1_ga_b_00"): each song is kept once, the smaller file. Where the dropped copy was tagged
 * (title, puzzle, switched off, …), the kept one takes it over. Returns the files to drop.
 */
// ---- how many installed packs have an update on the server (the dot on Options and on Puzzle packs) ----
const UPD_KEY = 'momogram.packUpdates';
/** the number known last (kept, so the dot shows at once on the next start) */
export function packUpdateCount(): number { return Number(localStorage.getItem(UPD_KEY + '.' + Sync.serverHost()) || 0) || 0; }
/** from a server list: installed packs with a newer version there (only those: a new game the player doesn't have is
 *  no reason for the dot; missing files show in the list itself) */
export function notePackUpdates(list: Sync.ServerPack[], packs: Pack[]) {
  const local = new Map(packs.map(p => [p.id, p]));
  const n = list.filter(sp => { const p = local.get(sp.id); return p && (sp.meta?.rev ?? 1) > packRev(p); }).length;
  if (n === packUpdateCount()) return;
  try { localStorage.setItem(UPD_KEY + '.' + Sync.serverHost(), String(n)); } catch { /* full */ }
  refreshDots();
}
/** asks the server (at the start, and now and then): quiet when offline or not logged in */
export async function checkPackUpdates(packs: Pack[]) {
  if (!Sync.account()) return;
  try { notePackUpdates(await Sync.serverPacks(), packs); } catch { /* offline: the last number stays */ }
}
// the buttons showing the dot: one place keeps them up to date (buttons of screens gone are dropped there)
const dots = new Set<HTMLElement>();
function refreshDots() {
  const on = !!Sync.account() && packUpdateCount() > 0;
  for (const b of dots) { if (!b.isConnected) { dots.delete(b); continue; } b.classList.toggle('has-dot', on); }
}
/** a small dot on a button while an installed pack has an update */
export function updateDot(btn: HTMLElement): HTMLElement {
  for (const b of dots) if (!b.isConnected) dots.delete(b);
  dots.add(btn);
  btn.classList.toggle('has-dot', !!Sync.account() && packUpdateCount() > 0);
  return btn;
}

/**
 * Download (install or update) packs from the server, one after the other; `step` gets the progress as a short
 * text. Split packs: files this device has already (any pack's) aren't downloaded; music can be left out.
 */
export async function fetchServerPacks(pm: Pick<PM, 'packs' | 'setPacks'>, sps: Sync.ServerPack[], step: (text: string) => void, music = true) {
  const lock = keepAwake();
  try {
    for (let i = 0; i < sps.length; i++) {
      step(`${i + 1}/${sps.length} …`);
      const split = sps[i].split ? await steady(sig => Sync.packSplit(sps[i].id), () => step(`${i + 1}/${sps.length} · ${t('waiting')}`)) : null;
      let made: Pack[];
      if (split) {
        const raw = split.pack as Pack;
        if (!raw || raw.id !== sps[i].id) throw new Error(t('downloadBroken') + ` (${sps[i].id}: id)`);
        if (!validatePack(raw)) throw new Error(t('downloadBroken') + ` (${sps[i].id}: pack)`);
        const p = raw;
        p.assets = [];
        const want = (split.assets ?? []).filter(a => music || !a.music);
        for (let k = 0; k < want.length; k++) {
          const a = want[k];
          if (!a.name || a.name.length > 240 || a.name.includes('..') || a.name.startsWith('/') || a.name.includes('\\') || a.name.includes('\0') || !/^[0-9a-f]{40}$/.test(a.hash)) {
            throw new Error(t('downloadBroken') + ` (${a?.name || 'asset'}: list)`);
          }
          step(`${i + 1}/${sps.length} · ${k + 1}/${want.length}`);
          // a file this device has (any pack's, or one an interrupted download already got) isn't fetched again —
          // but only if its bytes still match the hash (a half-written cache must not be trusted)
          let data = await storage.loadBlob(a.hash).catch(() => undefined);
          if (data && await sha1(data) !== a.hash) data = undefined;
          if (!data) {
            data = await steady(sig => Sync.downloadBlob(a.hash, sig), () => step(`${i + 1}/${sps.length} · ${k + 1}/${want.length} · ${t('waiting')}`));
            if (data.length !== (a.size || data.length)) throw new Error(t('downloadBroken') + ` (${a.name}: size ${data.length}/${a.size})`);
            if (await sha1(data) !== a.hash) throw new Error(t('downloadBroken') + ` (${a.name}: hash)`);
            await storage.saveDownload(data);
          }
          p.assets.push({ name: a.name, data });
        }
        made = [p];
      } else {
        made = (await readEntries(unzipAll(await steady(() => Sync.downloadPack(sps[i].id))), lang(), t)).made.filter(p => p.id === sps[i].id && validatePack(p));
        if (!made.length) throw new Error(t('downloadBroken') + ` (${sps[i].id}: zip)`);
      }
      // a pack from the server keeps its revision (old uploads without one count as 1)
      for (const p of made) if (p.rev === undefined && sps[i].meta?.rev) p.rev = sps[i].meta.rev;
      if (made.length) {
        // the server's copy replaces this device's (merging would keep this device's ids, and the same puzzle would
        // have other ids on other devices and in the daily): progress moves to the server's ids, by picture
        for (const p of made) {
          const mine = pm.packs().find(x => x.id === p.id);
          if (!mine) continue;
          const match = matchPuzzles(p.levels.flatMap(l => l.puzzles), mine.levels.flatMap(l => l.puzzles));
          rekeyPuzzles(p.id, new Map([...match].map(([local, server]) => [local.id, server.id])));
        }
        const stored = await storePacks(pm.packs().filter(x => !made.some(m => m.id === x.id)), made, true);
        // a download that brought nothing new (this device already had the same content) still takes the
        // server's revision, else the pack is offered as an update again and again
        const rev = sps[i].meta?.rev ?? 1;
        for (let k = 0; k < stored.length; k++) {
          const q = stored[k];
          if (made.some(m => m.id === q.id) && packRev(q) < rev) { stored[k] = { ...q, rev }; await storage.savePack(stored[k]); }
        }
        pm.setPacks(stored);
        // what a later look checks: the files (not music) this download stored
        if (split) {
          const plain = new Set(split.assets.filter(a => !a.music).map(a => a.name));
          setExpected(split.pack.id, (await storage.assetNames(split.pack.id)).filter(n => plain.has(n)));
        }
      }
    }
    await storage.dropDownloads().catch(() => {});
  } finally { lock(); }
}

export async function oneRelease(p: Pack): Promise<Set<string>> {
  const drop = new Set<string>();
  const th = p.theme;
  if (!th) return drop;
  const songs = songsOf(th).filter(r => !r.includes('#'));
  if (!songs.some(r => /\.bcstm$/i.test(r)) || !songs.some(r => /\.ogg$/i.test(r))) return drop;
  const norm = (r: string) => r.toLowerCase().replace(/\.(bcstm|ogg)$/, '').replace(/^e\d_/, '').replace(/^strm_/, '');
  const size = async (f: string) => p.assets?.find(a => a.name === f)?.data.length ?? (await storage.loadAsset(p.id, f).catch(() => undefined))?.length ?? Infinity;
  const groups = new Map<string, string[]>();
  for (const r of songs) groups.set(norm(r), [...(groups.get(norm(r)) ?? []), r]);
  const swap = new Map<string, string>();
  for (const g of groups.values()) {
    if (g.length < 2 || !g.some(r => /\.bcstm$/i.test(r)) || !g.some(r => /\.ogg$/i.test(r))) continue;
    const sized = await Promise.all(g.map(async r => [r, await size(r)] as const));
    sized.sort((a, b) => a[1] - b[1]);
    for (const [r] of sized.slice(1)) { swap.set(r, sized[0][0]); drop.add(r); }
  }
  if (!swap.size) return drop;
  const to = (r: string) => swap.get(r) ?? r;
  const uniq = (l: string[] | undefined) => (l ? [...new Set(l.map(to))] : l);
  const t2: PackTheme = { ...th, songs: uniq(th.songs), tracks: uniq(th.tracks), off: uniq(th.off) };
  for (const role of ['title', 'menu', 'play', 'clear'] as SongRole[]) setRoleSongs(t2, role, [...new Set(roleSongs(th, role).map(to))]);
  if (!t2.tracks?.length) delete t2.tracks;
  if (!t2.off?.length) delete t2.off;
  p.theme = t2;
  if (p.assets) p.assets = p.assets.filter(a => !drop.has(a.name));
  return drop;
}

/** what a pack holds, for "did this import bring anything new" (revision, import stamp and file list aside) */
async function contentKey(p: Pack, files: Map<string, string>): Promise<string> {
  const { rev: _r, assets: _a, source, ...rest } = p as Pack & { assets?: unknown };
  const { scan: _s, scans: _ss, file: _f, ...src } = source;
  // empty name lists (older merges wrote them) count as no names
  return JSON.stringify({ ...rest, source: src, files: [...files].sort() }, (k, v) => (k === 'name' && v && typeof v === 'object' && !Object.keys(v).length ? undefined : v));
}
async function storedFiles(id: string): Promise<Map<string, string>> {
  const m = new Map<string, string>();
  for (const n of await storage.assetNames(id).catch(() => [] as string[])) m.set(n, (await storage.assetHash(id, n)) ?? '?');
  return m;
}

/** packs that an import left as they were (it brought nothing new), filled by storePacks */
export const unchanged = new Set<string>();

// ---- downloads that survive a phone going to sleep or a dropped connection ----

/** files a pack's download brought (by name, music not counted), so a later look can tell if one is missing */
const EXPECT_KEY = 'momogram.packFiles';
function expected(): Record<string, string[]> { try { return JSON.parse(localStorage.getItem(EXPECT_KEY) || '{}'); } catch { return {}; } }
function setExpected(id: string, names: string[]) { const e = expected(); if (names.length) e[id] = names; else delete e[id]; try { localStorage.setItem(EXPECT_KEY, JSON.stringify(e)); } catch { /* full */ } }
async function missingFiles(id: string): Promise<boolean> {
  const want = expected()[id];
  if (!want?.length) return false;
  const have = new Set(await storage.assetNames(id).catch(() => [] as string[]));
  return want.some(n => !have.has(n));
}

const visible = () => new Promise<void>(res => {
  if (!document.hidden && navigator.onLine !== false) { res(); return; }
  const go = () => { if (!document.hidden && navigator.onLine !== false) { document.removeEventListener('visibilitychange', go); window.removeEventListener('online', go); res(); } };
  document.addEventListener('visibilitychange', go); window.addEventListener('online', go);
});

const online = () => new Promise<void>(res => {
  if (navigator.onLine !== false) { res(); return; }
  const go = () => { window.removeEventListener('online', go); res(); };
  window.addEventListener('online', go);
});

/**
 * A request that doesn't give up. It keeps running in a tab in the background (a computer's browser goes on
 * downloading); offline it waits for the network. A request that was running while the page was hidden for a while
 * (a phone that slept may never answer it) is cancelled and repeated when the page is back, and one that failed while
 * hidden is repeated then. Other failures are tried five times, a little later each time.
 */
async function steady<T>(run: (signal: AbortSignal) => Promise<T>, waiting?: () => void): Promise<T> {
  for (let fails = 0; ; ) {
    if (navigator.onLine === false) { waiting?.(); await online(); }
    const ctl = new AbortController();
    let hiddenAt = document.hidden ? Date.now() : 0, stale = false;
    const onVis = () => {
      if (document.hidden) { hiddenAt = Date.now(); return; }
      if (hiddenAt && Date.now() - hiddenAt > 15000) { stale = true; ctl.abort(); }
      hiddenAt = 0;
    };
    document.addEventListener('visibilitychange', onVis);
    try { return await run(ctl.signal); }
    catch (e) {
      if (stale) continue;
      if (navigator.onLine === false) { waiting?.(); continue; }
      if (document.hidden) { waiting?.(); await visible(); continue; }
      if (e instanceof Sync.ServerError && e.status >= 400 && e.status < 500) throw e;
      if (++fails >= 5) throw e;
      waiting?.();
      await new Promise(r => setTimeout(r, 1000 * 2 ** fails));
    } finally { document.removeEventListener('visibilitychange', onVis); }
  }
}

/** keeps the screen on while something downloads (where the browser allows it); returns the release */
function keepAwake(): () => void {
  let lock: any = null, done = false;
  const take = async () => { try { if (!done && !document.hidden) lock = await (navigator as any).wakeLock?.request('screen'); } catch { /* not allowed */ } };
  const again = () => { if (!document.hidden) take(); };
  take(); document.addEventListener('visibilitychange', again);
  return () => { done = true; document.removeEventListener('visibilitychange', again); lock?.release?.().catch(() => {}); };
}

/**
 * Packs from pack files (.momopack, someone else's export) with the id of a game installed here would be merged
 * into it (its music, pictures and puzzles): only if the player says so. Returns what may be stored.
 */
export async function askPackFiles(r: { made: Pack[]; packFiles: Pack[] }, installed: Pack[]): Promise<Pack[]> {
  const clash = r.packFiles.filter(p => installed.some(x => x.id === p.id));
  if (!clash.length) return r.made;
  const names = [...new Set(clash.map(p => pickAny(p.title, lang())))].join(', ');
  if (await confirmBox(t('packFileMerge', { list: names }), t('packFileMergeYes'))) return r.made;
  return r.made.filter(p => !clash.includes(p));
}

/** `served`: packs from the server, taken as they are (whoever imported the game had them checked) */
export async function storePacks(existing: Pack[], incoming: Pack[], served = false): Promise<Pack[]> {
  const merged = new Map<string, Pack>();
  // a game added again is read fresh: the new import is the base of the merge (so everything newer versions of
  // MomoGram read from a game, like icons, pictures or music, arrives), and names, region exclusives and songs of
  // the versions already stored are merged in. A file both versions have comes from the base (animation indices
  // differ between regions); the other version's other files (its music) stay.
  for (const p of [...incoming, ...existing.filter(x => incoming.some(i => i.id === x.id))]) {
    const m = merged.get(p.id);
    merged.set(p.id, m ? mergePacks(m, p) : p);
  }
  const ps = [...merged.values()];
  unchanged.clear();
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    // Torus mode: the answers of the stored version stay (same picture), the rest is checked now, before the
    // comparison below, so a game read again with nothing new keeps its revision
    const was = existing.find(x => x.id === p.id);
    if (was) keepTorusMarks(p, was);
    // which puzzles each mode plays: decided here, once, and kept in the pack (game/mode-check.ts)
    if (!served || !p.modeGen) await checkPackModes(p);
    if (p.icon) p.icon = slimIcon(p.icon);
    const drop = await oneRelease(p);
    // a game read again that brings nothing new (same puzzles, names, music, pictures, …) is left alone: no new
    // revision (so nothing is uploaded again); only the note of which importer read it is updated
    const old = existing.find(x => x.id === p.id);
    if (old) {
      const before = await storedFiles(p.id);
      const after = new Map(before);
      for (const a of (p as Pack & { assets?: Array<{ name: string; data: Uint8Array }> }).assets ?? []) if (!drop.has(a.name)) after.set(a.name, await sha1(a.data));
      for (const f of drop) after.delete(f);
      const ka = await contentKey({ ...p, rev: old.rev }, after), kb = await contentKey(old, before);
      const same = ka === kb;
      if (same) {
        const { scan: _s, ...oldSrc } = old.source;
        const kept: Pack = { ...old, source: { ...oldSrc, scans: joinScans(scansOf(old), scansOf(p)) } };
        await storage.savePack(kept);
        setExpected(p.id, []); // (only once the new version is stored: a failed save keeps the check)
        unchanged.add(p.id);
        ps[i] = kept;
        continue;
      }
    }
    const { assets, ...rest } = p;
    for (const a of assets ?? []) if (!drop.has(a.name)) await storage.saveAsset(p.id, a.name, a.data);
    for (const f of drop) await storage.deleteAsset(p.id, f).catch(() => {});
    delete (p as any).assets;
    await storage.savePack(rest as Pack);
    setExpected(p.id, []);
  }
  // files a new version of a pack replaced
  await storage.sweepAssets().catch(() => {});
  return [...existing.filter(x => !merged.has(x.id)), ...ps].sort((a, b) => pickAny(a.title, 'en').localeCompare(pickAny(b.title, 'en')));
}
