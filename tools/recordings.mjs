#!/usr/bin/env node
// Reads the play recordings from a MomoGram server (server/telemetry.php: data folder telemetry/*.ndjson.gz, or
// Options → export as admin) and prints what they show. The fit of the par times comes later, once there are
// enough recordings (a few hundred); this is the first look:
//   node tools/recordings.mjs recordings.ndjson.gz [more files…]
// Per recording: size, rules, time, how many moves, time thinking (gaps before a stroke) vs. marking, mistakes,
// and likely slips of the controls: a cell undone or changed back within a second, strokes cancelled by a
// second finger, taps beside the board, the tool switched back right away.
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';

const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node tools/recordings.mjs <file.ndjson.gz> …'); process.exit(1); }
const recs = [];
for (const f of files) {
  let buf = readFileSync(f);
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = gunzipSync(buf); // gzip members one after another: one stream
  for (const line of buf.toString('utf8').split('\n')) if (line.trim()) { try { recs.push(JSON.parse(line)); } catch { /* broken line */ } }
}

const pct = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const rows = [];
const slips = { undoFast: 0, revertFast: 0, cancelled: 0, freeTaps: 0, toolBack: 0, mistakes: 0, nochange: 0 };
const thinkAll = [];
for (const r of recs) {
  const ev = r.ev ?? [];
  let strokes = 0, cells = 0, think = 0, pausedFrom = -1, paused = 0, lastEnd = 0;
  const lastSet = new Map(); // cell → [time, previous code]
  let lastTool = null;
  for (const e of ev) {
    const [t, c] = e;
    if (c === 'p' || c === 'h') { if (pausedFrom < 0) pausedFrom = t; continue; }
    if ((c === 'r' || c === 'v') && pausedFrom >= 0) { paused += t - pausedFrom; pausedFrom = -1; lastEnd = t; continue; }
    if (c === 's') { strokes++; const gap = t - lastEnd; if (gap > 0 && gap < 120000) { think += gap; thinkAll.push(gap); } }
    if (c === 'S') lastEnd = t;
    if (c === 'X') slips.cancelled++;
    if (c === 'q') slips.freeTaps++;
    if (c === 'u' && e[2] === 1 && t - lastEnd < 1000) slips.undoFast++;
    if (c === 't') { if (lastTool && lastTool[1] !== e[2] && t - lastTool[0] < 800) slips.toolBack++; lastTool = [t, e[2]]; }
    if ('fxme'.includes(c) && c.length === 1) {
      const [, , x, y, res] = e;
      if (res === 1) slips.mistakes++;
      if (res === 2) slips.nochange++;
      if (res !== 0) continue;
      cells++;
      const k = x + ',' + y, prev = lastSet.get(k);
      if (prev && t - prev[0] < 1000 && prev[1] !== c && (c === 'e' || prev[1] === 'e')) slips.revertFast++;
      lastSet.set(k, [t, c]);
      lastEnd = Math.max(lastEnd, t);
    }
  }
  const total = (ev.length ? ev[ev.length - 1][0] : 0) - paused;
  rows.push({ who: r.user, size: `${r.w}x${r.h}`, mode: r.mode, rules: r.counted ?? r.rules, first: !!r.first, ms: r.ms, total, think, strokes, cells, mistakes: r.mistakes });
}

console.log(`${recs.length} recordings, ${new Set(recs.map(r => r.user)).size} players\n`);
const by = new Map();
for (const r of rows) { const k = `${r.size} ${r.mode}`; (by.get(k) ?? by.set(k, []).get(k)).push(r); }
console.log('size  mode     n  first  median time  thinking  strokes  cells/stroke');
for (const [k, l] of [...by].sort()) {
  const med = pct(l.map(r => r.total), 0.5), th = l.reduce((a, r) => a + r.think, 0) / Math.max(1, l.reduce((a, r) => a + r.total, 0));
  const st = pct(l.map(r => r.strokes), 0.5), cps = l.reduce((a, r) => a + r.cells, 0) / Math.max(1, l.reduce((a, r) => a + r.strokes, 0));
  console.log(`${k.padEnd(14)} ${String(l.length).padStart(3)}  ${String(l.filter(r => r.first).length).padStart(5)}  ${(med / 1000).toFixed(1).padStart(10)}s  ${(th * 100).toFixed(0).padStart(7)}%  ${String(st).padStart(7)}  ${cps.toFixed(2).padStart(12)}`);
}
console.log(`\nthinking gaps before a stroke: median ${(pct(thinkAll, 0.5) / 1000).toFixed(2)} s, 90% ${(pct(thinkAll, 0.9) / 1000).toFixed(2)} s`);
console.log('likely slips of the controls:');
console.log(`  undo within 1 s of a stroke     ${slips.undoFast}`);
console.log(`  cell changed back within 1 s    ${slips.revertFast}`);
console.log(`  tool switched back within 0.8 s ${slips.toolBack}`);
console.log(`  stroke cancelled (second finger) ${slips.cancelled}`);
console.log(`  taps beside the board           ${slips.freeTaps}`);
console.log(`  mistakes caught                 ${slips.mistakes}`);
