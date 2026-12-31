// Connection to a MomoGram server (server/api.php): accounts, the synced save and the shared pack shelf.
// The server address is set per device; every profile can log in to its own account.
import { Mode, activeProfile, makeSave, mergeSave, onLocalChange, isSaveFile, profiles, switchProfile, createProfile, rekeyProfile, SaveFile, setServerTime, nowIso } from './store';
import { sha1 } from './util/files';
import { replacedPackIds } from './packs/importers/index';
import { noteCall } from './debug';
import './packs/importers/all';

export interface Account { name: string; token: string; admin: boolean; rev: number; synced?: string; /** a fingerprint of the save last sent or received at `rev` */ sent?: string }
export interface ServerPack {
  id: string; size: number; updated: string; by: string | null; meta: { title?: any; puzzles?: number; platform?: string; icon?: any; rev?: number; torus?: number };
  /** stored as pack.json + files (servers from API 2 on): `music` bytes of `size` can be left out */
  split?: boolean; music?: number;
}
export interface SplitAsset { name: string; hash: string; size: number; music: boolean }

const SKEY = 'momogram.server';
const akey = (id = activeProfile().id) => `momogram.account.${id}`;

/** the server's address, always over HTTPS (passwords and logins never travel unencrypted) */
export function serverUrl(): string { const u = localStorage.getItem(SKEY) || ''; return u ? 'https://' + serverHost(u) : ''; }
/** the address without "https://" (what the player types) */
export function serverHost(u = localStorage.getItem(SKEY) || ''): string { return u.trim().replace(/^[a-z]+:\/\//i, '').replace(/\/+$/, ''); }
export function setServerUrl(u: string) {
  const host = serverHost(u);
  if (host) localStorage.setItem(SKEY, 'https://' + host); else localStorage.removeItem(SKEY);
  apiVersion = 0; // another server may speak another version
}
/** the account name of a login the server dropped (shown until the player logs in again) */
export function loggedOut(): string | null { return localStorage.getItem('momogram.loggedout.' + activeProfile().id); }
export function account(): Account | null { try { return JSON.parse(localStorage.getItem(akey()) || 'null'); } catch { return null; } }
function storeAccount(a: Account | null, id?: string) { if (a) localStorage.setItem(akey(id), JSON.stringify(a)); else localStorage.removeItem(akey(id)); }

export class ServerError extends Error { /** the request (api.php a=…) it came from */ call?: string; constructor(public code: string, public status: number, public data?: any) { super(code); } }

function endpoint(a: string, args: Record<string, string | number> = {}): string {
  const base = serverUrl();
  if (!base) throw new ServerError('noserver', 0);
  // the address may be the folder or api.php itself
  const api = /\.php$/i.test(base) ? base : base + '/api.php';
  return api + '?' + new URLSearchParams({ a, ...Object.fromEntries(Object.entries(args).map(([k, v]) => [k, String(v)])) });
}

/** gzip a text (null where the browser can't) */
async function gzip(text: string): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try { return new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()); } catch { return null; }
}
/** a short fingerprint of a save's content (its time left out) */
function fingerprint(s: SaveFile): string {
  const text = JSON.stringify({ ...s, saved: '' });
  let a = 0x811c9dc5, b = 0x01000193;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193) >>> 0; b = Math.imul(b ^ c, 0x5bd1e995) >>> 0; }
  return a.toString(36) + b.toString(36) + text.length.toString(36);
}

