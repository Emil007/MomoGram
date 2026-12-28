import './style.css';
import './debug';
import { boot } from './app';
import { Gamepads } from './input';
import { Audio as Snd } from './audio';
import { confirmBox, message } from './ui/dialog';
import { t } from './i18n';
declare const __VERSION__: string;
// replaced with package.json's version when building
(window as any).MOMOGRAM_VERSION = typeof __VERSION__ === 'string' ? __VERSION__ : 'dev';
Gamepads.start();
// two fingers must not zoom the page: touch-action (style.css) does it in Chrome, Safari needs its own events stopped
for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, e => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', e => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });
// a full browser storage: setItem throws, and the action that saved would stop half-way. Instead the write is
// skipped and the player is told once, so they can export or sync before anything is lost.
{
  const set = Storage.prototype.setItem;
  let told = false;
  const full = (e: any) => e?.name === 'QuotaExceededError' || e?.code === 22 || e?.name === 'NS_ERROR_DOM_QUOTA_REACHED';
  // what can be thrown away and made again: caches of things computed or fetched (never progress, boards, settings)
  const caches = (k: string) => k === 'momogram.megaPairs' || k === 'momogram.songLength' || k === 'momogram.trackHash2' ||
    k.startsWith('momogram.daily.') || k.startsWith('momogram.scores.') || k.startsWith('momogram.serverpacks.');
  // keys whose last write failed: the store keeps its copy in memory as the truth for them (store.ts loadActive)
  const failed = new Set<string>(); (window as any).__storageFailed = failed;
  Storage.prototype.setItem = function (k: string, v: string) {
    try { set.call(this, k, v); failed.delete(k); } catch (e: any) {
      if (!full(e)) throw e;
      if (this === localStorage) {
        for (const c of Object.keys(localStorage)) if (caches(c) && c !== k) localStorage.removeItem(c);
        try { set.call(this, k, v); failed.delete(k); return; } catch (e2: any) { if (!full(e2)) throw e2; }
      }
      failed.add(k);
      console.warn('storage full', k);
      if (!told) { told = true; void message(t('storageFull')); }
    }
  };
}
// the page itself never scrolls (each screen scrolls inside .screen), but iOS sometimes scrolls it anyway, e.g. during
// a drag in the home-screen web app, and the header ends up under the status bar until something redraws. Snap it
// back — except while typing, when iOS scrolls on purpose to keep the text field above the keyboard.
const typing = () => { const a = document.activeElement as HTMLElement | null; return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable); };
const unscroll = () => { if ((window.scrollX || window.scrollY) && !typing()) window.scrollTo(0, 0); };
window.addEventListener('scroll', unscroll, { passive: true });
document.addEventListener('focusout', () => setTimeout(unscroll, 50));
boot();
// the back button: Android's (in the app) or the browser's / phone's (in the browser and when installed on the home
// screen) goes back inside MomoGram (closes a window, opens the menu while playing, goes back a screen); only on
// the home screen does it leave
// tests (?debug): the same step as Android's back button
if (/[?&]debug/.test(location.search)) (window as any).__back = () => Gamepads.back();
const cap = (window as any).Capacitor;
/** on the home screen: leave only after asking (a back too many shouldn't close MomoGram) */
let asking = false;
async function leaveAsked(): Promise<boolean> {
  if (asking) return false;
  asking = true;
  try { return await confirmBox(t('leaveAsk'), t('quit')); } finally { asking = false; }
}
if (cap?.isNativePlatform?.()) {
  const App = cap.Plugins?.App ?? cap.registerPlugin?.('App');
  App?.addListener?.('backButton', async () => { if (!Gamepads.back() && await leaveAsked()) (App.minimizeApp ?? App.exitApp)?.call(App); });
  // the app is paused without its page being hidden (Android Auto covers a game when the car starts moving): treat it
  // like a hidden page – sound stops, the clock stops, the board is kept – until it comes back
  App?.addListener?.('pause', () => { (window as any).__appAway = true; document.dispatchEvent(new Event('visibilitychange')); });
  App?.addListener?.('resume', () => { (window as any).__appAway = false; document.dispatchEvent(new Event('visibilitychange')); });
} else {
  // the browser (and the web app installed on Android or iPhone). Chrome skips history entries a page added
  // without a tap (so no page can trap its users), so one entry re-added after each back was skipped and the
  // second back closed the web app. Instead every tap or key leaves one entry ("a back to catch"), made while the
  // tap is going on: Chrome keeps those. A back takes one away and MomoGram goes one step back itself; opening a
  // screen always takes a tap, so there are always enough of them. On the home screen it asks before leaving.
  const MAX = 60;
  let idx = 0, leaving = false;
  history.replaceState({ momogram: 'base', idx: 0 }, '', location.href);
  // two per tap: one for the step back the tap may have opened, one spare (the question on the home screen)
  const catchOne = () => { for (let k = 0; k < 2 && !leaving && idx < MAX; k++) { idx++; history.pushState({ momogram: 'tap', idx }, '', location.href); } };
  // only real taps and keys (MomoGram's own back clicks its back button: that one must not add an entry)
  document.addEventListener('click', e => { if (e.isTrusted) catchOne(); }, true);
  document.addEventListener('keydown', e => { if (e.isTrusted && !e.repeat) catchOne(); }, true);
  window.addEventListener('popstate', async (e: PopStateEvent) => {
    // a link typed into the address bar is app.ts's hashchange, not a back
    if (!e.state?.momogram) return;
    const to = Number(e.state.idx) || 0, steps = idx - to;
    idx = to;
    if (leaving || steps <= 0) return; // forward: nothing to do
    // the entry got back to still has an older address: the screen's address on it again
    const here = (window as any).__momoHref;
    if (here) history.replaceState(history.state, '', here);
    for (let k = 0; k < steps; k++) {
      if (Gamepads.back()) continue;
      // the home screen: leave only when asked; then back past all of MomoGram's entries
      if (!(await leaveAsked())) return;
      leaving = true;
      // a page before MomoGram (a browser tab): back to it. The installed web app has none: to MomoGram's first
      // entry and close the window; where that isn't allowed, the next back leaves without asking
      // (history.length also counts the entries ahead, so it can't tell: the installed app is asked directly)
      const installed = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
      if (!installed && history.length - 1 > idx) { history.go(-(idx + 1)); return; }
      history.go(-idx);
      setTimeout(() => {
        try { window.close(); } catch { /* not allowed */ }
        // still here (Chrome lets no web app close itself): from the first entry the system's next back closes it
        // (no entries are added until the next tap, so that back really reaches the system)
        setTimeout(() => {
          if (document.hidden) return;
          const note = document.createElement('div');
          note.className = 'quit-note'; note.textContent = t('backAgainToQuit');
          document.body.append(note);
          setTimeout(() => note.remove(), 2500);
          document.addEventListener('pointerdown', () => { leaving = false; }, { once: true });
        }, 150);
      }, 300);
      return;
    }
  });
}
// (not in the Android app: its files are inside the app, and a cache of them would only outlive an update)
if ('serviceWorker' in navigator && location.protocol === 'https:' && !(window as any).Capacitor?.isNativePlatform?.()) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});

// a soft click for buttons, switches and choices in the menus (the board and its tool button have their own)
document.addEventListener('click', e => {
  const b = (e.target as Element | null)?.closest?.('button, select, [role="switch"]');
  if (b && !b.closest('.tool-toggle')) Snd.sfx('ui');
}, true);
