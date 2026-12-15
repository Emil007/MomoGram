/** Writes the mode letters (and Torus marks) into MomoGram's starter puzzles (src/packs/starter.ts), so no device
 *  has to check them. Run after changing the starter puzzles or a mode check: node tools/starter-modes.mjs */
import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync, unlinkSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'tools', '_starter_modes_bundle.mjs'); // (beside the sources: the bundle imports nothing outside)
await esbuild.build({ stdin: { contents: `export { puzzleModes, modeGens } from './src/game/mode-check'; export { torusMark, torusCandidate } from './src/game/torus-check';`, resolveDir: root, loader: 'ts' },
  bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const { puzzleModes, modeGens, torusMark, torusCandidate } = await import(pathToFileURL(out).href);
unlinkSync(out);

const file = join(root, 'src/packs/starter.ts');
const count = {};
// one puzzle per line, written as JSON: { "id": …, "rows": […], … }. Torus mark and mode letters go at its end, the
// rest of the line stays as it is.
let text = readFileSync(file, 'utf8').replace(/^(\s*)(\{ "id": .*?)(, "torus": "[^"]*")?(, "modes": "[^"]*")?(, "mx": \{[^}]*\})?(, "dr": \[[^\]]*\])? \}(,?)$/gm, (line, ind, body, _t, _m, _x, _d, comma) => {
  const z = JSON.parse(body + ' }');
  const { modes: m, mx, dr } = puzzleModes({ ...z, torus: undefined });
  for (const k of m) count[k] = (count[k] ?? 0) + 1;
  return `${ind}${body}${torusCandidate(z) ? `, "torus": "${torusMark(z.rows, m.includes('t'))}"` : ''}${m ? `, "modes": "${m}"` : ''}${mx ? `, "mx": ${JSON.stringify(mx).replace(/":/g, '": ').replace(/,"/g, ', "')}` : ''}${dr ? `, "dr": ${JSON.stringify(dr)}` : ''} }${comma}`;
});
const gen = `  modeGen: ${JSON.stringify(modeGens())},\n`;
text = /^  modeGen: .*\n/m.test(text) ? text.replace(/^  modeGen: .*\n/m, gen) : text.replace(/^(  source: .*\n)/m, `$1${gen}`);
writeFileSync(file, text);
console.log('starter puzzles per mode:', count);
