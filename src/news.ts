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
    v: '0.70.0',
    en: [
      "A new look for all menus: everything is quicker to reach, with far less scrolling.",
      "The options fit on one screen, with short pages for the details.",
      "The daily shows today's rainbow and which modes are still missing.",
      "The main button is always at the bottom, and starting again asks first.",
    ],
    de: [
      "Alle Menüs sind neu: alles ist schneller erreichbar, mit viel weniger Scrollen.",
      "Die Optionen passen auf einen Bildschirm, Details liegen auf kurzen Unterseiten.",
      "Das Daily zeigt den Regenbogen von heute und welche Modi dir noch fehlen.",
      "Der wichtigste Knopf ist immer unten, und „Neu anfangen“ fragt vorher nach.",
    ],
    fr: [
      "Tous les menus sont nouveaux : tout est plus vite accessible, avec bien moins de défilement.",
      "Les options tiennent sur un écran, les détails sur de courtes pages.",
      "Le Quotidien montre l'arc-en-ciel du jour et les modes qui manquent encore.",
      "Le bouton principal est toujours en bas, et recommencer demande confirmation.",
    ],
    it: [
      "Tutti i menu sono nuovi: tutto è più veloce da raggiungere, scorrendo molto meno.",
      "Le opzioni stanno in una schermata, i dettagli in brevi pagine.",
      "Il Daily mostra l'arcobaleno di oggi e le modalità che mancano.",
      "Il pulsante principale è sempre in basso, e ricominciare chiede conferma.",
    ],
    es: [
      "Todos los menús son nuevos: todo está más a mano y hay que desplazarse mucho menos.",
      "Las opciones caben en una pantalla, los detalles en páginas cortas.",
      "El diario muestra el arcoíris de hoy y qué modos faltan.",
      "El botón principal está siempre abajo, y empezar de nuevo pide confirmación.",
    ],
    ja: [
      "メニューをすべて一新。スクロールが減り、すぐに見つかるようになりました。",
      "オプションは1画面にまとまり、細かい設定は短いページに。",
      "デイリーに今日の虹と、まだ残っているモードを表示。",
      "メインのボタンはいつも一番下に。最初からやり直す前に確認します。",
    ],
  },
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
];

/** the updates a player hasn't seen yet (newest first), given the newest one they saw */
export function unseenNews(seen: string | undefined, newer: (a: string, b: string) => boolean): News[] {
  return NEWS.filter(n => !seen || newer(n.v, seen));
}
export const newsText = (n: News, l: Lang | string): string[] => ({ de: n.de, fr: n.fr, it: n.it, es: n.es, ja: n.ja } as Record<string, string[] | undefined>)[l] ?? n.en;
