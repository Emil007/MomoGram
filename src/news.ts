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
    v: '0.69.0',
    en: [
      "New medal “All modes”: solve a puzzle in every mode it comes in.",
      "A puzzle's start screen shows how many modes you have solved (such as 7/10). Tap it to see which are still open.",
      "The high scores count your “All modes” medals too.",
    ],
    de: [
      "Neue Medaille „Alle Modi“: Löse ein Rätsel in allen Modi, in denen es das Rätsel gibt.",
      "Die Rätselseite zeigt, wie viele Modi du schon gelöst hast (z. B. 7/10). Antippen zeigt, welche noch offen sind.",
      "Die Bestenliste zählt deine „Alle Modi“-Medaillen mit.",
    ],
    fr: [
      "Nouvelle médaille « Tous les modes » : résous une grille dans tous les modes où elle existe.",
      "La page d'une grille montre combien de modes tu as résolus (par ex. 7/10). Touche pour voir ceux qui restent.",
      "Le classement compte aussi tes médailles « Tous les modes ».",
    ],
    it: [
      "Nuova medaglia «Tutte le modalità»: risolvi un puzzle in tutte le modalità in cui esiste.",
      "La pagina di un puzzle mostra quante modalità hai risolto (ad es. 7/10). Tocca per vedere quali mancano.",
      "La classifica conta anche le tue medaglie «Tutte le modalità».",
    ],
    es: [
      "Nueva medalla «Todos los modos»: resuelve un puzle en todos los modos en los que existe.",
      "La página de un puzle muestra cuántos modos has resuelto (p. ej. 7/10). Tócalo para ver cuáles faltan.",
      "La clasificación también cuenta tus medallas «Todos los modos».",
    ],
    ja: [
      "新メダル「全モード」：そのパズルを遊べるすべてのモードでクリアするともらえます。",
      "パズルの開始画面に、クリアしたモードの数が出ます（例：7/10）。タップすると残りのモードがわかります。",
      "ランキングでも「全モード」メダルを数えます。",
    ],
  },
  {
    v: '0.68.0',
    en: [
      "Rainbow: now counts per size, up to +250 – wherever you solve the daily puzzles.",
      "Daily: brings puzzles nobody has solved yet, if possible.",
      "“Next puzzle” shows the overview first, with the mode and its rules.",
      "The overview shows how many points a puzzle earned you.",
      "While playing, the mode is shown at the top. Tap it for its rules.",
      "Finished numbers now grey out one by one in Zebra, Joker and Enigma too.",
      "Bug fixes.",
    ],
    de: [
      "Regenbogen: Zählt jetzt pro Größe, bis zu +250 – egal, wo du die Daily-Rätsel löst.",
      "Daily: Bringt möglichst Rätsel, die noch niemand gelöst hat.",
      "„Nächstes Rätsel“ zeigt zuerst die Übersicht mit Modus und Regeln.",
      "Die Übersicht zeigt, wie viele Punkte dir ein Rätsel gebracht hat.",
      "Im Spiel steht oben der Modus. Antippen erklärt ihn.",
      "Fertige Zahlen werden jetzt auch in Zebra, Joker und Enigma einzeln grau.",
      "Bugfixes.",
    ],
    fr: [
      "Arc-en-ciel : compte maintenant par taille, jusqu'à +250 – où que tu résolves les grilles du jour.",
      "Quotidien : propose si possible des grilles que personne n'a encore résolues.",
      "« Grille suivante » montre d'abord l'aperçu avec le mode et ses règles.",
      "L'aperçu montre combien de points une grille t'a rapportés.",
      "Pendant le jeu, le mode est affiché en haut. Touche-le pour voir ses règles.",
      "Les nombres terminés se grisent maintenant un par un aussi en Zebra, Joker et Enigma.",
      "Corrections de bugs.",
    ],
    it: [
      "Arcobaleno: ora conta per dimensione, fino a +250 – ovunque tu risolva i puzzle giornalieri.",
      "Giornaliero: propone, se possibile, puzzle che nessuno ha ancora risolto.",
      "«Puzzle successivo» mostra prima la panoramica con la modalità e le regole.",
      "La panoramica mostra quanti punti ti ha dato un puzzle.",
      "Durante il gioco la modalità è indicata in alto. Toccala per le regole.",
      "I numeri completati ora diventano grigi uno a uno anche in Zebra, Joker ed Enigma.",
      "Correzioni di bug.",
    ],
    es: [
      "Arcoíris: ahora cuenta por tamaño, hasta +250, resuelvas donde resuelvas los puzles diarios.",
      "Diario: trae, si es posible, puzles que nadie ha resuelto todavía.",
      "«Puzle siguiente» muestra primero el resumen con el modo y sus reglas.",
      "El resumen muestra cuántos puntos te ha dado un puzle.",
      "Mientras juegas, el modo aparece arriba. Tócalo para ver sus reglas.",
      "Los números terminados ahora también se ponen grises uno a uno en Zebra, Joker y Enigma.",
      "Corrección de errores.",
    ],
    ja: [
      "レインボー：サイズごとに数えるようになり、最大+250。デイリーのパズルはどこで解いてもOK。",
      "デイリー：できるだけ、まだ誰も解いていないパズルを選びます。",
      "「次のパズル」は、まずモードとルールの出る概要画面を表示します。",
      "概要画面で、そのパズルで得たポイントがわかります。",
      "プレイ中は上部にモードが表示されます。タップすると説明が出ます。",
      "Zebra、Joker、Enigmaでも、終わった数字が1つずつ灰色になります。",
      "バグ修正。",
    ],
  },
  {
    v: '0.67.0',
    en: [
      'Daily nonogram: one for all modes – 10 puzzles per size, one from every mode.',
      'Rainbow: solve all daily puzzles of a size on the same day for a bonus – the bigger, the more.',
      'Mode of the week: 25 % more points, marked in the mode list. Modes you haven\'t played yet are marked New.',
      'High scores: points count across all modes, PixELO stays per mode.',
      'Each puzzle\'s start screen explains its mode in two sentences (always in the daily).',
    ],
    de: [
      'Nonogramm des Tages: eines für alle Modi – 10 Rätsel pro Größe, eines aus jedem Modus.',
      'Regenbogen: Alle Daily-Rätsel einer Größe am selben Tag lösen – Bonus, je größer, desto mehr.',
      'Modus der Woche: 25 % mehr Punkte, markiert in der Modusauswahl. Noch nicht gespielte Modi sind mit Neu markiert.',
      'Bestenliste: Punkte zählen über alle Modi, PixELO bleibt pro Modus.',
      'Der Startbildschirm eines Rätsels erklärt seinen Modus in zwei Sätzen (im Daily immer).',
    ],
  },
];

/** the updates a player hasn't seen yet (newest first), given the newest one they saw */
export function unseenNews(seen: string | undefined, newer: (a: string, b: string) => boolean): News[] {
  return NEWS.filter(n => !seen || newer(n.v, seen));
}
export const newsText = (n: News, l: Lang | string): string[] => ({ de: n.de, fr: n.fr, it: n.it, es: n.es, ja: n.ja } as Record<string, string[] | undefined>)[l] ?? n.en;