async function call(a: string, opts: { method?: string; json?: unknown; body?: BodyInit; args?: Record<string, string | number>; raw?: boolean; keepalive?: boolean; token?: string; signal?: AbortSignal; gzip?: boolean; gzipped?: boolean } = {}): Promise<any> {
  const headers: Record<string, string> = {};
  const tok = opts.token ?? account()?.token;
  if (tok) headers['X-Momo-Token'] = tok;
  let body = opts.body;
  if (opts.json !== undefined) {
    const text = JSON.stringify(opts.json), packed = opts.gzip ? await gzip(text) : null;
    if (packed) { body = packed as BodyInit; headers['X-Momo-Gzip'] = '1'; } else body = text;
    headers['Content-Type'] = 'application/json';
  }
  else if (opts.gzipped) { headers['Content-Type'] = 'application/json'; headers['X-Momo-Gzip'] = '1'; }
  else if (body) headers['Content-Type'] = 'application/octet-stream';
  // a request that never answers (phone put away mid-request) must not block all later syncs
  const ctl = new AbortController();
  const outer = () => ctl.abort();
  opts.signal?.addEventListener('abort', outer, { once: true });
  // whose login this is: a 401 logs out that profile, even if the player switched meanwhile
  const who = activeProfile().id;
  // pack_split embeds the full pack.json (large libraries); blob / upload_part / blob_part transfers can be many MB
  const long = opts.raw || a === 'upload_part' || a === 'blob_part' || a === 'pack_split' || a === 'pack_put';
  const timeout = window.setTimeout(() => ctl.abort(), long ? 300000 : 30000);
  let r: Response;
  const started = performance.now();
  try { r = await fetch(endpoint(a, opts.args), { method: opts.method ?? (body ? 'POST' : 'GET'), headers, body, keepalive: opts.keepalive, signal: ctl.signal }); }
  catch {
    window.clearTimeout(timeout); opts.signal?.removeEventListener('abort', outer); noteCall(a, 0, performance.now() - started);
    // no answer in time (our own limit, not the player's cancel), or none at all
    throw failed(a, new ServerError(ctl.signal.aborted && !opts.signal?.aborted ? 'timeout' : 'offline', 0));
  }
  noteCall(a, r.status, performance.now() - started);
  try { return await readResponse(r, opts.raw, tok ? { who, tok } : undefined); }
  catch (e) { throw failed(a, e); } finally { window.clearTimeout(timeout); opts.signal?.removeEventListener('abort', outer); }
}

/** which request failed (the sync error's details name it) */
function failed<E>(a: string, e: E): E { if (e instanceof ServerError) e.call = a; return e; }
/**
 * Why no answer came (a browser says nothing about it): the device is offline; the server answers, but the browser may
 * not read it (an error page of the host or a firewall, without the header that allows it); or it can't be reached.
 */
export async function whyNoAnswer(): Promise<'device' | 'blocked' | 'unreachable'> {
  if (navigator.onLine === false) return 'device';
  const ctl = new AbortController(), timer = window.setTimeout(() => ctl.abort(), 10000);
  try { await fetch(endpoint('info'), { mode: 'no-cors', cache: 'no-store', signal: ctl.signal }); return 'blocked'; }
  catch { return 'unreachable'; }
  finally { window.clearTimeout(timer); }
}

async function readResponse(r: Response, raw?: boolean, sent?: { who: string; tok: string }): Promise<any> {
  const opts = { raw };
  if (opts.raw && r.ok) {
    const buf = new Uint8Array(await r.arrayBuffer());
    // a proxy that gzip-compresses or truncates the body would break SHA-1 checks on music files
    const cl = r.headers.get('Content-Length');
    if (cl && Number(cl) !== buf.length) throw new ServerError('truncated', r.status, { want: Number(cl), got: buf.length });
    return buf;
  }
  let data: any = null;
  try { data = await r.json(); } catch { throw new ServerError(r.ok ? 'notmomogram' : 'http' + r.status, r.status); }
  if (data?.now) setServerTime(data.now);
  if (!r.ok) {
    // the server doesn't know this login any more: say so instead of quietly stopping to sync
    // (only the profile whose token it was, and only if it still has that token: not a newer login)
    if (r.status === 401 && sent) {
      let a: Account | null = null;
      try { a = JSON.parse(localStorage.getItem(akey(sent.who)) || 'null'); } catch { a = null; }
      if (a && a.token === sent.tok) { localStorage.setItem('momogram.loggedout.' + sent.who, a.name); storeAccount(null, sent.who); emit(); }
    }
    throw new ServerError(data?.error || 'http' + r.status, r.status, data);
  }
  return data;
}

export async function serverInfo(): Promise<{ register: boolean }> {
  const d = await call('info');
  if (d?.app !== 'momogram') throw new ServerError('notmomogram', 0);
  return d;
}

