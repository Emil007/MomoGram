// A player's page: everything about one player in one mode (yours from the logo on the home screen, anyone's from
// the high scores). PixELO over time, solved by size, medals, every solved puzzle with its time (to play against),
// per game compared with you, practice bests.
import { formatTime } from '../game/board';
import { t } from '../i18n';
import { pickAny, pickText, Pack } from '../packs/format';
import { shortId } from '../packs/short-id';
import { Medal, MEDALS, Mode, activeProfile, getProgress, localEloHistory, localStats, practiceBests, settings, solvedPuzzles } from '../store';
import { PRACTICE_GAMES, practiceScoreText } from './practice';
import * as Sync from '../sync';
import { RULES_OF, colorView, findPuzzle, h, header, home, medalEl, megaView, modeSwitchButton, packLang, plainView, playPuzzle, rulesName, PlayRules, screen, setRoute, storedPacks } from '../app';
import { strictestTime } from './scores';

/** one solved puzzle of the player: key parts, best time under the strictest rules, medal, points */
interface Solve { pack: string; pz: string; ms?: number; rules?: string; medal?: Medal; pts?: number }

const sizeLabel = (w: number, hh: number) => {
  const n = Math.max(w, hh);
  return n <= 5 ? '5×5' : n <= 10 ? '10×10' : n <= 15 ? '15×15' : n <= 20 ? '20×20' : n <= 25 ? '25×25' : n <= 30 ? '30×30' : '> 30×30';
};
const SIZE_ORDER = ['5×5', '10×10', '15×15', '20×20', '25×25', '30×30', '> 30×30'];
const viewOf = (p: Pack, m: Mode) => (m === 'mega' ? megaView(p) : m === 'color' ? colorView(p) : plainView(p));

let listFilter: 'all' | Medal | 'faster' | 'notmine' = 'all';
let listSort: 'game' | 'fast' | 'points' = 'game';

