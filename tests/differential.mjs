// Differential test: the dashboard's model.js (run in Node) must agree with
// board.json's implied_value_usd on ALL rows, and its farmSteps() must
// reproduce board.json's farm_steps exactly. Run from the entry root:
//   node tests/differential.mjs [out-dir]
// Exit 0 when every row matches, 1 otherwise.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const outDir = process.argv[2] ?? join(root, 'out');

const require = createRequire(import.meta.url);
const MODEL = require(join(root, 'dashboard', 'model.js'));

const board = JSON.parse(readFileSync(join(outDir, 'board.json'), 'utf8'));
const rows = board.rows;
if (!Array.isArray(rows) || rows.length === 0) {
  console.error('differential: board.json has no rows');
  process.exit(1);
}

// data.js is `window.RADAR={...};` — evaluate it against a fake window.
const dataText = readFileSync(join(outDir, 'data.js'), 'utf8');
const windowObj = {};
new Function('window', dataText)(windowObj);
const DATA = windowObj.RADAR;
if (!DATA || !Array.isArray(DATA.rows)) {
  console.error('differential: data.js carries no RADAR rows');
  process.exit(1);
}
if (DATA.rows.length !== rows.length) {
  console.error(`differential: data.js has ${DATA.rows.length} rows, board.json has ${rows.length}`);
  process.exit(1);
}

const bySlug = new Map(rows.map((r) => [r.slug, r]));
let impliedMismatches = 0;
let farmMismatches = 0;
let dataMismatches = 0;
for (const dRow of DATA.rows) {
  const bRow = bySlug.get(dRow.slug);
  if (!bRow) { console.error(`differential: data.js row ${dRow.slug} missing from board.json`); dataMismatches++; continue; }
  if (dRow.implied_value_usd !== bRow.implied_value_usd) { console.error(`differential: data.js ${dRow.slug} implied ${dRow.implied_value_usd} != board ${bRow.implied_value_usd}`); dataMismatches++; }
  const v = MODEL.impliedValue(dRow, DATA.model);
  if (v.implied !== bRow.implied_value_usd) {
    if (impliedMismatches < 5) console.error(`differential: model.js ${dRow.slug} implied ${v.implied} != board ${bRow.implied_value_usd}`);
    impliedMismatches++;
  }
  const steps = MODEL.farmSteps(dRow);
  if (steps.length !== bRow.farm_steps.length || steps.some((s, i) => s !== bRow.farm_steps[i])) {
    if (farmMismatches < 5) console.error(`differential: model.js ${dRow.slug} farm steps differ from board.json`);
    farmMismatches++;
  }
}

console.log(`differential: ${rows.length} rows checked`);
console.log(`differential: implied-value mismatches (model.js vs board.json): ${impliedMismatches}`);
console.log(`differential: farm-step mismatches (model.js vs board.json): ${farmMismatches}`);
console.log(`differential: data.js vs board.json mismatches: ${dataMismatches}`);
if (impliedMismatches || farmMismatches || dataMismatches) process.exit(1);
console.log('differential: ALL ROWS MATCH');