// ---- status for the UI ----
export type SyncState = 'off' | 'idle' | 'syncing' | 'error';
let state: SyncState = 'off', lastError = '';
/** the last sync's error in full: HTTP status (0: no answer), request, when */
let lastFail: { status: number; call: string; at: number } | null = null;
const watchers: Array<() => void> = [];
export function onSyncChange(f: () => void) { watchers.push(f); }
export function offSyncChange(f: () => void) { const i = watchers.indexOf(f); if (i >= 0) watchers.splice(i, 1); }
function emit() { for (const f of watchers) try { f(); } catch { /* ignore */ } }
export function syncState(): { state: SyncState; error: string; fail: typeof lastFail } { return { state: account() ? state : 'off', error: lastError, fail: lastError ? lastFail : null }; }

/** log in or create an account, then join it with a profile on this device */
export async function signIn(name: string, password: string, invite?: string, ask?: (q: { local: string; remote: string }) => Promise<'merge' | 'separate'>): Promise<void> {
  const d = invite !== undefined ? await call('register', { json: { name, password, invite } }) : await call('login', { json: { name, password } });
  const tok: string = d.token;
  const saved = await call('save', { token: tok });
  const remote: SaveFile | null = isSaveFile(saved.data) ? saved.data : null;
  const me = activeProfile();
  if (remote && remote.profile.id !== me.id) {
    // the account already has a profile: use it here, or join this device's current profile with it
    if (profiles().some(p => p.id === remote.profile.id)) switchProfile(remote.profile.id);
    else if (ask && (await ask({ local: me.name, remote: remote.profile.name })) === 'merge') rekeyProfile(me.id, remote.profile.id, remote.profile.name);
    // kept apart: name it after the account, so two profiles called "Player" can't be mixed up
    else createProfile(profiles().some(p => p.name === remote.profile.name) ? d.user.name : remote.profile.name, remote.profile.id);
  }
  storeAccount({ name: d.user.name, admin: !!d.user.admin, token: tok, rev: 0 });
  localStorage.removeItem('momogram.loggedout.' + activeProfile().id);
  await sync();
}

export async function signOut() {
  localStorage.removeItem('momogram.loggedout.' + activeProfile().id);
  const a = account();
  if (a) call('logout', { method: 'POST', token: a.token }).catch(() => {});
  storeAccount(null);
  scoresCache = null; localStorage.removeItem('momogram.scores.' + activeProfile().id);
  emit();
}

/** one sync: when, how long, what it did, or why it failed (HTTP status, request) */
export interface SyncEntry { at: number; ms: number; got?: boolean; sent?: boolean; error?: string; status?: number; call?: string }
const LOG_KEY = 'momogram.synclog', LOG_LEN = 30;
let log: SyncEntry[] | null = null;
/** the last syncs, oldest first (kept over a restart: an error is often looked for later) */
export function syncLog(): SyncEntry[] {
  if (!log) try { const l = JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); log = Array.isArray(l) ? l : []; } catch { log = []; }
  return log!;
}
function logSync(e: SyncEntry) {
  const l = syncLog(); l.push(e); if (l.length > LOG_LEN) l.splice(0, l.length - LOG_LEN);
  try { localStorage.setItem(LOG_KEY, JSON.stringify(l)); } catch { /* full: only in memory */ }
}
/** something here is not on the server yet */
export const unsent = (): boolean => dirty;
/** what the running sync did so far */
let did = { got: false, sent: false };

let running: Promise<boolean> | null = null, again = false;
/** bring this device and the server to the same state; returns true when something here changed */
export function sync(): Promise<boolean> {
  if (running) { again = true; return running; }
  running = (async () => {
    let changedHere = false;
    // a change made while this sync runs may not be in what it sent: it stays to be sent
    const seen = changes, began = Date.now();
    did = { got: false, sent: false };
    try {
      do {
        again = false;
        changedHere = (await syncOnce()) || changedHere;
      } while (again);
      lastError = ''; state = 'idle'; if (changes === seen) dirty = false;
      if (account()) logSync({ at: Date.now(), ms: Date.now() - began, ...did });
      // the high scores are worked out from everyone's saves (the server's costliest answer): after a sync only while
      // they are on the screen, else at most every few minutes
      if (document.querySelector('.scores, .player-page') || Date.now() - scoresAt > 5 * 60_000) await refreshScores().catch(() => {});
    } catch (e: any) {
      lastError = e instanceof ServerError ? e.code : String(e?.message || e); state = 'error';
      lastFail = { status: e instanceof ServerError ? e.status : -1, call: e instanceof ServerError ? e.call ?? '' : '', at: Date.now() };
      logSync({ at: Date.now(), ms: Date.now() - began, error: lastError, status: lastFail.status, call: lastFail.call });
    } finally { running = null; emit(); }
    return changedHere;
  })();
  state = 'syncing'; emit();
  return running;
}

