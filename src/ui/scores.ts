// High scores: the fastest times on a puzzle, the ranking and the players' cards.
import { formatTime } from '../game/board';
import { t } from '../i18n';
import { Medal, Mode, activeProfile, bonusTotal, getProgress, localStats, practiceBests, settings } from '../store';
import { PRACTICE_GAMES, PracticeGame, practiceScoreText } from './practice';
import * as Sync from '../sync';
import { MODES, PlayRules, RULES_OF, curMode, h, header, home, medalEl, modeLabel, modePickButton, rulesName, screen, setMode, setRoute, tinyArt } from '../app';
import { playerScreen } from './player';
import { allModesMedal, modeTally } from './allmodes';

/**
 * The three fastest players on a puzzle. Shown at once from the scores kept on the device, then redrawn when fresh
 * ones arrive from the server (fetched at most once a minute), so others' new times show without opening the scores.
 */
export function fastestRow(packId: string, puzzleId: string): HTMLElement | null {
  if (!Sync.account() || settings.blind) return null;
  const box = h('div', { class: 'fastest-box' });
  const draw = () => box.replaceChildren(...[fastestList(packId, puzzleId)].filter((x): x is HTMLElement => !!x));
  draw();
  if (Date.now() - scoresFetched > 60_000) {
    scoresFetched = Date.now();
    Sync.refreshScores().then(() => { if (box.isConnected) draw(); }).catch(() => { scoresFetched = 0; });
  }
  return box;
}
let scoresFetched = 0;
/** the best times of everyone on the server for one puzzle (this profile's own time from here, it may be newer) */
function fastestList(packId: string, puzzleId: string): HTMLElement | null {
  const sc = Sync.scores(), me = Sync.account();
  if (!sc || !me) return null;
  // older progress (and an older server) gives no rules with a time: the medal tells which rules it was played with
  const list = (sc.best[packId + '/' + puzzleId] ?? []).filter(([n]) => n !== me.name)
    .map(([n, ms, r, m, pts]) => [n, ms, r || (m ? RULES_OF[m] ?? '' : ''), m, pts] as typeof sc.best[string][number]);
  const myProgress = getProgress(packId, puzzleId), mine = strictestTime(myProgress);
  if (mine) list.push([me.name, mine[0], mine[1], myProgress.medal ?? '', myProgress.pts ?? 0]);
  if (!list.length) return null;
  // points already include the medal (harder rules score more). The same points: the shorter time ranks higher.
  // an older server sends no points: then the stricter rules still come first, and time breaks the tie.
  const byPoints = list.every(e => typeof e[4] === 'number');
  const sec = (ms: number) => Math.floor(ms / 1000); // what is shown: 1:43.2 and 1:43.9 are the same time
  const key = (e: typeof list[number]) => byPoints ? -(e[4] ?? 0) : RULE_RANK[e[2] ?? ''] ?? 4;
  list.sort((a, b) => key(a) - key(b) || a[1] - b[1]);
  // as good as the one above (same points or rules, same time shown): the same place
  const place: number[] = [];
  list.forEach((e, k) => { place[k] = k && key(e) === key(list[k - 1]) && sec(e[1]) === sec(list[k - 1][1]) ? place[k - 1] : k + 1; });
  // where the time doesn't explain the order (the one above isn't faster), its points are shown as the reason
  const why = new Set<number>();
  for (let k = 1; k < list.length; k++) if (place[k] !== place[k - 1] && sec(list[k - 1][1]) >= sec(list[k][1])) { why.add(k - 1); why.add(k); }
  return h('p', { class: 'fastest' }, '🏆 ' + t('puzzleBest') + ': ',
    ...list.slice(0, 3).map(([n, ms, r, m, pts], k) => h('span', { class: n === me.name ? 'me' : '', title: (r ? rulesName(r as PlayRules) + ' · ' : '') + formatTime(ms) + (byPoints ? ` · ${pts} ${t('pointsShort')}` : '') },
      `${place[k]}. ${n} ${formatTime(ms)}`,
      byPoints && why.has(k) ? h('small', {}, ` (${pts} P)`) : null, // short: name and time already make a long line
      m ? medalEl(m as Medal) : r ? h('i', { class: 'rule-tag r-' + r }, rulesName(r as PlayRules).slice(0, 1)) : null)));
}
const RULE_RANK: Record<string, number> = { platinum: 0, free: 1, hard: 1, normal: 2, easy: 3 };
/** a puzzle's best time under the strictest rules it was solved with (older progress: its best time, rules unknown) */
export function strictestTime(p: { best?: number; times?: Partial<Record<string, number>> }): [number, string] | null {
  let pick: [number, string] | null = null;
  for (const [r, ms] of Object.entries(p.times ?? {})) if (ms !== undefined && (!pick || (RULE_RANK[r] ?? 4) < (RULE_RANK[pick[1]] ?? 4) || ((RULE_RANK[r] ?? 4) === (RULE_RANK[pick[1]] ?? 4) && ms < pick[0]))) pick = [ms, r];
  // older progress has no times per rules: its medal tells which rules it was played with
  const medal = (p as { medal?: string }).medal;
  return pick ?? (p.best !== undefined ? [p.best, medal ? RULES_OF[medal] ?? '' : ''] : null);
}

