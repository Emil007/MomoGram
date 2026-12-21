// What's new: shown once per player on the home screen after an update (the setting newsSeen is synced, so a
// player sees it on one device only). Keep the last three updates here, newest first; older ones are dropped,
// there is no archive. In the app's six languages (older entries: English and German, the others show the English text).
import type { Lang } from './packs/format';

export interface News {
  v: string; en: string[]; de: string[]; fr?: string[]; it?: string[]; es?: string[]; ja?: string[];
  /** a button in the message: 'record' turns on the play recordings (shown only when logged in and still off);
   *  'torus' switches to Torus mode */
  action?: 'record' | 'torus';
}

export const NEWS: News[] = [
  {
    v: '0.68.0',
    en: [
      "Daily: one for everybody – 10 puzzles per size, one from every mode.",
      "Rainbow: solve all daily puzzles of a size on the same day for extra points.",
      "Mode of the week: 25 % more points. Also new: “Random mode” under Random.",
      "High scores: points count across all modes, PixELO stays per mode.",
      "You see the mode before you start and at the top while playing. Tap it there for its rules.",
      "In Zebra, Joker, Duo, Shuffle and Enigma, finished numbers grey out one by one.",
      "Bug fixes.",
    ],
    de: [
      "Daily: ein gemeinsames für alle – 10 Rätsel pro Größe, eines aus jedem Modus.",
      "Regenbogen: Alle Daily-Rätsel einer Größe am selben Tag lösen gibt Extra-Punkte.",
      "Modus der Woche: 25 % mehr Punkte. Neu ist auch „Zufälliger Modus“ unter Zufall.",
      "Bestenliste: Punkte zählen über alle Modi, PixELO bleibt pro Modus.",
      "Vor dem Start und oben im Spiel siehst du den Modus. Im Spiel erklärt ihn ein Tipp darauf.",
      "In Zebra, Joker, Duo, Shuffle und Enigma werden fertige Zahlen einzeln grau.",
      "Bugfixes.",
    ],
    fr: [
      "Quotidien : le même pour tous – 10 grilles par taille, une de chaque mode.",
      "Arc-en-ciel : résous toutes les grilles du jour d'une taille le même jour pour des points en plus.",
      "Mode de la semaine : 25 % de points en plus. Nouveau aussi : « Mode au hasard » pour les grilles au hasard.",
      "Meilleurs scores : les points comptent pour tous les modes, le PixELO reste par mode.",
      "Tu vois le mode avant de commencer et en haut pendant le jeu. Touche-le là pour voir ses règles.",
      "En Zebra, Joker, Duo, Shuffle et Enigma, les nombres terminés se grisent un par un.",
      "Corrections de bugs.",
    ],
    it: [
      "Giornaliero: uno per tutti – 10 puzzle per dimensione, uno di ogni modalità.",
      "Arcobaleno: risolvi nello stesso giorno tutti i puzzle giornalieri di una dimensione per punti extra.",
      "Modalità della settimana: 25 % di punti in più. Nuova anche la «Modalità a caso» per i puzzle casuali.",
      "Classifiche: i punti contano per tutte le modalità, il PixELO resta per modalità.",
      "Vedi la modalità prima di iniziare e in alto mentre giochi. Toccala lì per le regole.",
      "In Zebra, Joker, Duo, Shuffle ed Enigma i numeri completati diventano grigi uno a uno.",
      "Correzioni di bug.",
    ],
    es: [
      "Diario: uno para todos – 10 puzles por tamaño, uno de cada modo.",
      "Arcoíris: resuelve el mismo día todos los puzles diarios de un tamaño y ganas puntos extra.",
      "Modo de la semana: 25 % más de puntos. También nuevo: «Modo al azar» para los puzles al azar.",
      "Récords: los puntos cuentan en todos los modos, el PixELO sigue por modo.",
      "Ves el modo antes de empezar y arriba mientras juegas. Tócalo ahí para ver sus reglas.",
      "En Zebra, Joker, Duo, Shuffle y Enigma, los números terminados se ponen grises uno a uno.",
      "Corrección de errores.",
    ],
    ja: [
      "デイリー：全員共通になりました。サイズごとに10問、各モードから1問ずつ。",
      "レインボー：同じ日に1つのサイズのデイリーを全部解くと追加ポイント。",
      "今週のモード：ポイント25%増し。ランダムには「ランダムモード」も追加。",
      "ランキング：ポイントは全モードの合計、PixELOはモードごとのまま。",
      "モードは開始前とプレイ中の上部に表示されます。プレイ中はタップすると説明が出ます。",
      "Zebra、Joker、Duo、Shuffle、Enigmaで、終わった数字が1つずつ灰色になります。",
      "バグ修正。",
    ],
  },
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
];

/** the updates a player hasn't seen yet (newest first), given the newest one they saw */
export function unseenNews(seen: string | undefined, newer: (a: string, b: string) => boolean): News[] {
  return NEWS.filter(n => !seen || newer(n.v, seen));
}
export const newsText = (n: News, l: Lang | string): string[] => ({ de: n.de, fr: n.fr, it: n.it, es: n.es, ja: n.ja } as Record<string, string[] | undefined>)[l] ?? n.en;
