// What's new: shown once per player on the home screen after an update (the setting newsSeen is synced, so a
// player sees it on one device only). Keep the last three updates here, newest first; older ones are dropped,
// there is no archive. English and German; other languages show the English text.
import type { Lang } from './packs/format';

export interface News {
  v: string; en: string[]; de: string[];
  /** a button in the message: 'record' turns on the play recordings (shown only when logged in and still off);
   *  'torus' switches to Torus mode */
  action?: 'record' | 'torus';
}

export const NEWS: News[] = [
  {
    v: '0.60.0',
    action: 'torus',
    en: [
      'Torus mode, the fourth way to play: the board has no edges. A row goes on at the other side, so a block can run over the edge. Every Torus puzzle is checked: the numbers lead to the picture without guessing.',
      'Drag the numbers to roll the board around, so a block over the edge stands in one piece (Ctrl + arrows, I J K L, or the right stick). A tutorial and a techniques lesson show how it works.',
      'Your games are checked for Torus mode the first time you open it. Games that someone already checked come with the update from your server.',
    ],
    de: [
      'Torus-Modus, die vierte Spielart: Das Feld hat keine Ränder. Eine Zeile geht auf der anderen Seite weiter, ein Block darf über den Rand laufen. Jedes Torus-Rätsel ist geprüft: Die Zahlen führen ohne Raten zum Bild.',
      'Zieh an den Zahlen, um das Feld zu rollen, dann steht ein Block über den Rand am Stück (Strg + Pfeile, I J K L oder der rechte Stick). Ein Tutorial und eine Technik-Lektion zeigen, wie es geht.',
      'Deine Spiele werden beim ersten Öffnen des Modus geprüft. Spiele, die schon jemand geprüft hat, kommen als Update von deinem Server.',
    ],
  },
  {
    v: '0.59.0',
    action: 'record',
    en: [
      'Help make PixELO fairer: with "Help with the difficulty" on, each solved puzzle sends its moves to your server (only there, only for logged-in players). From a few hundred solves MomoGram learns how long people really need for which step, and par times and the order of puzzles get closer to how you play. It also shows where the controls trip people up. Off by default, and you can turn it off again at any time in the options.',
      'Board graphics that sat off-centre in their cell (My Nintendo Picross: Zelda) are centred now.',
      'Server admins: create, lock and delete accounts under Options → Server → Accounts, and stop taking recordings at any time.',
    ],
    de: [
      'Hilf mit, PixELO fairer zu machen: Mit „Bei der Schwierigkeit helfen“ schickt jedes gelöste Rätsel deine Züge an deinen Server (nur dorthin, nur wenn du eingeloggt bist). Aus ein paar hundert Lösungen lernt MomoGram, wie lange Menschen für welchen Schritt wirklich brauchen, und Par-Zeiten und Rätsel-Reihenfolge kommen näher an echtes Spielen. Nebenbei zeigt es, wo die Bedienung stolpern lässt. Standardmäßig aus, und in den Optionen jederzeit wieder abschaltbar.',
      'Feld-Grafiken, die nicht mittig im Feld saßen (My Nintendo Picross: Zelda), sind jetzt zentriert.',
      'Für Server-Admins: Konten anlegen, sperren und löschen unter Optionen → Server → Konten, und das Annehmen von Aufzeichnungen jederzeit pausieren.',
    ],
  },
  {
    v: '0.58.0',
    en: [
      'Player pages: tap a name in the high scores, or the MomoGram logo for your own. PixELO over time, solved by size, medals, every solved puzzle with its time (tap ▶ to play against it) and each game compared with you.',
      'The high scores sort by PixELO or points with one switch, on the same page.',
      'This message: what is new, once after each update.',
    ],
    de: [
      'Spielerseiten: Tipp in der Bestenliste auf einen Namen, oder auf das MomoGram-Logo für deine eigene. PixELO-Verlauf, Gelöstes nach Größe, Medaillen, alle gelösten Rätsel mit Zeit (▶ spielt gegen diese Zeit) und jedes Spiel im Vergleich mit dir.',
      'Die Bestenliste sortiert per Schalter nach PixELO oder Punkten, auf derselben Seite.',
      'Diese Meldung: was neu ist, einmal nach jedem Update.',
    ],
  }
];

/** the updates a player hasn't seen yet (newest first), given the newest one they saw */
export function unseenNews(seen: string | undefined, newer: (a: string, b: string) => boolean): News[] {
  return NEWS.filter(n => !seen || newer(n.v, seen));
}
export const newsText = (n: News, l: Lang | string) => (l === 'de' ? n.de : n.en);