async function syncOnce(): Promise<boolean> {
  const a = account();
  if (!a || !serverUrl()) return false;
  const profileId = activeProfile().id;
  let changed = false;
  for (let tries = 0; tries < 4; tries++) {
    // nothing new on the server since the last sync: it only says so (servers before 0.65 send the save anyway)
    const known = tries === 0 && a.rev && a.sent ? a.rev : 0;
    const got = await call('save', known ? { args: { have: known } } : {});
    // another profile became active meanwhile: its data must not go to this account
    if (activeProfile().id !== profileId) return changed;
    if (isSaveFile(got.data) && got.data.profile.id === profileId) { if (mergeSave(got.data)) { changed = true; did.got = true; } }
    const mine = makeSave();
    if (mine.profile.id !== profileId) return changed;
    // nothing new here: don't write the same thing back
    // signed out (or in again) while the request ran: don't bring the old login back
    const still = () => account()?.token === a.token && activeProfile().id === profileId;
    const print = fingerprint(mine);
    if (got.same && print === a.sent) { if (still()) storeAccount({ ...a, synced: new Date().toISOString() }, profileId); return changed; }
    if (got.rev && isSaveFile(got.data) && sameContent(got.data, mine)) { if (still()) storeAccount({ ...a, rev: got.rev, sent: print, synced: new Date().toISOString() }, profileId); return changed; }
    try {
      const put = await call('save', { method: 'PUT', json: mine, args: { rev: got.rev }, gzip: true });
      did.sent = true;
      if (still()) storeAccount({ ...a, rev: put.rev, sent: print, synced: new Date().toISOString() }, profileId);
      return changed;
    } catch (e) {
      if (e instanceof ServerError && e.code === 'changed') continue; // another device saved meanwhile: merge again
      throw e;
    }
  }
  throw new ServerError('busy', 409);
}

function sameContent(a: SaveFile, b: SaveFile): boolean {
  const strip = (s: SaveFile) => JSON.stringify({ ...s, saved: '' });
  return strip(a) === strip(b);
}

// sync a few seconds after something changed, when the app goes to the background and when it starts
let timer = 0, dirty = false, changes = 0;
export function startAutoSync(onRemoteChange: () => void) {
  const run = () => { timer = 0; if (account()) sync().then(c => { if (c) onRemoteChange(); }); };
  // (a board being played: kept to send, with the next sync or when the app is put away – not a sync of its own every
  // few seconds of play)
  onLocalChange(quiet => { changes++; if (!account()) return; dirty = true; if (quiet) return; clearTimeout(timer); timer = window.setTimeout(run, 4000); });
  document.addEventListener('visibilitychange', () => {
    // put away: send what changed since the last sync (only then)
    if (document.visibilityState === 'hidden') { clearTimeout(timer); timer = 0; if (dirty) flush(); }
    else run();
  });
  window.addEventListener('online', run);
  run();
}
/** last chance to send before the app is put away: a plain upload that survives the page closing */
async function flush() {
  const a = account();
  if (!a) return;
  const save = makeSave(), text = JSON.stringify(save);
  // compressed, a save fits the 64 KB a keepalive request may carry (one of 250 KB is about 30 KB)
  const packed = await gzip(text);
  const size = packed?.length ?? text.length;
  if (size > 60000) { sync(); return; } // still too big for a keepalive request: try normally
  const began = Date.now();
  call('save', { method: 'PUT', body: (packed ?? text) as BodyInit, args: { rev: a.rev }, keepalive: true, gzipped: !!packed })
    .then(r => { logSync({ at: Date.now(), ms: Date.now() - began, sent: true }); if (account()?.token === a.token) storeAccount({ ...a, rev: r.rev, sent: fingerprint(save), synced: new Date().toISOString() }); })
    .catch(() => sync());
}

