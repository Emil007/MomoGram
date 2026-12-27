/** A quick look at the built web app in a real browser (after npm run build): it starts without errors, the
 *  options, the mode picker and a starter puzzle open, and the puzzle can be solved.
 *  node tools/smoke.mjs [path to Chrome]   (CHROME=… works too; GitHub's Ubuntu runners have /usr/bin/google-chrome) */
import { chromium } from 'playwright-core';
import http from 'http';
import { readFile } from 'fs/promises';
import { join, dirname, extname } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'web');
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer(async (q, r) => {
  let f = join(root, decodeURIComponent(q.url.split('?')[0]));
  if (f.endsWith('/')) f += 'index.html';
  try { const d = await readFile(f); r.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' }); r.end(d); }
  catch { r.writeHead(404); r.end(); }
}).listen(0);
const port = srv.address().port;
const exe = process.argv[2] || process.env.CHROME || '/usr/bin/google-chrome';
const b = await chromium.launch({ executablePath: exe });
const pg = await (await b.newContext({ viewport: { width: 420, height: 880 } })).newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
let bad = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) bad++; };
try {
  await pg.goto(`http://localhost:${port}/?debug`);
  await pg.waitForSelector('.home', { timeout: 15000 });
  check(true, 'home screen');
  // (a new player is offered the tutorial a moment after the start)
  await pg.waitForTimeout(1200);
  if (await pg.locator('.modal').getByText('Later').count()) await pg.locator('.modal').getByText('Later').first().click();
  await pg.locator('button.logo').first().click();
  await pg.waitForTimeout(400);
  check(await pg.locator('.mode-pick .mp-card').count() === 10, 'mode picker shows 10 modes');
  await pg.keyboard.press('Escape');
  await pg.waitForTimeout(400);
  check(await pg.locator('.mode-pick').count() === 0 && await pg.locator('.home').count() === 1, 'Escape closes only the picker');
  await pg.getByText(/Options$/).first().click();
  await pg.waitForTimeout(300);
  check(await pg.locator('.opt-line').count() > 7 && await pg.locator('.quick-tile').count() === 3, 'options');
  // every topic opens its page, and back goes to the overview, then home
  let pages = 0;
  for (const k of ['play', 'controls', 'look', 'sound', 'save', 'server', 'about']) {
    await pg.locator(`[data-k="p-${k}"]`).click();
    if (await pg.locator('.options .opt-card').count()) pages++;
    await pg.locator('.back').click();
  }
  check(pages === 7, 'the options\' pages');
  await pg.goBack();
  await pg.waitForTimeout(300);
  await pg.locator('.library .game, .library button').first().click();
  await pg.waitForTimeout(400);
  await pg.getByText('Easy').first().click();
  await pg.waitForTimeout(400);
  await pg.locator('.puzzle').first().click();
  await pg.waitForTimeout(300);
  await pg.locator('.btn.start').click();
  await pg.waitForTimeout(800);
  if (await pg.getByText('No thanks').count()) await pg.getByText('No thanks').click();
  check(await pg.locator('canvas').count() > 0, 'a starter puzzle opens');
  await pg.evaluate(() => window.__play?.solve());
  await pg.waitForTimeout(1200);
  check(await pg.evaluate(() => !!window.__play?.board?.solved || !!document.querySelector('.solved, .clear')), 'and can be solved');
} catch (e) { check(false, 'smoke run: ' + (e?.message || e)); }
check(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await b.close(); srv.close();
process.exit(bad ? 1 : 0);
