/** Checks the interface texts (src/i18n/*.json): every language has every English key and no others, with the same
 *  {placeholders}, and every key the code asks for with t('…') exists. node tools/i18n-check.mjs */
import { readFileSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, 'src/i18n');
const files = readdirSync(dir).filter(f => /^[a-z]{2}(-[A-Z]{2})?\.json$/.test(f));
const read = f => JSON.parse(readFileSync(join(dir, f), 'utf8'));
const en = read('en.json');
const holes = s => [...String(s).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(',');
let bad = 0;
const say = m => { bad++; console.log(m); };
for (const f of files) {
  if (f === 'en.json') continue;
  const d = read(f);
  for (const k of Object.keys(en)) {
    if (k.startsWith('_')) continue;
    if (!(k in d)) say(`${f}: missing ${k}`);
    else if (holes(d[k]) !== holes(en[k])) say(`${f}: ${k} has {${holes(d[k])}}, English {${holes(en[k])}}`);
  }
  for (const k of Object.keys(d)) if (!k.startsWith('_') && !(k in en)) say(`${f}: ${k} is not an English key`);
}
// keys the code uses literally (t('x'), tFor(l, 'x'), and texts passed on as keys)
const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.ts') ? [join(d, e.name)] : []);
for (const f of walk(join(root, 'src'))) {
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/\bt\('([A-Za-z0-9_.]+)'\s*[,)]/g)) if (!(m[1] in en)) say(`${f.slice(root.length + 1)}: t('${m[1]}') has no text`);
}
console.log(bad ? `${bad} problems` : `i18n: ${files.length} languages, ${Object.keys(en).length} texts, all fine`);
process.exit(bad ? 1 : 0);