// ---- high scores of everyone on the server (kept for offline use) ----
export interface ScoreStats { solved: number; week?: number; records?: number; medals: Record<string, number>; packs: Record<string, number>; time: number; points?: number; elo?: number; peak?: number; rated?: number; /** PixELO at the end of each day played (newer servers) */ hist?: Array<[string, number]> }
export interface Scores { users: Array<ScoreStats & { name: string; modes?: Partial<Record<Mode, ScoreStats>>; practice?: Record<string, number>; bonus?: number; total?: number }>; best: Record<string, Array<[string, number, string?, string?, number?]>> }
let scoresCache: Scores | null = null, scoresOf = '';
export function scores(): Scores | null {
  if (!account()) return null;
  if (scoresOf !== activeProfile().id) { scoresCache = null; scoresOf = activeProfile().id; }
  if (!scoresCache) try { scoresCache = JSON.parse(localStorage.getItem('momogram.scores.' + activeProfile().id) || 'null'); } catch { /* ignore */ }
  return scoresCache;
}
let scoresAt = 0;
export async function refreshScores(): Promise<Scores | null> {
  if (!account()) return null;
  scoresCache = await call('scores'); scoresOf = activeProfile().id; scoresAt = Date.now();
  try { localStorage.setItem('momogram.scores.' + activeProfile().id, JSON.stringify(scoresCache)); } catch { /* full */ }
  return scoresCache;
}

// ---- admin ----
export interface ServerUser { name: string; admin: boolean; locked?: boolean; created?: string; seen?: string | null; me?: boolean }
export async function serverUsers(): Promise<ServerUser[]> { return (await call('users')).users; }
export async function addUser(name: string, password: string) { await call('user_add', { json: { name, password } }); }
export async function lockUser(name: string, locked: boolean) { await call('user_lock', { json: { name, locked } }); }
export async function deleteUser(name: string) { await call('user_delete', { json: { name } }); }
export async function setPassword(name: string, password: string) { await call('set_password', { json: { name, password } }); }

// ---- the daily puzzles: the same for everyone on a date, from the server's packs ----
/** a daily puzzle: where it is (newer servers send only that, its size and the game's name; older ones the picture too) */
export interface DailyEntry { pack: string; level: string; puzzle: string; rows?: string[]; w?: number; h?: number; title?: Record<string, string> | null; color?: any; colorGame?: boolean; mega?: any; sure?: boolean; mx?: string; /** par time (s) before the mode's factor, from the pack's import numbers */ par?: number; /** the daily: the mode it is played in */ mode?: string }
/** a day's daily puzzles for a mode (each mode has its own) */
export type DailyDay = { date: string; sizes: Array<{ size: number; puzzles: DailyEntry[] }> };
export async function daily(date: string, mode = 'normal'): Promise<DailyDay> {
  // kept on this device like the all-modes answer: a day's draw doesn't change, so it opens at once the next time
  const key = `momogram.daily.${serverHost()}.${mode}.${date}`;
  try { const v = JSON.parse(localStorage.getItem(key) || 'null'); if (v?.sizes) return v; } catch { /* none */ }
  const r: DailyDay = await call('daily', { args: mode === 'normal' ? { date } : { date, mode } });
  // (tomorrow's may still change on the server: only today and earlier are kept)
  if (r?.sizes && date <= serverToday()) { try { pruneDaily(date); localStorage.setItem(key, JSON.stringify(r)); } catch { /* full */ } }
  return r;
}
/**
 * Every mode's daily puzzles of a date in one answer, kept on this device for the day (fetched at the start, so the
 * daily opens at once). A server older than this answers without `modes`: then each mode is asked on its own.
 */
