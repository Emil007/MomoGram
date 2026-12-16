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
    v: '0.66.0',
    en: [
      'Play a puzzle in another mode: on a puzzle\'s start screen, the small mode logo in the top right corner shows how many other modes have the same picture (+N). Tap it and pick one; the mode picker keeps all ten modes in their places and greys out the ones the puzzle isn\'t in.',
      'Puzzle links open in their own mode, whichever mode you are in. And the tortoise among MomoGram\'s own puzzles is called Kassiopeia now.',
    ],
    de: [
      'Ein Rätsel in einem anderen Modus spielen: Auf dem Startbildschirm eines Rätsels zeigt das kleine Modus-Logo oben rechts, in wie vielen anderen Modi es dasselbe Bild gibt (+N). Antippen und einen auswählen; die Modusauswahl zeigt alle zehn Modi an ihrem Platz und graut die aus, in denen es das Rätsel nicht gibt.',
      'Rätsel-Links öffnen sich in ihrem eigenen Modus, egal in welchem du gerade bist. Und die Schildkröte unter MomoGrams eigenen Rätseln heißt jetzt Kassiopeia.',
    ],
  },
  {
    v: '0.65.1',
    en: [
      'Today\'s daily shows what you solved today (✓, bonus taken) and which puzzles you solved before still give the bonus (+½).',
      'Finishing the picture while trying something out counts at once, without pressing "Keep?". Greyed-out numbers are always clearly fainter than the open ones, on light and dark stripes, and a solved picture that would be all white shows the puzzle\'s own picture.',
    ],
    de: [
      'Das heutige Nonogramm des Tages zeigt, was du heute gelöst hast (✓, Bonus geholt), und welche früher gelösten Rätsel heute noch den Bonus bringen (+½).',
      'Wer beim Probieren das Bild fertig macht, hat sofort gelöst, ohne „Behalten?“. Erledigte Zahlen sind auf hellen und dunklen Streifen immer klar blasser als offene, und ein Lösungsbild, das ganz weiß wäre, zeigt das Bild des Rätsels selbst.',
    ],
  },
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
];

/** the updates a player hasn't seen yet (newest first), given the newest one they saw */
export function unseenNews(seen: string | undefined, newer: (a: string, b: string) => boolean): News[] {
  return NEWS.filter(n => !seen || newer(n.v, seen));
}
export const newsText = (n: News, l: Lang | string) => (l === 'de' ? n.de : n.en);