/**
 * Everyone on the server (up to 10 players), for the mode that is on (normal and Mega are two games): ranked by
 * points, PixELO or puzzles solved; medals; and per game.
 */
let scoreSort: 'total' | 'elo' = 'total';
/**
 * High scores: a ranking (PixELO or points) for Normal or Mega, then one card per player with everything at a
 * glance (PixELO and peak, points, solved, medals, this week, records); a card opens that player's games.
 */
export async function scoresScreen() {
  const body = h('div', { class: 'scores' });
  screen(header(t('scores'), home), body);
  setRoute('scores');
  let sc = Sync.scores(), note = '';
  const draw = () => {
    // the mode of the whole game: switched here, it is switched for the home screen too
    const mode: Mode = curMode();
    // where each player's row was: after a new order the rows glide to their new places
    const before = new Map<string, number>();
    body.querySelectorAll<HTMLElement>('.ranking li[data-name]').forEach(li => before.set(li.dataset.name!, li.getBoundingClientRect().top));
    body.replaceChildren();
    const me = Sync.account()?.name;
    type Row = Sync.ScoreStats & { name: string };
    const total = scoreSort === 'total';
    const empty = (): Sync.ScoreStats => ({ solved: 0, medals: {}, packs: {}, time: 0 });
    const statsOf = (u: NonNullable<typeof sc>['users'][0], m: Mode): Sync.ScoreStats => u.modes?.[m] ?? (m === 'normal' ? u : empty());
    // everything a player has, per mode (the profile's own from this device: it may be newer than the server's)
    const meName = me ?? activeProfile().name;
    const perMode = new Map<string, Partial<Record<Mode, Sync.ScoreStats>>>();
    for (const u of sc?.users ?? []) if (u.name !== meName) perMode.set(u.name, Object.fromEntries(MODES.map(m => [m, statsOf(u, m)])));
    perMode.set(meName, Object.fromEntries(MODES.map(m => [m, { ...(sc?.users.find(u => u.name === meName) ? statsOf(sc.users.find(u => u.name === meName)!, m) : empty()), ...localStats(m) }])));
    /** all modes together: points (with the daily bonus), solved, medals, this week, records */
    const sumOf = (name: string): Row => {
      const ms = Object.values(perMode.get(name) ?? {}), medals: Record<string, number> = {};
      for (const x of ms) for (const [k, n] of Object.entries(x.medals ?? {})) medals[k] = (medals[k] ?? 0) + (n ?? 0);
      const bonus = name === meName ? bonusTotal() : sc?.users.find(x => x.name === name)?.bonus ?? 0;
      const add = (f: (x: Sync.ScoreStats) => number | undefined) => ms.reduce((a, x) => a + (f(x) ?? 0), 0);
      return { name, solved: add(x => x.solved), week: add(x => x.week), records: add(x => x.records), medals, packs: {}, time: add(x => x.time), points: add(x => x.points) + bonus };
    };
    let users: Row[] = [...perMode.keys()].map(n => total ? sumOf(n) : { name: n, ...(perMode.get(n)![mode] ?? empty()) });
    const mine = users.find(u => u.name === meName)!;
    // the daily bonus in the total (how much of it)
    const bonusOf = (name: string) => !total ? 0 : name === meName ? bonusTotal() : sc?.users.find(x => x.name === name)?.bonus ?? 0;
    const elo = (u: Row) => (u.rated ? u.elo ?? 1000 : -1);
    const key = (u: Row) => total ? [u.points ?? 0, u.solved] : [elo(u), u.rated ?? 0, u.points ?? 0];
    users.sort((a, b) => { const x = key(a), y = key(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i]; return 0; });

    // one list, sorted by PixELO or points: a switch, not two pages
    // total points of all modes, or PixELO (each mode its own)
    const tab = (v: 'total' | 'elo', label: string) => h('button', { class: 'sc-tab' + (scoreSort === v ? ' on' : ''), 'aria-pressed': String(scoreSort === v), onClick: () => { scoreSort = v; draw(); } }, label);
    body.append(h('div', { class: 'score-switches' },
      h('div', { class: 'sc-tabs' }, tab('total', t('scoreTotal')), tab('elo', 'PixELO')),
      total ? null : modePickButton(mode, next => { setMode(next); draw(); })));
    if (!users.some(u => u.solved)) { body.append(h('p', { class: 'fine' }, t('noScores'))); if (note) body.append(h('p', { class: 'fine' }, note)); return; }

    const main = (u: Row) => total ? String(u.points ?? 0) : u.rated ? String(u.elo) + (u.rated < 15 ? '?' : '') : '–';
    const other = (u: Row) => total ? '' : String(u.points ?? 0) + ' ' + t('pointsShort');
    /** solved per mode: the ten logos with their counts (the mode of the list, PixELO: ringed) */
    const modeStrip = (name: string) => h('div', { class: 'rank-modes' }, ...MODES.map(m => {
      const n = perMode.get(name)?.[m]?.solved ?? 0;
      // (on the player's own card a mode never played is marked as one still to try)
      const todo = !n && name === meName;
      // a tap: the player's page in that mode
      return h('button', { class: 'rm' + (n ? '' : ' none') + (todo ? ' todo' : '') + (!total && m === mode ? ' cur' : ''), title: `${modeLabel(m)}: ${todo ? t('modeTodo') : n}`, 'aria-label': `${name} · ${modeLabel(m)}: ${n}`,
        onClick: (e: Event) => { e.stopPropagation(); playerScreen(name, m, name === meName, () => scoresScreen()); } }, tinyArt(m), h('b', {}, String(n)));
    }));
    const fulls = new Map<string, number>();
    const fullOf = (name: string) => { let n = fulls.get(name); if (n === undefined) fulls.set(name, n = modeTally(name, name === meName).full); return n; };
    const medalCount = (m: Medal, n: number | undefined) => h('span', { class: 'mcount' + (n ? '' : ' none') }, medalEl(m, false), String(n ?? 0));
    // the same number shown (PixELO or points): the same place, like the puzzle rankings
    const place: number[] = [];
    users.forEach((u, k) => { place[k] = k && main(u) === main(users[k - 1]) ? place[k - 1] : k + 1; });
    // the whole card opens the player's page (the button inside is there for the keyboard; its click bubbles up)
    const ranking = h('ol', { class: 'ranking' }, ...users.map((u, k) => h('li', { class: 'clickable ' + (u.name === me ? 'me ' : '') + (place[k] <= 3 ? 'top' + place[k] : ''), 'data-name': u.name, onClick: () => playerScreen(u.name, mode, u.name === mine.name, () => scoresScreen()) },
      h('button', { class: 'rank-line' },
        h('span', { class: 'rank' }, place[k] <= 3 ? ['🥇', '🥈', '🥉'][place[k] - 1] : String(place[k])),
        h('b', { class: 'who-name' }, u.name),
        // (the daily bonus in the total: small, left of it)
        bonusOf(u.name) ? h('span', { class: 'bonus-chip rank-bonus', title: t('dailyBonusHelp') }, t('bonusLine', { n: bonusOf(u.name) })) : null,
        h('b', { class: 'num' }, main(u), h('small', {}, total ? ' ' + t('pointsShort') : ''))),
      h('div', { class: 'rank-sub' },
        other(u) ? h('span', {}, other(u)) : null,
        // short: a sign and the number, the words in the tooltip (the medals fit on the same line)
        h('span', { class: 'rs-n', title: t('solvedTab') + ' ' + u.solved }, h('i', { 'aria-hidden': 'true' }, '✓'), String(u.solved)),
        u.week ? h('span', { class: 'rs-n rs-week', title: t('thisWeek', { n: u.week }) }, h('i', { 'aria-hidden': 'true' }, '↑'), '+' + u.week) : null,
        u.records ? h('span', { class: 'rs-n', title: t('recordsN', { n: u.records }) }, h('i', { 'aria-hidden': 'true' }, '🏆'), String(u.records)) : null,
        // the medals on the same line, to the right (ten players' cards stay short)
        h('span', { class: 'rank-medals' },
          // (only the medals the player has: a row of zeros takes the room of the numbers that matter)
          // pictures solved in all their modes: in the total only, the other list is about one mode
          total && fullOf(u.name) ? h('span', { class: 'mcount' }, allModesMedal(), String(fullOf(u.name))) : null,
          ...(['platinum', 'gold', 'silver', 'bronze'] as Medal[]).filter(md => u.medals[md]).map(md => medalCount(md, u.medals[md])))),
      modeStrip(u.name))));
    body.append(ranking);
    if (before.size) ranking.querySelectorAll<HTMLElement>('li[data-name]').forEach(li => {
      const was = before.get(li.dataset.name!);
      if (was === undefined) return;
      const dy = was - li.getBoundingClientRect().top;
      if (!dy) return;
      li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' });
    });
    // practice: per game the best results of everyone (this mode), the best first
    const pracOf = (name: string) => (name === mine.name ? practiceBests() : sc?.users.find(x => x.name === name)?.practice ?? {});
    const slot = (g: PracticeGame) => (mode === 'normal' ? g : g + '@' + mode);
    const rows = PRACTICE_GAMES.map(g => {
      const list = users.map(u => [u.name, pracOf(u.name)[slot(g.id)]] as [string, number | undefined]).filter((x): x is [string, number] => x[1] !== undefined)
        .sort((a, b) => (g.higher ? b[1] - a[1] : a[1] - b[1]));
      return list.length ? h('div', { class: 'prac-row' }, h('b', {}, g.icon + ' ' + t('p_' + g.id)),
        h('span', { class: 'prac-list' }, ...list.slice(0, 3).map(([n, v], k) => h('span', { class: n === me ? 'me' : '' }, `${k + 1}. ${n} ${practiceScoreText(g.id, v)}`)))) : null;
    }).filter((x): x is HTMLDivElement => !!x);
    if (rows.length) body.append(h('h2', { class: 'section-title' }, t('practice')), h('div', { class: 'prac-scores card' }, ...rows));
    if (note) body.append(h('p', { class: 'fine' }, note));

  };
  draw();
  if (!Sync.account()) return;
  try { await Sync.sync(); sc = await Sync.refreshScores(); scoresFetched = Date.now(); note = ''; } catch { note = t('scoresOffline'); }
  if (body.isConnected) draw();
}