const dailyKept = new Map<string, Promise<Record<string, DailyDay> | null>>();
export function dailyAll(date: string): Promise<Record<string, DailyDay> | null> {
  const key = `momogram.daily.${serverHost()}.${date}`;
  let p = dailyKept.get(key);
  if (!p) {
    p = (async () => {
      try { const v = JSON.parse(localStorage.getItem(key) || 'null'); if (v?.modes) return v.modes; } catch { /* none */ }
      // a server that couldn't answer it (an older one, or one that fails on it) isn't asked again that day: each
      // mode is fetched (and kept) on its own instead, without first waiting for this one to fail again
      if (sessionStorage.getItem(key + '.failed')) return null;
      let offline = false;
      const r = await call('daily', { args: { date, all: 1 } }).catch(e => { offline = e instanceof ServerError && e.status === 0; return null; });
      // (being offline once says nothing about the server: asked again next time)
      if (!r?.modes) { if (!offline) try { sessionStorage.setItem(key + '.failed', '1'); } catch { /* none */ } return null; }
      // a day the server hasn't fixed yet (after local midnight it is still yesterday in UTC): not kept, it may change
      if (date <= serverToday()) try {
        pruneDaily(date);
        localStorage.setItem(key, JSON.stringify(r));
      } catch { /* full */ }
      return r.modes;
    })();
    dailyKept.set(key, p);
    p.then(v => { if (!v) dailyKept.delete(key); });
  }
  return p;
}
/** today in UTC by the server's clock (the server fixes a day's draw from then on) */
const serverToday = () => nowIso().slice(0, 10);
/** only the last few days' dailies are kept */
/**
 * The daily of a date, the same in every mode (servers of 0.67.1 and later): per size one puzzle of every mode (colour:
 * a few candidates when none was checked by the importer). Kept on this device; null from an older server.
 */
const mixKept = new Map<string, Promise<DailyDay | null>>();
export function dailyMix(date: string): Promise<DailyDay | null> {
  const key = `momogram.daily.${serverHost()}.mix.${date}`;
  let p = mixKept.get(key);
  if (!p) {
    p = (async () => {
      try { const v = JSON.parse(localStorage.getItem(key) || 'null'); if (v?.mix) return v; } catch { /* none */ }
      const r = await call('daily', { args: { date, mix: 1 } });
      if (!r?.mix) return null;
      // (fixed: the server draws a day once; before 0.67.12 tomorrow's could still change: only today and earlier kept)
      if (r.fixed || date <= serverToday()) try { pruneDaily(date); localStorage.setItem(key, JSON.stringify(r)); } catch { /* full */ }
      return r;
    })();
    // a failed answer (offline) is asked again next time
    p.catch(() => mixKept.delete(key));
    mixKept.set(key, p);
  }
  return p;
}
function pruneDaily(date: string) {
  for (const k of Object.keys(localStorage)) if (k.startsWith('momogram.daily.') && /\d{4}-\d\d-\d\d$/.test(k) && k.slice(-10) < dayBefore(date, 3)) localStorage.removeItem(k);
}
const dayBefore = (d: string, n: number) => new Date(Date.parse(d + 'T12:00:00Z') - n * 86400000).toISOString().slice(0, 10);

// ---- packs on the server ----
export async function serverPacks(): Promise<ServerPack[]> {
  const list: ServerPack[] = (await call('packs')).packs;
  const ids = new Set(list.map(s => s.id));
  // older pack ids replaced by a shared one (the importers say which) — hidden when the replacement is also there
  const replaced = replacedPackIds();
  const visible = list.filter(s => {
    const better = replaced[s.id];
    return !better || !ids.has(better);
  });
  // remembered (per profile) for the "newer version on the server" badges in the library
  try { localStorage.setItem('momogram.serverpacks.' + activeProfile().id, JSON.stringify(visible.map(s => ({ id: s.id, rev: s.meta?.rev ?? 1 })))); } catch { /* full */ }
  return visible;
}
/** the server's pack revisions as last seen (no request) */
export function knownServerRevs(): Map<string, number> {
  if (!account()) return new Map();
  try { return new Map((JSON.parse(localStorage.getItem('momogram.serverpacks.' + activeProfile().id) || '[]') as Array<{ id: string; rev: number }>).map(x => [x.id, x.rev])); }
  catch { return new Map(); }
}
export async function downloadPack(id: string): Promise<Uint8Array> { return call('pack', { args: { id }, raw: true }); }
/** a split pack: its pack.json and file list, or null when the server keeps it as one zip (older uploads) */
export async function packSplit(id: string): Promise<{ pack: any; assets: SplitAsset[] } | null> {
  const r = await call('pack_split', { args: { id } });
  return r.kind === 'split' ? { pack: r.pack, assets: r.assets } : null;
}
export async function downloadBlob(hash: string, signal?: AbortSignal): Promise<Uint8Array> { return call('blob', { args: { hash }, raw: true, signal }); }

