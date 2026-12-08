/** Writes the Torus marks into MomoGram's starter puzzles (src/packs/starter.ts), so no device has to check them.
 *  Run after changing the starter puzzles or the torus check: node tools/starter-torus.mjs */
import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync, unlinkSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'tools', '_starter_torus_bundle.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/game/torus-check.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const { torusMark } = await import(pathToFileURL(out).href);
const { torusCheck } = await import(pathToFileURL(out).href).then(() => esbuild.build({ entryPoints: [join(root, 'src/game/torus.ts')], bundle: true, format: 'esm', platform: 'neutral', write: false, logLevel: 'silent' }))
  .then(r => { const f = join(root, 'tools', '_torus_only.mjs'); writeFileSync(f, r.outputFiles[0].text); return import(pathToFileURL(f).href).finally(() => unlinkSync(f)); });
unlinkSync(out);

const file = join(root, 'src/packs/starter.ts');
let yes = 0, all = 0;
// one puzzle per line, written as JSON: { "id": …, "rows": […], … }. The mark goes in at its end, the rest of the
// line stays as it is.
const text = readFileSync(file, 'utf8').replace(/^(\s*)(\{ "id": .*?)(, "torus": "[^"]*")? \}(,?)$/gm, (line, ind, body, _old, comma) => {
  const z = JSON.parse(body + ' }');
  if (z.colorOnly || z.megaOnly) return ind + body + ' }' + comma;
  const ok = torusCheck(z.rows).ok;
  all++; if (ok) yes++;
  return `${ind}${body}, "torus": "${torusMark(z.rows, ok)}" }${comma}`;
});
writeFileSync(file, text);
console.log(`${all} starter puzzles checked, ${yes} play in Torus mode`);
