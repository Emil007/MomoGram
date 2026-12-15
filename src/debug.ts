import { Gamepads } from './input';
// Debug reports: a small, almost hidden button in the pause menu and at the bottom of the options. It gathers what is
// needed to understand a problem (the app and device, settings, the puzzle and its board, the last moves, the music,
// the last errors and server calls) with a screenshot, and sends it to the server with what the player writes about
// it, or saves it as a file. Admins download the reports in the options. Passwords and the account's token are not
// part of it.
import { h } from './app';
import { t } from './i18n';
import { settings, activeProfile } from './store';
import * as Sync from './sync';
import { download } from './util/files';
import { message } from './ui/dialog';

// ---- what happened lately (kept small, from the start of the app)
const LOG_MAX = 150, NET_MAX = 60;
const logs: Array<[number, string, string]> = [];
const net: Array<[number, string, number, number]> = [];
const t0 = Date.now();
const note = (kind: string, args: unknown[]) => {
  const text = args.map(a => a instanceof Error ? `${a.name}: ${a.message}\n${a.stack ?? ''}` : typeof a === 'string' ? a : (() => { try { return JSON.stringify(a); } catch { return String(a); } })()).join(' ');
  logs.push([Date.now() - t0, kind, text.slice(0, 2000)]);
  if (logs.length > LOG_MAX) logs.shift();
};
for (const k of ['error', 'warn'] as const) {
  const orig = console[k].bind(console);
  console[k] = (...a: unknown[]) => { note(k, a); orig(...a); };
}
addEventListener('error', e => note('uncaught', [e.error ?? e.message, `${e.filename}:${e.lineno}:${e.colno}`]));
addEventListener('unhandledrejection', e => note('rejection', [e.reason]));
/** a server call (sync.ts): its name, the HTTP status, how long it took */
export function noteCall(a: string, status: number, ms: number) {
  net.push([Date.now() - t0, a, status, Math.round(ms)]);
  if (net.length > NET_MAX) net.shift();
}

// ---- the puzzle being played (set by app.ts while a board is on screen, kept after it as the last one)
export interface PlayContext { [k: string]: unknown }
let ctxFn: (() => PlayContext) | null = null;
let lastCtx: PlayContext | null = null;
export function setPlayContext(f: (() => PlayContext) | null) {
  if (!f && ctxFn) { try { lastCtx = { ...ctxFn(), ended: true }; } catch { /* gone */ } }
  ctxFn = f;
}

async function gather(): Promise<Record<string, unknown>> {
  const nav = navigator as Navigator & { deviceMemory?: number; userAgentData?: { platform?: string; mobile?: boolean } };
  let storage: unknown;
  try { storage = await navigator.storage?.estimate?.(); } catch { /* none */ }
  let play: PlayContext | null = null;
  try { play = ctxFn ? ctxFn() : lastCtx; } catch (e) { play = { error: String(e) }; }
  const acc = Sync.account();
  return {
    version: (window as any).MOMOGRAM_VERSION, at: new Date().toISOString(), uptimeMs: Date.now() - t0,
    device: {
      ua: navigator.userAgent, platform: nav.userAgentData?.platform ?? navigator.platform, mobile: nav.userAgentData?.mobile,
      lang: navigator.language, screen: `${screen.width}x${screen.height}`, window: `${innerWidth}x${innerHeight}`, dpr: devicePixelRatio,
      touch: navigator.maxTouchPoints, memory: nav.deviceMemory, cores: navigator.hardwareConcurrency,
      standalone: matchMedia('(display-mode: standalone)').matches, apk: !!(window as any).Capacitor || /MomoGram-Android/.test(navigator.userAgent),
      electron: /Electron/.test(navigator.userAgent), pen: penSeen, storage,
    },
    profile: activeProfile().name, account: acc ? { name: acc.name, admin: !!acc.admin } : null, server: Sync.serverHost(),
    settings, route: location.hash, play,
    log: logs, net,
  };
}
let penSeen = false;
addEventListener('pointerdown', e => { if (e.pointerType === 'pen') penSeen = true; }, { capture: true, passive: true });

