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
export const newsText = (n: News, l: Lang | string) => (l === 'de' ? n.de : n.en);