/**
 * Upload as pack.json + files: only the files the server doesn't have yet are sent (the same song in nine packs
 * goes up once). `files` gives each file's data on demand, so they aren't all in memory together.
 */
export async function uploadPackSplit(id: string, meta: ServerPack['meta'], pack: unknown, files: Array<{ name: string; hash: string; size: number; music: boolean; data: () => Promise<Uint8Array | undefined> }>, progress?: (done: number) => void): Promise<'sent' | 'same' | 'newer'> {
  // the server has this version or a newer one already: nothing is sent at all
  try { await call('upload_check', { args: { id, rev: meta.rev ?? 1 } }); }
  catch (e) { if (e instanceof ServerError && e.code === 'have') { progress?.(1); return haveNewer(e, meta); } if (!(e instanceof ServerError && e.code === 'unknown')) throw e; }
  const { missing } = await call('blobs_missing', { json: { hashes: [...new Set(files.map(f => f.hash))] } }) as { missing: string[] };
  const need = files.filter((f, i) => missing.includes(f.hash) && files.findIndex(g => g.hash === f.hash) === i);
  const part = 4 << 20;
  for (let k = 0; k < need.length; k++) {
    const f = need[k];
    const d = await f.data();
    if (!d) throw new ServerError('missing', 0);
    // the hash on the file list must match the bytes we send (a bad IndexedDB decompress would fail here)
    if (await sha1(d) !== f.hash) throw new ServerError('hash', 0);
    const n = Math.max(1, Math.ceil(d.length / part));
    for (let i = 0; i < n; i++) {
      await call('blob_part', { method: 'POST', body: d.slice(i * part, (i + 1) * part), args: { hash: f.hash, i, n } });
      progress?.(Math.min(0.99, (k + (i + 1) / n) / need.length));
    }
  }
  try { await call('pack_put', { json: { id, meta, pack, assets: files.map(({ name, hash, music }) => ({ name, hash, music })) } }); }
  catch (e) { if (e instanceof ServerError && e.code === 'have') { progress?.(1); return haveNewer(e, meta); } throw e; }
  progress?.(1);
  return 'sent';
}
/** the server already has this version (nothing to do) or a newer one (the player should know: theirs wasn't sent) */
function haveNewer(e: ServerError, meta: ServerPack['meta']): 'same' | 'newer' {
  const theirs = Number((e as any).data?.rev ?? 0);
  return theirs > (meta.rev ?? 1) ? 'newer' : 'same';
}
/** the server's API version (2: split packs) */
let apiVersion = 0;
export async function serverApi(): Promise<number> {
  if (apiVersion) return apiVersion;
  // a failed request (offline) is not remembered: the next call asks again
  try { apiVersion = (await call('info')).api ?? 1; return apiVersion; } catch { return 1; }
}
export async function deleteServerPack(id: string) { await call('pack_delete', { method: 'POST', args: { id } }); }
export async function uploadPack(id: string, meta: ServerPack['meta'], zip: Uint8Array, progress?: (done: number) => void): Promise<'sent' | 'same' | 'newer'> {
  let b: any;
  try { b = await call('upload_begin', { json: { id, meta } }); }
  catch (e) {
    // the server already has this version or a newer one: nothing to send
    if (e instanceof ServerError && e.code === 'have') { progress?.(1); return haveNewer(e, meta); }
    throw e;
  }
  const part: number = b.part || 4 << 20;
  const parts = Math.max(1, Math.ceil(zip.length / part));
  for (let i = 0; i < parts; i++) {
    await call('upload_part', { method: 'POST', body: zip.slice(i * part, (i + 1) * part), args: { upload: b.upload, i } });
    progress?.((i + 1) / parts);
  }
  await call('upload_end', { method: 'POST', args: { upload: b.upload } });
  return 'sent';
}