/** the screen as it looks now (null when the browser can't) */
/** why the full screenshot failed (sent with the report) */
let shotError = '';
async function shot(): Promise<string | null> {
  shotError = '';
  // (loaded only when a report is made)
  try { const { toPng } = await import('html-to-image'); return await toPng(document.documentElement, { width: innerWidth, height: innerHeight, pixelRatio: Math.min(2, devicePixelRatio), skipFonts: true, cacheBust: false, backgroundColor: getComputedStyle(document.body).backgroundColor }); }
  catch (e) { shotError = String((e as Error)?.message ?? e ?? 'failed') || 'failed'; console.warn('screenshot', e); }
  // the page couldn't be drawn (some browsers refuse): at least the board, from its own canvases where they are on screen
  try {
    const k = Math.min(2, devicePixelRatio), c = document.createElement('canvas');
    c.width = Math.round(innerWidth * k); c.height = Math.round(innerHeight * k);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = getComputedStyle(document.body).backgroundColor || '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    let any = false;
    for (const cv of document.querySelectorAll('canvas')) {
      const r = cv.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) continue;
      try { ctx.drawImage(cv, r.left * k, r.top * k, r.width * k, r.height * k); any = true; } catch { /* tainted */ }
    }
    return any ? c.toDataURL('image/png') : null;
  } catch (e) { shotError += ' / ' + String((e as Error)?.message ?? e); return null; }
}

/** the report dialog. `hide` (the pause menu) is out of the way while the screenshot is taken */
export async function debugReport(hide?: HTMLElement | null) {
  hide?.setAttribute('hidden', '');
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const [img, data] = await Promise.all([shot(), gather()]);
  hide?.removeAttribute('hidden');
  const text = h('textarea', { class: 'text debug-text', rows: 4, placeholder: t('debugWhat') }) as HTMLTextAreaElement;
  const withShot = h('input', { type: 'checkbox', checked: true }) as HTMLInputElement;
  const say = h('p', { class: 'fine' });
  const box = h('div', { class: 'modal' });
  const close = () => box.remove();
  const report = () => ({ text: text.value.trim(), ...data, shot: img && withShot.checked ? img : null, shotError: shotError || undefined });
  const send = h('button', { class: 'btn primary', onClick: async () => {
    send.disabled = true; say.textContent = '…';
    try { await Sync.sendReport(report()); close(); void message(t('debugSent')); }
    catch (e) { send.disabled = false; say.textContent = '✕ ' + ((e as Error).message || e); }
  } }, t('debugSend')) as HTMLButtonElement;
  box.append(h('div', { class: 'card debug-card' },
    h('h2', {}, '🐞 ' + t('debugReport')),
    text,
    img ? h('label', { class: 'debug-shot-on' }, withShot, ' ' + t('debugShot')) : null,
    img ? h('img', { class: 'debug-shot', src: img, alt: '' }) : null,
    say,
    h('div', { class: 'row wrap' },
      h('button', { class: 'btn', onClick: close }, t('back')),
      h('button', { class: 'btn', onClick: () => download(`momogram-report-${data.at}.json`.replace(/[:]/g, '-'), JSON.stringify(report())) }, t('debugSave')),
      Sync.account() ? send : null)));
  document.body.append(box);
  text.focus();
}

/** a small button for the pause menu and the options */
export const debugButton = (hide?: () => HTMLElement | null) =>
  h('button', { class: 'btn ghost debug-btn', title: t('debugReport'), 'aria-label': t('debugReport'), onClick: () => void debugReport(hide?.()) }, '🐞');

/** admins: the reports on the server */
export async function reportsDialog() {
  const box = h('div', { class: 'modal' });
  const list = h('div', { class: 'debug-list' }, '…');
  box.append(h('div', { class: 'card' }, h('h2', {}, '🐞 ' + t('debugReports')), list, h('div', { class: 'row' }, h('button', { class: 'btn', onClick: () => box.remove() }, t('back')))));
  document.body.append(box);
  Gamepads.modal(box, () => box.remove(), box.firstElementChild as HTMLElement);
  const draw = async () => {
    let rs: Sync.ReportInfo[] = [];
    try { rs = await Sync.reports(); } catch (e) { list.textContent = '✕ ' + ((e as Error).message || e); return; }
    list.replaceChildren(...(rs.length ? rs.map(r => h('div', { class: 'debug-row' },
      h('span', {}, h('b', {}, r.by ?? '?'), ' · ' + new Date(r.at).toLocaleString() + ' · ' + r.version, h('br'), h('small', {}, r.text || '–')),
      h('button', { class: 'btn ghost', title: t('download'), onClick: async () => download(`momogram-report-${r.id}.json`, await Sync.reportFile(r.id)) }, '⤓'),
      h('button', { class: 'btn ghost', title: t('delete'), onClick: async () => { await Sync.deleteReport(r.id); void draw(); } }, '🗑'))) : [h('p', { class: 'fine' }, t('debugNone'))]));
  };
  void draw();
}
