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
    v: '0.65.0',
    en: [
      'The daily nonogram opens much faster: the server only says which puzzles it drew, your device plays them from its own games, and each size goes from easiest to hardest. A puzzle from a game you don\'t have (or an older version of it) offers the download first, with or without music.',
      'The puzzle pack list is one list for this device and the server, with search and filters; a small dot shows when a game you have got an update. Installed as a web app on Android, MomoGram now fills the whole screen.',
      'Each profile on a device has its own settings now. A reset clears only the game in the mode you are in. Gamepad and keyboard: B / Esc close the window on top (and only that), and focus stays where it was.',
      'Many fixes and safety checks from a big review: Zebra and Joker lines no longer grey out early, Enigma plays more puzzles with fewer letters given, puzzle ids stay the same when games are merged, foreign pack files are checked and ask before joining a game you have, and the server is harder to misuse. Please import your games again (or update them from the server) to get the new checks.',
    ],
    de: [
      'Das Nonogramm des Tages öffnet viel schneller: Der Server sagt nur, welche Rätsel er gezogen hat, dein Gerät spielt sie aus den eigenen Spielen, und jede Größe geht vom leichtesten zum schwersten. Ein Rätsel aus einem Spiel, das du nicht (oder in älterer Version) hast, bietet zuerst den Download an, mit oder ohne Musik.',
      'Die Pack-Liste ist jetzt eine Liste für dieses Gerät und den Server, mit Suche und Filtern; ein kleiner Punkt zeigt, wenn ein Spiel, das du hast, ein Update bekommen hat. Als Web-App auf Android installiert, füllt MomoGram jetzt den ganzen Bildschirm.',
      'Jedes Profil auf einem Gerät hat jetzt seine eigenen Einstellungen. Zurücksetzen löscht nur das Spiel im Modus, in dem du gerade bist. Gamepad und Tastatur: B / Esc schließen das oberste Fenster (und nur das), der Fokus bleibt, wo er war.',
      'Viele Korrekturen und Sicherheitsprüfungen aus einem großen Review: Zebra- und Joker-Zeilen werden nicht mehr zu früh grau, Enigma spielt mehr Rätsel mit weniger vorgegebenen Buchstaben, Rätsel-IDs bleiben beim Zusammenführen gleich, fremde Pack-Dateien werden geprüft und fragen, bevor sie sich mit einem vorhandenen Spiel verbinden, und der Server ist schwerer zu missbrauchen. Bitte importiere deine Spiele neu (oder aktualisiere sie vom Server), um die neuen Prüfungen zu bekommen.',
    ],
  },
  {
    v: '0.64.0',
    en: [
      'Every new mode has its own logo and its own entrance: Sigma\'s rows gather into a sum, Shuffle\'s rows trade places, Zebra\'s gaps light up, Joker turns cards over, Duo\'s rows lean together in pairs, and Enigma\'s letters flicker like a code. Torus now rolls two steps left, one step up.',
      'The modes come in a new order, from closest to classic to furthest away. The round button on the home screen goes straight to the next mode again; the logo opens the picker. Folders in modes that play only some puzzles hold 20 to 50 puzzles each.',
      'Fixed: Enigma gave away letters by greying lines too early, the given letters were hard to read, Torus guide lines showed where the picture really starts, Back didn\'t close the mode picker, and "Quit" did nothing in the installed web app. SherloCAT imports again, and importing is about four times faster.',
    ],
    de: [
      'Jeder neue Modus hat sein eigenes Logo und seinen eigenen Auftritt: Bei Sigma sammeln sich die Zeilen zur Summe, bei Shuffle tauschen sie die Plätze, bei Zebra leuchten die Lücken, Joker dreht Karten um, Duo lehnt Zeilenpaare zusammen und bei Enigma flackern die Buchstaben wie ein Code. Torus rollt jetzt zwei Schritte nach links, einen nach oben.',
      'Die Modi kommen in neuer Reihenfolge, vom klassischsten zum ungewöhnlichsten. Der runde Knopf auf dem Startbildschirm wechselt wieder direkt zum nächsten Modus, das Logo öffnet die Auswahl. In Modi, die nur einen Teil der Rätsel spielen, haben Ordner jetzt 20 bis 50 Rätsel.',
      'Behoben: Enigma hat durch zu frühes Ausgrauen Buchstaben verraten, vorgegebene Buchstaben waren schlecht lesbar, die Torus-Hilfslinien zeigten, wo das Bild wirklich anfängt, Zurück schloss die Modusauswahl nicht, und „Beenden“ tat in der installierten Web-App nichts. SherloCAT lässt sich wieder importieren, und der Import ist etwa viermal so schnell.',
    ],
  },
  {
    v: '0.63.0',
    en: [
      'Six new modes: Sigma (one sum per line, framed by its number of blocks), Shuffle (the right numbers in the wrong order), Zebra (the gaps are the clues), Joker (some numbers are a ?), Duo (two lines share their numbers) and Enigma (the lengths are a code to crack). Each with its own points, high scores, daily nonogram and tutorial.',
      'Tap the logo to pick a mode. The new modes need the games imported again (or updated from the server); MomoGram\'s own puzzles play right away.',
    ],
    de: [
      'Sechs neue Modi: Sigma (eine Summe pro Linie, gerahmt nach der Zahl der Blöcke), Shuffle (die richtigen Zahlen in falscher Reihenfolge), Zebra (die Lücken sind die Hinweise), Joker (manche Zahlen sind ein ?), Duo (zwei Linien teilen ihre Zahlen) und Enigma (die Längen sind ein Code zum Knacken). Jeder mit eigenen Punkten, Bestenliste, Nonogramm des Tages und Tutorial.',
      'Tipp aufs Logo, um einen Modus zu wählen. Für die neuen Modi müssen die Spiele neu importiert (oder vom Server aktualisiert) werden; die MomoGram-Rätsel gehen sofort.',
    ],
  },
];

/** the updates a player hasn't seen yet (newest first), given the newest one they saw */
export function unseenNews(seen: string | undefined, newer: (a: string, b: string) => boolean): News[] {
  return NEWS.filter(n => !seen || newer(n.v, seen));
}
export const newsText = (n: News, l: Lang | string) => (l === 'de' ? n.de : n.en);
