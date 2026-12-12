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
  {
    v: '0.62.0',
    en: [
      'Switching modes is instant: which puzzles each mode plays is now decided when a game is imported and kept in the game. Games imported earlier show their full Color and Torus selection once they are imported again (or updated from the server).',
      'The daily nonogram of every mode is fetched once when the app starts, so it opens at once. A tap on the numbers switches the tool, zoomed in a small map shows where you are, and the solved screen names the game and the puzzle.',
      'Bigger menus and tools on tablets, pen support (palm ignored, side button for crossing) and a small 🐞 button in the pause menu and the options that sends a bug report with a screenshot.',
    ],
    de: [
      'Der Moduswechsel geht sofort: Welche Rätsel ein Modus spielt, wird jetzt beim Import eines Spiels entschieden und im Spiel gespeichert. Früher importierte Spiele zeigen ihre volle Color- und Torus-Auswahl, sobald sie neu importiert (oder vom Server aktualisiert) werden.',
      'Das Nonogramm des Tages aller Modi wird beim Start einmal geladen und geht dadurch sofort auf. Ein Tipp auf die Zahlen wechselt das Werkzeug, beim Zoomen zeigt eine kleine Karte, wo du bist, und der Gelöst-Bildschirm nennt Spiel und Rätsel.',
      'Größere Menüs und Werkzeuge auf Tablets, Stift-Unterstützung (Handballen wird ignoriert, Seitentaste zum Kreuzen) und ein kleiner 🐞-Knopf im Pause-Menü und in den Optionen, der einen Fehlerbericht mit Screenshot schickt.',
    ],
  },
  {
    v: '0.61.2',
    en: [
      'Daily nonogram: solved on its day, a puzzle now earns half its points once more, on a bonus account that adds to your total (the modes\' rankings stay as they are). Every day anew.',
      'Torus puzzles start rolled, so the picture\'s position isn\'t given away. Hold beside the grid and drag to roll it too. Small Torus games stay in their folder.',
      'The 250 minis come in five levels, the list keeps your place after a puzzle, the solved screen shows when the next one is solved already, and the logo moves between the modes.',
    ],
    de: [
      'Nonogramm des Tages: An seinem Tag gelöst bringt ein Rätsel jetzt die Hälfte seiner Punkte noch einmal, auf ein Bonuskonto, das zu deiner Gesamtpunktzahl zählt (die Wertungen der Modi bleiben, wie sie sind). Jeden Tag aufs Neue.',
      'Torus-Rätsel starten verschoben, damit die Lage des Bildes nicht verraten wird. Halten und ziehen neben dem Feld rollt es auch. Kleine Torus-Spiele bleiben in ihrem Ordner.',
      'Die 250 Minis kommen in fünf Kategorien, die Liste bleibt nach einem Rätsel an ihrer Stelle, der Gelöst-Bildschirm zeigt, wenn das nächste schon gelöst ist, und das Logo bewegt sich zwischen den Modi.',
    ],
  },
  {
    v: '0.60.0',
    action: 'torus',
    en: [
      'Torus mode, the fourth way to play: the board has no edges. A row goes on at the other side, so a block can run over the edge. Every Torus puzzle is checked: the numbers lead to the picture without guessing.',
      'Drag the numbers to roll the board around, so a block over the edge stands in one piece (Ctrl + arrows, I J K L, or the right stick). A tutorial and a techniques lesson show how it works.',
      'New imports are checked for Torus mode right away. Games imported before get their Torus puzzles with an update from your server.',
    ],
    de: [
      'Torus-Modus, die vierte Spielart: Das Feld hat keine Ränder. Eine Zeile geht auf der anderen Seite weiter, ein Block darf über den Rand laufen. Jedes Torus-Rätsel ist geprüft: Die Zahlen führen ohne Raten zum Bild.',
      'Zieh an den Zahlen, um das Feld zu rollen, dann steht ein Block über den Rand am Stück (Strg + Pfeile, I J K L oder der rechte Stick). Ein Tutorial und eine Technik-Lektion zeigen, wie es geht.',
      'Neue Importe werden gleich für Torus geprüft. Früher importierte Spiele bekommen ihre Torus-Rätsel mit einem Update von deinem Server.',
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
  }
];

/** the updates a player hasn't seen yet (newest first), given the newest one they saw */
export function unseenNews(seen: string | undefined, newer: (a: string, b: string) => boolean): News[] {
  return NEWS.filter(n => !seen || newer(n.v, seen));
}
export const newsText = (n: News, l: Lang | string) => (l === 'de' ? n.de : n.en);
