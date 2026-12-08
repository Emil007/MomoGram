import './style.css';
import { boot } from './app';
import { Gamepads } from './input';
import { Audio as Snd } from './audio';
import { message } from './ui/dialog';
import { t } from './i18n';
declare const __VERSION__: string;
// replaced with package.json's version when building
(window as any).MOMOGRAM_VERSION = typeof __VERSION__ === 'string' ? __VERSION__ : 'dev';
Gamepads.start();
// a full browser storage: setItem throws, and the action that saved would stop half-way. Instead the write is
// skipped and the player is told once, so they can export or sync before anything is lost.
{
  const set = Storage.prototype.setItem;
  let told = false;
  Storage.prototype.setItem = function (k: string, v: string) {
    try { set.call(this, k, v); } catch (e: any) {
      if (e?.name !== 'QuotaExceededError' && e?.code !== 22 && e?.name !== 'NS_ERROR_DOM_QUOTA_REACHED') throw e;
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
const cap = (window as any).Capacitor;
if (cap?.isNativePlatform?.()) {
  const App = cap.Plugins?.App ?? cap.registerPlugin?.('App');
  App?.addListener?.('backButton', () => { if (!Gamepads.back()) (App.minimizeApp ?? App.exitApp)?.call(App); });
} else {
  history.pushState({ momogram: 1 }, '');
  window.addEventListener('popstate', () => { if (Gamepads.back()) history.pushState({ momogram: 1 }, ''); else history.back(); });
}
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});

// a soft click for buttons, switches and choices in the menus (the board and its tool button have their own)
document.addEventListener('click', e => {
  const b = (e.target as Element | null)?.closest?.('button, select, [role="switch"]');
  if (b && !b.closest('.tool-toggle')) Snd.sfx('ui');
}, true);