// ---- opt-in play recordings (game/recorder.ts): telemetry.php beside api.php, its own files, not the database ----
function telemetryUrl(a: string): string {
  const base = serverUrl();
  if (!base) throw new ServerError('noserver', 0);
  const dir = /\.php$/i.test(base) ? base.replace(/\/[^/]*$/, '') : base;
  return dir + '/telemetry.php?a=' + a;
}
async function telemetryCall(a: string, json?: unknown): Promise<any> {
  const tok = account()?.token;
  if (!tok) throw new ServerError('login', 401);
  let r: Response;
  try { r = await fetch(telemetryUrl(a), { method: json === undefined ? 'GET' : 'POST', headers: { 'X-Momo-Token': tok, ...(json === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: json === undefined ? undefined : JSON.stringify(json) }); }
  catch { throw new ServerError('offline', 0); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ServerError(j?.error ?? 'server', r.status);
  return j;
}
const TQ = () => 'momogram.telemetryQueue.' + activeProfile().id;
/** send a solve's recording; kept on the device (up to 20) while the server can't be reached, sent with the next one */
export async function sendRecording(rec: unknown): Promise<void> {
  let queue: unknown[] = [];
  try { queue = JSON.parse(localStorage.getItem(TQ()) || '[]'); } catch { /* broken: start over */ }
  queue.push(rec);
  while (queue.length) {
    try { await telemetryCall('add', queue[0]); queue.shift(); }
    catch (e) {
      // an old server without telemetry.php, or a recording it refuses: dropped. Offline: kept for later.
      if (!(e instanceof ServerError) || e.status !== 0) queue.shift(); else break;
    }
  }
  try { if (queue.length) localStorage.setItem(TQ(), JSON.stringify(queue.slice(-20))); else localStorage.removeItem(TQ()); } catch { /* full */ }
}
/** how many recordings of yours the server keeps, and whether it takes new ones (an admin can stop that) */
export async function recordingCount(): Promise<{ n: number; paused: boolean; total?: number; users?: number; per?: Record<string, number> }> {
  const r = await telemetryCall('count');
  // admins also get all of them: how many, from how many players, per player
  return { n: r.n ?? 0, paused: !!r.paused, total: r.total, users: r.users, per: r.per };
}
/** admins: stop or start taking recordings on this server (players keep their option) */
export async function pauseRecordings(on: boolean): Promise<boolean> { return !!(await telemetryCall('pause', { on })).paused; }

// ---- debug reports (debug.ts): reports.php beside api.php, their own files, not the database ----
async function reportCall(a: string, opts: { json?: unknown; args?: Record<string, string>; raw?: boolean; post?: boolean } = {}): Promise<any> {
  const tok = account()?.token;
  if (!tok) throw new ServerError('login', 401);
  const url = telemetryUrl(a).replace('/telemetry.php?', '/reports.php?') + (opts.args ? '&' + new URLSearchParams(opts.args) : '');
  let r: Response;
  try {
    r = await fetch(url, { method: opts.json !== undefined || opts.post ? 'POST' : 'GET',
      headers: { 'X-Momo-Token': tok, ...(opts.json === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: opts.json === undefined ? undefined : JSON.stringify(opts.json) });
  } catch { throw new ServerError('offline', 0); }
  if (opts.raw && r.ok) return new Uint8Array(await r.arrayBuffer());
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ServerError(j?.error ?? (r.status === 404 ? 'noreports' : 'server'), r.status);
  return j;
}
export async function sendReport(r: unknown): Promise<void> { await reportCall('add', { json: r }); }
export interface ReportInfo { id: string; at: string; by: string | null; version: string; text: string; size: number }
export async function reports(): Promise<ReportInfo[]> { return (await reportCall('list')).reports; }
export async function reportFile(id: string): Promise<Uint8Array> { return reportCall('get', { args: { id }, raw: true }); }
export async function deleteReport(id: string): Promise<void> { await reportCall('delete', { args: { id }, post: true }); }
