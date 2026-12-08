// What's new: shown once per player on the home screen after an update (the setting newsSeen is synced, so a
// player sees it on one device only). Keep the last three updates here, newest first; older ones are dropped,
// there is no archive. English and German; other languages show the English text.
import type { Lang } from './packs/format';

export interface News {
  v: string; en: string[]; de: string[];
  /** a button in the message: 'record' turns on the play recordings (shown only when logged in and still off) */
  action?: 'record';
}

export const NEWS: News[] = [
  {
    v: '0.59.0',
    action: 'record',
    en: [
      'Help make PixELO fairer: with "Help with the difficulty" on, each solved puzzle sends its moves to your server (only there, only for logged-in players). From a few hundred solves MomoGram learns how long people really need for which step, and par times and the order of puzzles get closer to how you play. It also shows where the controls trip people up. Off by default; you can delete your recordings at any time in the options.',
      'Board graphics that sat off-centre in their cell (My Nintendo Picross: Zelda) are centred now.',
      'Server admins: create, lock and delete accounts under Options → Server → Accounts, and stop taking recordings at any time.',
    ],
    de: [
      'Hilf mit, PixELO fairer zu machen: Mit „Bei der Schwierigkeit helfen“ schickt jedes gelöste Rätsel deine Züge an deinen Server (nur dorthin, nur wenn du eingeloggt bist). Aus ein paar hundert Lösungen lernt MomoGram, wie lange Menschen für welchen Schritt wirklich brauchen, und Par-Zeiten und Rätsel-Reihenfolge kommen näher an echtes Spielen. Nebenbei zeigt es, wo die Bedienung stolpern lässt. Standardmäßig aus, deine Aufzeichnungen kannst du in den Optionen jederzeit löschen.',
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
  },
  {
    v: '0.57.0',
    en: [
      '650 starter puzzles: the new Mini level (250 puzzles 5×5) and 100 each in Easy, Normal, Hard and Color, every level sorted from easy to hard.',
      'A few hidden jokes among them. Keep your eyes open.',
    ],
    de: [
      '650 Starträtsel: die neue Stufe Mini (250 Rätsel 5×5) und je 100 in Leicht, Normal, Schwer und Color, jede Stufe von leicht nach schwer sortiert.',
      'Dazwischen sind ein paar Gags versteckt. Augen offen halten.',
    ],
  }
];

/** the updates a player hasn't seen yet (newest first), given the newest one they saw */
export function unseenNews(seen: string | undefined, newer: (a: string, b: string) => boolean): News[] {
  return NEWS.filter(n => !seen || newer(n.v, seen));
}
export const newsText = (n: News, l: Lang | string) => (l === 'de' ? n.de : n.en);
