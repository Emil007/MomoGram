// Points and PixELO: two numbers to compare players, kept separately for normal and Mega puzzles.
//
// Points only go up. Each puzzle is worth its best result once: size and difficulty (measured by the solver),
// times the medal (platinum > gold > silver > bronze), with a bonus for speed against the puzzle's par time. A
// better medal or a faster time later pays only the difference.
//
// PixELO is a chess-style rating of how fast you solve, against each puzzle's par time. The par time is the time a
// 1000 PixELO player needs for that puzzle, worked out from the solution alone (the same on every device). Only the
// first solve of a puzzle is rated (replays know the picture): the time against par gives a score between 0 and 1 (0.5 at par), and every
// rated solve is a game against a 1000 player. Because the par time already carries how hard the puzzle is, a big
// or a hard puzzle is not a stronger opponent as well: that would count its difficulty twice, and playing only big
// puzzles would raise the rating by itself. New players start at 500. Replays are unrated. The rating is replayed
// from the rated solves in order, so two devices of the same player always agree.
//
// v3: par from what the solver sees, fitted to real solve times (tools/calibrate-rating.mjs):
//   par = parScale · filled^1.0 · empty^0.18 · passes^1.6 · (2.35 if line logic alone can't solve it), × mega
// filled cells cost marking time, empty cells little, line-solver sweeps the thinking. Fitted on 200 timed
// solves of two players (5×5 to 20×20): their mean score is now the same for 5×5, 10×10, 15×15 and sparse big
// puzzles (it was 0.84 / 0.54 / 0.25 / 0.89 with v2).
import { puzzleScore } from './difficulty';
import { torusCheck } from './torus';

/** which game a puzzle is played in: Mega (true or 'mega') and Torus get their own par factor and points */
export type RatedKind = boolean | 'normal' | 'mega' | 'color' | 'torus' | 'sigma' | 'shuffle' | 'zebra' | 'joker' | 'duo' | 'enigma';
/** the clue-variant modes: their par time and points against plain puzzles (first guesses, to be fitted with the
 *  play recordings like the rest) */
const VARIANT_PAR: Record<string, number> = { sigma: 1.5, shuffle: 1.3, zebra: 1.25, joker: 1.3, duo: 1.45, enigma: 1.9 };
const isMega = (k: RatedKind) => k === true || k === 'mega';

export const RATING = {
  version: 3,
  start: 500, floor: 100,
  /** the opponent of every rated solve: the player the par times are made for */
  opponent: 1000,
  /** K: big for the first rated solves (find the level fast), then steadier */
  kNew: 40, kSettled: 20, settledAfter: 15,
  /** par time (seconds), see above */
  parScale: 0.095, parFilled: 1.0, parEmpty: 0.18, parPass: 1.6, parNotLogic: 2.35, parMin: 5, parMega: 1.25,
  /** Torus: passes of the torus solver (every torus puzzle is line-solvable); a first guess until there are solves */
  parTorus: 1.3, torusPoints: 1.25,
  /** time counted: Easy catches mistakes for you (×1.5), logic hints (×1.2), each roulette spin +30 s */
  easyFactor: 1.5, logicFactor: 1.2, rouletteSec: 30,
  /** score curve: 1 / (1 + (time/par)^k) */
  k: 1.5,
  /** points: basePoints·(1 + ln(par/pointsParMin)), ×medal, ×(1 + speed bonus up to speedBonus), ×megaPoints */
  basePoints: 5, pointsParMin: 10, megaPoints: 1.25, speedBonus: 0.5,
  medal: { bronze: 1, silver: 2, gold: 3, platinum: 4 } as Record<string, number>,
};

export type RatedRules = 'easy' | 'normal' | 'hard' | 'free' | 'platinum';
export interface RatedSolve { at: string; pr: number; s: number; firstMs?: number; v?: number }

const cache = new Map<string, number>();