/** the player's page. `self`: your own (numbers from this device, which may be newer than the server's) */
export function playerScreen(name: string, mode: Mode, self = false, back: () => void = home) {
  let m = mode;
  const body = h('div', { class: 'player-page' });
  const meName = Sync.account()?.name ?? activeProfile().name;
  self = self || name === meName;
  let shown = 200;

  const draw = () => {
    setRoute(['player', name, m].map(encodeURIComponent).join('/'));
    const sc = Sync.scores();
    const u = sc?.users.find(x => x.name === name);
    const server = u ? (u.modes?.[m] ?? (m === 'normal' ? u : undefined)) : undefined;
    const local = self ? localStats(m) : null;
    const st = { solved: 0, week: 0, records: 0, points: 0, elo: 0, peak: 0, rated: 0, time: 0, medals: {} as Record<string, number>, packs: {} as Record<string, number>, ...(server ?? {}), ...(local ?? {}) };
    if (self && server?.records) st.records = server.records;
    const hist: Array<[string, number]> = self ? localEloHistory(m) : server?.hist ?? [];

    // the player's solved puzzles: yours from this device, anyone else's from the server's best times
    const mine = new Map<string, Solve>();
    for (const [pid, pz, p] of solvedPuzzles(m)) {
      const tm = strictestTime(p);
      mine.set(pid + '/' + pz, { pack: pid, pz, ms: tm?.[0], rules: tm?.[1], medal: p.medal, pts: (p.pts ?? 0) + (p.bonus ?? 0) });
    }
    let solves: Solve[] = [];
    if (self) solves = [...mine.values()];
    else for (const [key, list] of Object.entries(sc?.best ?? {})) {
      const e = list.find(x => x[0] === name);
      if (!e) continue;
      const i = key.indexOf('/'), pz = key.slice(i + 1);
      if ((pz.endsWith('@mega') ? 'mega' : pz.endsWith('@color') ? 'color' : 'normal') !== m) continue;
      solves.push({ pack: key.slice(0, i), pz, ms: e[1], rules: e[2] || (e[3] ? RULES_OF[e[3]] : ''), medal: (e[3] || undefined) as Medal | undefined, pts: e[4] });
    }

    body.replaceChildren();
    body.append(h('div', { class: 'score-switches' }, modeSwitchButton(m, next => { m = next; shown = 200; draw(); })));
    if (settings.blind) { body.append(h('p', { class: 'fine' }, t('blindHelp'))); return; }

    // ---- the numbers
    const big = (label: string, value: string, sub?: string) => h('div', { class: 'stat-box' }, h('small', {}, label), h('b', {}, value), sub ? h('small', { class: 'sub' }, sub) : null);
    body.append(h('div', { class: 'stat-grid' },
      big('PixELO', st.rated ? String(st.elo) + (st.rated < 15 ? '?' : '') : '–', st.rated ? t('statPeak', { n: st.peak }) + ' · ' + t('statRated', { n: st.rated }) : ''),
      big(t('pointsTab'), String(st.points ?? 0)),
      big(t('solvedTab'), String(st.solved), st.week ? t('thisWeek', { n: st.week }) : ''),
      big(t('statTime'), formatTime(st.time ?? 0), st.records ? t('recordsN', { n: st.records }) : '')));

    // ---- PixELO over time
    body.append(h('h2', { class: 'section-title' }, t('eloHistory')));
    body.append(hist.length >= 2 ? eloChart(hist) : h('p', { class: 'fine' }, self || server?.hist ? t('eloFewDays') : t('eloNoHistory')));

    // ---- solved by size
    const bySize = new Map<string, number>();
    for (const s of solves) { const f = findPuzzle(s.pack, s.pz); const k = f ? sizeLabel(f.pz.width, f.pz.height) : t('sizeOther'); bySize.set(k, (bySize.get(k) ?? 0) + 1); }
    const sizes = [...SIZE_ORDER.filter(k => bySize.has(k)), ...[...bySize.keys()].filter(k => !SIZE_ORDER.includes(k))];
    if (sizes.length) {
      const most = Math.max(...bySize.values());
      body.append(h('h2', { class: 'section-title' }, t('bySize')), h('div', { class: 'size-bars card' }, ...sizes.map(k => h('div', { class: 'size-row' },
        h('span', { class: 'size-k' }, k), h('div', { class: 'bar-outer' }, h('div', { class: 'bar-inner', style: `width:${(bySize.get(k)! / most) * 100}%` })), h('b', {}, String(bySize.get(k)))))));
    }

    // ---- medals: a tap shows the puzzles with that medal
    const count: Record<string, number> = {};
    for (const s of solves) if (s.medal) count[s.medal] = (count[s.medal] ?? 0) + 1;
    const medalChip = (md: Medal) => h('button', { class: 'medal-chip' + (listFilter === md ? ' on' : ''), onClick: () => { listFilter = listFilter === md ? 'all' : md; shown = 200; draw(); document.querySelector('.solve-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } },
      medalEl(md), h('b', {}, String(st.medals?.[md] ?? count[md] ?? 0)), h('small', {}, t(md)));
    body.append(h('h2', { class: 'section-title' }, t('statMedals')), h('div', { class: 'medal-chips' }, ...[...MEDALS].reverse().map(medalChip)));

    // ---- every solved puzzle, with the time to beat
    const label = (s: Solve) => {
      const f = findPuzzle(s.pack, s.pz), orig = storedPacks().find(p => p.id === s.pack);
      const id = orig ? shortId(orig, s.pz) : '?';
      // a puzzle's name gives its picture away: only shown once you solved it yourself
      const nm = f && getProgress(s.pack, s.pz).cleared ? pickText(f.pz.name, packLang()) : '';
      return { f, id, nm, game: orig ? pickAny(orig.title, packLang()) : s.pack, size: f ? `${f.pz.width}×${f.pz.height}` : '' };
    };
    const myTime = (s: Solve) => mine.get(s.pack + '/' + s.pz);
    let list = solves.filter(s => listFilter === 'all' ? true : listFilter === 'faster' ? (s.ms !== undefined && (myTime(s)?.ms === undefined || s.ms < myTime(s)!.ms!)) : listFilter === 'notmine' ? !mine.has(s.pack + '/' + s.pz) : s.medal === listFilter);
    const packOrder = new Map(storedPacks().map((p, i) => [p.id, i]));
    const num = (s: Solve) => { const o = storedPacks().find(p => p.id === s.pack); const id = o ? shortId(o, s.pz) : ''; return Number(id.replace(/^.*#/, '').replace(/\D+$/, '')) || 0; };
    list = list.sort((a, b) => listSort === 'fast' ? (a.ms ?? 1e12) - (b.ms ?? 1e12) : listSort === 'points' ? (b.pts ?? 0) - (a.pts ?? 0)
      : (packOrder.get(a.pack) ?? 1e6) - (packOrder.get(b.pack) ?? 1e6) || num(a) - num(b));
    const seg = <T extends string>(cur: T, opts: Array<[T, string]>, set: (v: T) => void) => h('div', { class: 'seg mini' }, ...opts.map(([v, l]) =>
      h('button', { class: 'segbtn' + (cur === v ? ' on' : ''), onClick: () => { set(v); shown = 200; draw(); } }, l)));
    const filters: Array<[typeof listFilter, string]> = [['all', t('filterAll') + ` (${solves.length})`], ...[...MEDALS].reverse().filter(md => count[md]).map(md => [md, t(md)] as [Medal, string])];
    if (!self) filters.push(['faster', t('filterFaster')], ['notmine', t('filterNotMine')]);
    body.append(h('h2', { class: 'section-title solve-list' }, t('solvedList')),
      h('div', { class: 'list-tools' }, seg(listFilter, filters, v => { listFilter = v; }),
        seg(listSort, [['game', t('sortGame')], ['fast', t('sortFast')], ['points', t('sortPoints')]], v => { listSort = v; })));
    if (!list.length) body.append(h('p', { class: 'fine' }, t('noScores')));
    const rows = h('div', { class: 'solve-rows' });
    for (const s of list.slice(0, shown)) {
      const l = label(s), my = myTime(s);
      rows.append(h('div', { class: 'solve-row' },
        h('div', { class: 'sr-what' }, h('b', {}, l.id + (l.nm ? ' · ' + l.nm : '')), h('small', {}, [l.game, l.size].filter(Boolean).join(' · '))),
        h('div', { class: 'sr-time' }, s.medal ? medalEl(s.medal) : null, h('span', {}, s.ms !== undefined ? formatTime(s.ms) : '–'),
          s.rules && s.rules !== RULES_OF[s.medal ?? ''] ? h('i', { class: 'rule-tag r-' + s.rules }, rulesName(s.rules as PlayRules).slice(0, 1)) : null),
        !self ? h('div', { class: 'sr-mine' + (my?.ms !== undefined && s.ms !== undefined ? (my.ms <= s.ms ? ' better' : ' worse') : '') }, h('small', {}, t('you')), h('span', {}, my?.ms !== undefined ? formatTime(my.ms) : '–')) : null,
        l.f ? h('button', { class: 'btn small play-it', title: t('playThis'), 'aria-label': t('playThis'), onClick: () => { void playPuzzle(s.pack, s.pz, () => playerScreen(name, m, self, back)); } }, '▶') : null));
    }
    body.append(rows);
    if (list.length > shown) body.append(h('button', { class: 'btn ghost more', onClick: () => { shown += 300; draw(); } }, t('showMore') + ` (${list.length - shown})`));

    // ---- per game, compared with you
    const packs = storedPacks().map(p => viewOf(p, m)).filter(p => st.packs?.[p.id]).sort((a, b) => (st.packs[b.id] ?? 0) - (st.packs[a.id] ?? 0));
    if (packs.length) {
      const myPacks = self ? st.packs : localStats(m).packs;
      const bar = (n: number, total: number) => h('div', { class: 'bar-outer' }, h('div', { class: 'bar-inner', style: `width:${total ? Math.min(100, (n / total) * 100) : 0}%` }));
      const line = (lbl: string, n: number, total: number, kind: string) => h('div', { class: 'pg-line ' + kind },
        h('div', { class: 'pg-meta' }, h('span', { class: 'pg-who' }, lbl), h('span', { class: 'pg-n' }, `${n}/${total}`)), bar(n, total));
      body.append(h('h2', { class: 'section-title' }, t('perGame')), h('div', { class: 'pg-list card' }, ...packs.map(p => {
        const total = p.levels.reduce((a, l) => a + l.puzzles.length, 0), n = st.packs[p.id] ?? 0;
        return h('div', { class: 'pg-row' }, h('b', {}, pickAny(p.title, packLang())),
          !self ? h('div', { class: 'pg-pair' }, line(name, n, total, 'them'), line(t('you'), myPacks[p.id] ?? 0, total, 'you'))
            : h('div', { class: 'pg-line self' }, bar(n, total), h('span', { class: 'pg-n' }, `${n}/${total}`)));
      })));
    }

    // ---- practice bests
    const prac = self ? practiceBests() : u?.practice ?? {};
    const slot = (g: string) => (m === 'normal' ? g : g + '@' + m);
    const pr = PRACTICE_GAMES.filter(g => prac[slot(g.id)] !== undefined);
    if (pr.length) body.append(h('h2', { class: 'section-title' }, t('practice')), h('div', { class: 'prac-scores card' },
      ...pr.map(g => h('div', { class: 'prac-row' }, h('b', {}, g.icon + ' ' + t('p_' + g.id)), h('span', {}, practiceScoreText(g.id, prac[slot(g.id)]))))));
  };

  screen(header(self ? t('myStats') : name, back), body);
  draw();
  // fresh numbers from the server, then once more
  if (Sync.account()) Sync.refreshScores().then(() => { if (body.isConnected) draw(); }).catch(() => { /* offline: what is kept */ });
}

/** PixELO over time: a line through the end of each day played, with start, highest and now */
function eloChart(hist: Array<[string, number]>): HTMLElement {
  const W = 640, H = 200, P = 28;
  const vals = hist.map(x => x[1]), lo = Math.min(...vals), hi = Math.max(...vals), span = Math.max(20, hi - lo);
  const t0 = Date.parse(hist[0][0]), t1 = Date.parse(hist[hist.length - 1][0]), dt = Math.max(1, t1 - t0);
  const X = (d: string) => P + ((Date.parse(d) - t0) / dt) * (W - 2 * P), Y = (v: number) => H - P - ((v - lo) / span) * (H - 2 * P);
  const pts = hist.map(([d, v]) => `${X(d).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  const ns = 'http://www.w3.org/2000/svg';
  const el = (tag: string, a: Record<string, string | number>, text?: string) => { const e = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); if (text) e.textContent = text; return e; };
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'elo-chart', role: 'img', 'aria-label': t('eloHistory') });
  for (const v of [lo, lo + span / 2, lo + span]) {
    svg.append(el('line', { x1: P, x2: W - P, y1: Y(v), y2: Y(v), class: 'grid' }), el('text', { x: 2, y: Y(v) + 4, class: 'lbl' }, String(Math.round(v))));
  }
  svg.append(el('polyline', { points: `${P},${H - P} ${pts} ${W - P},${H - P}`, class: 'area' }), el('polyline', { points: pts, class: 'line' }));
  const peak = hist.reduce((a, b) => (b[1] > a[1] ? b : a));
  svg.append(el('circle', { cx: X(peak[0]), cy: Y(peak[1]), r: 4, class: 'peak' }));
  const last = hist[hist.length - 1];
  svg.append(el('circle', { cx: X(last[0]), cy: Y(last[1]), r: 5, class: 'now' }));
  const fmt = (d: string) => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  svg.append(el('text', { x: P, y: H - 6, class: 'lbl' }, fmt(hist[0][0])), el('text', { x: W - P, y: H - 6, class: 'lbl end' }, fmt(last[0])));
  return h('div', { class: 'card chart-card' }, svg as unknown as HTMLElement);
}
