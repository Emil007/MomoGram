import { MODE_SUFFIX_RE } from '../store';
// Short puzzle ids for people: "PE1#245" = the pack's code, then the puzzle's number in its pack (1 = the first
// puzzle of the first level, counted through the levels in order). Players can quote them, and they make a puzzle
// easy to find when debugging. Mega and Colour puzzles add "M" / "C". Only shown, never stored: progress keeps
// using the real ids.
import type { Pack } from './format';
import { packCodes } from './importers/index';

// no 0/O and 1/I: a code read aloud or off a screenshot can't be mistaken
const ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/** the pack's code: its importer's (Importer.codes), else made from the id (starts with a digit, unlike theirs) */
export function packCode(id: string): string {
  const known = id === 'momogram-starter' ? 'MOM' : packCodes()[id];
  if (known) return known;
  let h = 0x811c9dc5; // FNV-1a
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return ALPHA[h % 8] + ALPHA[(h >>> 3) % 32] + ALPHA[(h >>> 8) % 32];
}

const numbers = new WeakMap<Pack, Map<string, number>>();
/** the puzzle's number in the pack (counted in the pack as stored, so the same in every mode), or 0 */
export function puzzleNumber(pack: Pack, puzzleId: string): number {
  let m = numbers.get(pack);
  if (!m) {
    m = new Map();
    let n = 0;
    for (const l of pack.levels) for (const z of l.puzzles) if (!m.has(z.id)) m.set(z.id, ++n);
    numbers.set(pack, m);
  }
  return m.get(puzzleId) ?? 0;
}

/** a mode's letter in short ids */
const MODE_MARK: Record<string, string> = { mega: 'M', color: 'C', torus: 'T', sigma: 'Σ', shuffle: 'S', zebra: 'Z', joker: 'J', duo: 'D', enigma: 'E' };
/** "PE1#245", "PE1#245M" for its Mega version (C: Colour, T: Torus, Σ Sigma, S Shuffle, Z Zebra, J Joker, D Duo,
 *  E Enigma); `puzzleId` may carry the mode suffix ("@mega", …) */
export function shortId(pack: Pack, puzzleId: string): string {
  const m = puzzleId.match(MODE_SUFFIX_RE);
  const mode = m ? MODE_MARK[m[1]] ?? '' : '';
  const base = puzzleId.replace(MODE_SUFFIX_RE, '');
  const n = puzzleNumber(pack, base);
  return `${packCode(pack.id)}#${n || '?'}${mode}`;
}