/** the par time of a puzzle's solution (seconds, before the Mega factor); torus: with the torus solver's passes */
function parOf(rows: string[], torus = false): number {
  const k = (torus ? 't:' : '') + rows.join('/');
  let v = cache.get(k);
  if (v === undefined) {
    const s = puzzleScore(rows);
    const empty = s.area - s.filled;
    const passes = torus ? torusCheck(rows).passes : s.passes, solvable = torus || s.solvable;
    v = RATING.parScale * Math.max(1, s.filled) ** RATING.parFilled * Math.max(1, empty) ** RATING.parEmpty *
      Math.max(1, passes) ** RATING.parPass * (solvable ? 1 : RATING.parNotLogic) * (torus ? RATING.parTorus : 1);
    v = Math.max(RATING.parMin, v);
    cache.set(k, v);
  }
  return v;
}

/** a mode's factor on the par time (Mega, the clue variants; Torus has its own passes in parOf) */
export const parFactor = (kind: RatedKind) => (isMega(kind) ? RATING.parMega : 1) * (typeof kind === 'string' ? VARIANT_PAR[kind] ?? 1 : 1);
/** a puzzle's PixELO opponent and par time (seconds). (server/api.php dailyPar works the base out the same way,
 *  from the numbers the import keeps: change both together) */
export function puzzleRating(rows: string[], kind: RatedKind): { pr: number; par: number } {
  return { pr: RATING.opponent, par: Math.round(parOf(rows, kind === 'torus') * (isMega(kind) ? RATING.parMega : 1) * (typeof kind === 'string' ? VARIANT_PAR[kind] ?? 1 : 1)) };
}

/** how well a solve went, 0 … 1 (par time: 0.5) */
export function performance(ms: number, par: number, rules: RatedRules, opts: { logic?: boolean; roulette?: number } = {}): number {
  let t = ms / 1000;
  if (rules === 'easy') t *= RATING.easyFactor;
  if (opts.logic) t *= RATING.logicFactor;
  t += (opts.roulette ?? 0) * RATING.rouletteSec;
  t = Math.max(1, t);
  return 1 / (1 + (t / Math.max(1, par)) ** RATING.k);
}

/** the expected score against a puzzle */
export const expected = (player: number, puzzle: number) => 1 / (1 + 10 ** ((puzzle - player) / 400));

/** a rating from rated solves, in the order they happened. Solves rated with an older formula don't count (they are
 * worked out again once their puzzle is on the device, see needsRating). */
export function replay(solves: RatedSolve[]): { elo: number; peak: number; n: number } {
  let elo = RATING.start, peak = elo, n = 0;
  for (const r of solves.filter(x => x.v === RATING.version).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))) {
    const K = n < RATING.settledAfter ? RATING.kNew : RATING.kSettled;
    elo = Math.max(RATING.floor, Math.round(elo + K * (r.s - expected(elo, r.pr))));
    peak = Math.max(peak, elo); n++;
  }
  return { elo, peak, n };
}

/** the same replay, with the rating at the end of each day played: [YYYY-MM-DD, PixELO] (the player's page) */
export function replayHistory(solves: RatedSolve[]): Array<[string, number]> {
  let elo = RATING.start, n = 0;
  const days = new Map<string, number>();
  for (const r of solves.filter(x => x.v === RATING.version).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))) {
    const K = n < RATING.settledAfter ? RATING.kNew : RATING.kSettled;
    elo = Math.max(RATING.floor, Math.round(elo + K * (r.s - expected(elo, r.pr))));
    n++; days.set(r.at.slice(0, 10), elo);
  }
  return [...days];
}

/** what a result is worth in points: the effort (par time), ×medal, with a bonus for beating par */
export function points(rows: string[], kind: RatedKind, medal: string | undefined, ms: number | undefined, par: number): number {
  if (!medal) return 0;
  const base = RATING.basePoints * (1 + Math.log(Math.max(RATING.pointsParMin, parOf(rows, kind === 'torus') / (kind === 'torus' ? RATING.parTorus : 1)) / RATING.pointsParMin));
  const speed = ms === undefined ? 0 : Math.max(0, Math.min(1, 1 - ms / 1000 / Math.max(1, par))) * RATING.speedBonus;
  return Math.round(base * (RATING.medal[medal] ?? 1) * (1 + speed) * (isMega(kind) ? RATING.megaPoints : kind === 'torus' ? RATING.torusPoints : typeof kind === 'string' && VARIANT_PAR[kind] ? 1 + (VARIANT_PAR[kind] - 1) * 0.8 : 1));
}

/** clear the par cache (tests / recalibration) */
export function clearRatingCache() { cache.clear(); }
