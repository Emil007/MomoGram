// A player's page: everything about one player in one mode (yours from the logo on the home screen, anyone's from
// the high scores). PixELO over time, solved by size, medals, every solved puzzle with its time (to play against),
// per game compared with you, practice bests.
import { formatTime } from '../game/board';
import { t } from '../i18n';
import { pickAny, pickText, Pack } from '../packs/format';
import { shortId } from '../packs/short-id';
import { ALL_MODES, Medal, MEDALS, Mode, activeProfile, bonusTotal, getProgress, localEloHistory, localStats, practiceBests, settings, solvedPuzzles, modeOf } from '../store';
import { PRACTICE_GAMES, practiceScoreText } from './practice';
import * as Sync from '../sync';
import { RULES_OF, findPuzzle, h, header, home, medalEl, modePickButton, packLang, playPuzzle, rulesName, PlayRules, screen, setRoute, storedPacks, viewOf } from '../app';
import { strictestTime } from './scores';
import { allModesMedal, modeTally, modesChip } from './allmodes';
import { RATING } from '../game/rating';
const RATING_START = RATING.start;

/** one solved puzzle of the player: key parts, best time under the strictest rules, medal, points */
interface Solve { pack: string; pz: string; ms?: number; rules?: string; medal?: Medal; pts?: number }

const sizeLabel = (w: number, hh: number) => {
  const n = Math.max(w, hh);
  return n <= 5 ? '5×5' : n <= 10 ? '10×10' : n <= 15 ? '15×15' : n <= 20 ? '20×20' : n <= 25 ? '25×25' : n <= 30 ? '30×30' : '> 30×30';
};
const SIZE_ORDER = ['5×5', '10×10', '15×15', '20×20', '25×25', '30×30', '> 30×30'];

/** what the list of solved puzzles shows: all, those where the player beat you (both solved), those you haven't solved */
let listShow: 'all' | 'faster' | 'notmine' = 'all';
/** a medal picked above the list (tap its count): only those */
let listMedal: Medal | 'allmodes' | null = null;
/** one order for the list */
let listSort: 'game' | 'time' | 'points' | 'gap' = 'game';
/** the part of the page shown: the numbers, the solved puzzles, or per game (with the practice bests) */
let part: 'overview' | 'solved' | 'games' = 'overview', partOf = '';

/** the player's page. `self`: your own (numbers from this device, which may be newer than the server's) */
export function playerScreen(name: string, mode: Mode, self = false, back: () => void = home) {
  let m = mode;
  const body = h('div', { class: 'player-page' });
  const meName = Sync.account()?.name ?? activeProfile().name;
  self = self || name === meName;
  let shown = 200;
  if (partOf !== name) part = 'overview';
  partOf = name;

  const draw = () => {
    const byId = new Map(storedPacks().map(p => [p.id, p]));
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
      if (modeOf(pz) !== m) continue;
      solves.push({ pack: key.slice(0, i), pz, ms: e[1], rules: e[2] || (e[3] ? RULES_OF[e[3]] : ''), medal: (e[3] || undefined) as Medal | undefined, pts: e[4] });
    }

    body.replaceChildren();
    body.append(h('div', { class: 'score-switches' }, modePickButton(m, next => { m = next; shown = 200; draw(); })));
    if (settings.blind) { body.append(h('p', { class: 'fine' }, t('blindHelp'))); return; }

    const totalLine = () => {
      const bonus = self ? bonusTotal(m) : (u?.modes?.[m] as { bonus?: number } | undefined)?.bonus ?? 0;
      const total = self ? ALL_MODES.reduce((a, k) => a + localStats(k).points, 0) + bonus : u?.total;
      return [total !== undefined ? t('pointsTotal', { n: total }) : '', bonus ? t('bonusLine', { n: bonus }) : ''].filter(Boolean).join(' · ');
    };
    body.append(h('div', { class: 'seg mini part-tabs', role: 'tablist' }, ...([['overview', t('overview')], ['solved', `${t('solvedTab')} (${solves.length})`], ['games', t('gamesTab')]] as const).map(([v, l]) =>
      h('button', { class: 'segbtn' + (part === v ? ' on' : ''), role: 'tab', 'aria-selected': String(part === v), onClick: () => { part = v; draw(); } }, l))));
    // ---- the numbers
    const big = (label: string, value: string, sub?: string) => h('div', { class: 'stat-box' }, h('small', {}, label), h('b', {}, value), sub ? h('small', { class: 'sub' }, sub) : null);
    if (part === 'overview') body.append(h('div', { class: 'stat-grid' },
      big('PixELO', st.rated ? String(st.elo) + (st.rated < 15 ? '?' : '') : '–', st.rated ? t('statPeak', { n: st.peak }) + ' · ' + t('statRated', { n: st.rated }) : ''),
      // the mode's points; under them the player's total over all modes with the daily bonus account
      big(t('pointsTab'), String(st.points ?? 0), totalLine()),
      big(t('solvedTab'), String(st.solved), st.week ? t('thisWeek', { n: st.week }) : ''),
      big(t('statTime'), playTime(st.time ?? 0), st.records ? t('recordsN', { n: st.records }) : '')));

    // ---- PixELO over time
    // (a curve needs two days: until then nothing)
    if (part === 'overview' && hist.length >= 2) body.append(h('h2', { class: 'section-title' }, t('eloHistory')), eloChart(hist));

    // ---- solved by size
    const bySize = new Map<string, number>();
    const missing: string[] = [];
    for (const s of solves) {
      const f = findPuzzle(s.pack, s.pz);
      if (!f) missing.push(`${s.pack}/${s.pz}`);
      const k = f ? sizeLabel(f.pz.width, f.pz.height) : t('sizeOther'); bySize.set(k, (bySize.get(k) ?? 0) + 1);
    }
    const sizes = [...SIZE_ORDER.filter(k => bySize.has(k)), ...[...bySize.keys()].filter(k => !SIZE_ORDER.includes(k))];
    if (part === 'overview' && sizes.length) {
      const most = Math.max(...bySize.values());
      body.append(h('h2', { class: 'section-title' }, t('bySize')), h('div', { class: 'size-bars card' }, ...sizes.map(k => h('div', { class: 'size-row' },
        h('span', { class: 'size-k' }, k, k === t('sizeOther') && missing.length ? h('button', { class: 'btn ghost size-why', 'aria-label': t('sizeOther'), onClick: (ev: Event) => {
          // "game not here": a tap lists which puzzles they are (game/puzzle ids)
          const row = (ev.currentTarget as HTMLElement).closest('.size-row')!;
          (ev.currentTarget as HTMLElement).remove();
          row.after(h('div', { class: 'size-missing' }, ...missing.map(m => h('code', {}, m))));
        } }, ' ?') : null),
        h('div', { class: 'bar-outer' }, h('div', { class: 'bar-inner', style: `width:${(bySize.get(k)! / most) * 100}%` })), h('b', {}, String(bySize.get(k)))))));
    }

    // ---- medals: a tap shows the puzzles with that medal
    const tally = modeTally(name, self);
    const isFull = (s: Solve) => { const c = tally.of(s.pack, s.pz); return c.all > 1 && c.n === c.all; };
    const count: Record<string, number> = { allmodes: solves.filter(isFull).length };
    for (const s of solves) if (s.medal) count[s.medal] = (count[s.medal] ?? 0) + 1;
    const medalChip = (md: Medal | 'allmodes') => h('button', { class: 'medal-chip' + (listMedal === md ? ' on' : ''), onClick: () => { listMedal = md; part = 'solved'; shown = 200; draw(); document.querySelector('.screen')?.scrollTo({ top: 0 });  } },
      md === 'allmodes' ? allModesMedal() : medalEl(md), h('b', {}, String((md === 'allmodes' ? undefined : st.medals?.[md]) ?? count[md] ?? 0)), h('small', {}, t(md)));
    if (part === 'overview') body.append(h('h2', { class: 'section-title' }, t('statMedals')), h('div', { class: 'medal-chips' }, medalChip('allmodes'), ...[...MEDALS].reverse().map(medalChip)));

    if (part === 'solved') {
    // ---- every solved puzzle, with the time to beat
    const label = (s: Solve) => {
      const f = findPuzzle(s.pack, s.pz), orig = byId.get(s.pack);
      const id = orig ? shortId(orig, s.pz) : '?';
      // a puzzle's name gives its picture away: only shown once you solved it yourself
      const nm = f && getProgress(s.pack, s.pz).cleared ? pickText(f.pz.name, packLang()) : '';
      return { f, id, nm, game: orig ? pickAny(orig.title, packLang()) : s.pack, size: f ? `${f.pz.width}×${f.pz.height}` : '' };
    };
    const myTime = (s: Solve) => mine.get(s.pack + '/' + s.pz);
    // where the player beat you: both solved, their time shorter (gap > 0: by that much)
    const gapOf = (s: Solve) => { const my = myTime(s); return s.ms !== undefined && my?.ms !== undefined ? my.ms - s.ms : undefined; };
    if (self && listShow !== 'all') listShow = 'all';
    if (self && listSort === 'gap') listSort = 'game';
    const packOrder = new Map(storedPacks().map((p, i) => [p.id, i]));
    const num = (s: Solve) => { const o = byId.get(s.pack); const id = o ? shortId(o, s.pz) : ''; return Number(id.replace(/^.*#/, '').replace(/\D+$/, '')) || 0; };
    const byShow = (s: Solve) => listShow === 'faster' ? (gapOf(s) ?? 0) > 0 : listShow === 'notmine' ? !mine.has(s.pack + '/' + s.pz) : true;
    const list = solves.filter(s => byShow(s) && (!listMedal || (listMedal === 'allmodes' ? isFull(s) : s.medal === listMedal))).sort((a, b) =>
      listSort === 'time' ? (a.ms ?? 1e12) - (b.ms ?? 1e12)
        : listSort === 'points' ? (b.pts ?? 0) - (a.pts ?? 0)
          : listSort === 'gap' ? (gapOf(b) ?? -1e12) - (gapOf(a) ?? -1e12)
            : (packOrder.get(a.pack) ?? 1e6) - (packOrder.get(b.pack) ?? 1e6) || num(a) - num(b));

    // the tools: what to show (tabs with counts), the medal picked above (removable), one order
    const tab = (v: typeof listShow, label: string, n: number) => h('button', { class: 'segbtn' + (listShow === v ? ' on' : ''), onClick: () => { listShow = v; shown = 200; draw(); } }, label + ` (${n})`);
    const sortSel = h('select', { class: 'sort-select', 'aria-label': t('sortBy'), onChange: (e: Event) => { listSort = (e.target as HTMLSelectElement).value as typeof listSort; shown = 200; draw(); } },
      ...([['game', t('sortGame')], ['time', t('sortFast')], ['points', t('sortPoints')], ...(self ? [] : [['gap', t('sortGap')]])] as Array<[string, string]>)
        .map(([v, l]) => h('option', { value: v, ...(listSort === v ? { selected: 'selected' } : {}) }, l)));
    body.append(h('div', { class: 'list-tools' },
        self ? null : h('div', { class: 'seg mini' }, tab('all', t('filterAll'), solves.length),
          tab('faster', t('filterFaster'), solves.filter(x => (gapOf(x) ?? 0) > 0).length),
          tab('notmine', t('filterNotMine'), solves.filter(x => !mine.has(x.pack + '/' + x.pz)).length)),
        listMedal ? h('button', { class: 'medal-chip on small', title: t('filterAll'), onClick: () => { listMedal = null; draw(); } }, listMedal === 'allmodes' ? allModesMedal() : medalEl(listMedal), h('small', {}, t(listMedal)), h('span', { 'aria-hidden': 'true' }, '✕')) : null,
        h('label', { class: 'sort-label' }, h('small', {}, t('sortBy')), sortSel)));
    if (!list.length) body.append(h('p', { class: 'fine' }, t(self ? 'noOwnScores' : 'noScores')));
    // in how many of its modes the picture is solved; in all of them: the medal (a picture with one mode: nothing)
    const chipOf = (s: Solve) => {
      const { n, all } = tally.of(s.pack, s.pz);
      return all > 1 && n ? modesChip(n, all) : null;
    };
    const rows = h('div', { class: 'solve-rows' });
    for (const s of list.slice(0, shown)) {
      const l = label(s), my = myTime(s), gap = gapOf(s);
      // a tap on the row plays the puzzle (the player's time to beat is shown while playing); a game not here: not
      const open = l.f ? () => { void playPuzzle(s.pack, s.pz, () => playerScreen(name, m, self, back)); } : undefined;
      rows.append(h(l.f ? 'button' : 'div', { class: 'solve-row' + (self ? ' self' : '') + (l.f ? ' playable' : ''), ...(open ? { title: t('playThis'), onClick: open } : {}) },
        h('div', { class: 'sr-what' }, h('b', {}, l.id + (l.nm ? ' · ' + l.nm : ''), chipOf(s)), h('small', {}, [l.game, l.size].filter(Boolean).join(' · '))),
        // the player's time and medal, the points under them
        h('div', { class: 'sr-res' },
          h('div', { class: 'sr-time' + (listSort === 'time' ? ' key' : '') }, s.medal ? medalEl(s.medal) : null, h('span', {}, s.ms !== undefined ? formatTime(s.ms) : '–')),
          h('small', { class: 'sr-pts' + (listSort === 'points' ? ' key' : '') }, `${s.pts ?? 0} ${t('pointsShort')}`)),
        !self ? h('div', { class: 'sr-mine' + (gap !== undefined ? (gap > 0 ? ' worse' : ' better') : '') + (listSort === 'gap' ? ' key' : '') },
          h('small', {}, t('you') + (my?.ms !== undefined ? ' ' + formatTime(my.ms) : '')),
          h('span', {}, gap === undefined ? (my ? '–' : t('notSolvedShort')) : (gap > 0 ? '+' : '−') + formatTime(Math.abs(gap)))) : null));
    }
    body.append(rows);
    if (list.length > shown) body.append(h('button', { class: 'btn ghost more', onClick: () => { shown += 300; draw(); } }, t('showMore') + ` (${list.length - shown})`));
    }

    if (part !== 'games') return;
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

/** time played: hours and minutes once it's over an hour (308:59 reads badly) */
const playTime = (ms: number) => { const m = Math.round(ms / 60000); return m < 60 ? formatTime(ms) : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`; };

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
  // moving along the line (mouse, pen or a finger sliding sideways): a marker on the nearest day and a small box
  const cross = el('line', { y1: P - 8, y2: H - P, class: 'cross' }), dot = el('circle', { r: 5, class: 'hover' });
  const hover = el('g', { class: 'hover-g' }); hover.append(cross, dot); svg.append(hover);
  const tip = h('div', { class: 'chart-tip' });
  const box = h('div', { class: 'card chart-card' }, svg as unknown as HTMLElement, tip);
  const show = (e: PointerEvent) => {
    const r = (svg as unknown as SVGSVGElement).getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    let k = 0, best = Infinity;
    hist.forEach(([d], i) => { const dx = Math.abs(X(d) - x); if (dx < best) { best = dx; k = i; } });
    const [d, v] = hist[k], prev = k ? hist[k - 1][1] : RATING_START;
    cross.setAttribute('x1', String(X(d))); cross.setAttribute('x2', String(X(d)));
    dot.setAttribute('cx', String(X(d))); dot.setAttribute('cy', String(Y(v)));
    hover.classList.add('on');
    const ch = v - prev;
    tip.replaceChildren(h('small', {}, new Date(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })),
      h('b', {}, 'PixELO ' + v), h('span', { class: ch > 0 ? 'up' : ch < 0 ? 'down' : '' }, (ch > 0 ? '▲ +' : ch < 0 ? '▼ ' : '± ') + ch + ' ' + t('eloThatDay')),
      ...(v === peak[1] ? [h('small', { class: 'peak-note' }, '★ ' + t('statPeak', { n: v }))] : []));
    tip.classList.add('on');
    // the box stays inside the card, on the side away from the finger
    const left = ((X(d) / W) * r.width);
    tip.style.left = Math.max(4, Math.min(r.width - tip.offsetWidth - 4, left > r.width / 2 ? left - tip.offsetWidth - 14 : left + 14)) + 'px';
  };
  const hide = () => { hover.classList.remove('on'); tip.classList.remove('on'); };
  svg.addEventListener('pointermove', show as EventListener);
  svg.addEventListener('pointerdown', show as EventListener);
  svg.addEventListener('pointerleave', hide);
  svg.addEventListener('pointercancel', hide);
  return box;
}
