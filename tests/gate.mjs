// Gate validation: reuses the entry's own boardIssue() from lib/model.ts and
// checks the rest of the gate's rows the scorer will check — dashboard source
// size, screenshot sizes and dimensions, dossier size, and that every board
// slug is in the snapshot. Run from the entry root:
//   node tests/gate.mjs [out-dir] [snapshot.json]
// Exit 0 when everything passes, 1 otherwise.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue } from '../lib/model.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..');
const outDir = process.argv[2] ?? join(root, 'out');
const snapshotPath = process.argv[3] ?? join(root, '..', 'kit', 'token-radar-01-kit', 'input', 'snapshot.json');

const snapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'));
const board = JSON.parse(readFileSync(join(outDir, 'board.json'), 'utf8'));
const rows = board.rows;
const failures = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(name);
};

// 1. Board shape + gate rows, via the entry's own validator.
const issue = boardIssue(rows, snapshot);
check('boardIssue() (rows, ranks, order, coverage, farm steps)', issue === null, issue ?? `${rows.length} rows, no issue`);

// 2. Every slug is a snapshot protocol (boardIssue checks coverage; this checks invention).
const known = new Set(snapshot.protocols.map((p) => p.slug));
const invented = rows.filter((r) => !known.has(r.slug));
check('all board slugs are snapshot protocols', invented.length === 0, invented.length ? invented.slice(0, 5).map((r) => r.slug).join(', ') : `${rows.length} rows, 0 invented`);

// 3. Implied values strictly non-increasing by rank and not all equal.
let ordered = true;
for (let i = 1; i < rows.length; i++) if (rows[i].implied_value_usd > rows[i - 1].implied_value_usd) ordered = false;
check('implied values non-increasing by rank', ordered);
check('implied values not all equal', rows[0].implied_value_usd !== rows[rows.length - 1].implied_value_usd, `$${rows[0].implied_value_usd} → $${rows[rows.length - 1].implied_value_usd}`);

// 4. Farm steps: 3–12 strings of 20–600 chars (also in boardIssue; count totals here).
let stepCount = 0;
let badSteps = 0;
for (const r of rows) for (const s of r.farm_steps) { stepCount++; if (s.trim().length < 20 || s.trim().length > 600) badSteps++; }
check('farm steps all 20–600 chars', badSteps === 0, `${stepCount} steps, ${badSteps} bad`);

// 5. Dashboard source total <= 64 KiB (dossier text cap is 65,536 bytes).
const dashDir = join(outDir, 'dashboard');
let dashBytes = 0;
let dashFiles = 0;
for (const name of readdirSync(dashDir)) {
  const st = statSync(join(dashDir, name));
  if (st.isFile()) { dashBytes += st.size; dashFiles++; }
}
check('dashboard source total <= 64 KiB', dashBytes <= 64 * 1024, `${dashFiles} files, ${dashBytes} bytes`);

// 6. Screenshots: 3–4 images, each <= 512 KiB, whole JPEG/PNG, long side <= 1440, short side >= 800.
function jpegSize(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let off = 2;
  while (off < buf.length - 9) {
    if (buf[off] !== 0xff) { off++; continue; }
    const marker = buf[off + 1];
    const len = (buf[off + 2] << 8) | buf[off + 3];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { width: (buf[off + 7] << 8) | buf[off + 8], height: (buf[off + 5] << 8) | buf[off + 6] };
    }
    off += 2 + len;
  }
  return null;
}
function pngSize(buf) {
  if (buf.length < 24 || buf.toString('ascii', 1, 4) !== 'PNG') return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}
const shotsDir = join(outDir, 'screenshots');
const shots = readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort();
check('screenshot count 3–4', shots.length >= 3 && shots.length <= 4, `${shots.length} images`);
for (const name of shots) {
  const buf = readFileSync(join(shotsDir, name));
  const dims = jpegSize(buf) ?? pngSize(buf);
  const long = dims ? Math.max(dims.width, dims.height) : 0;
  const short = dims ? Math.min(dims.width, dims.height) : 0;
  check(`screenshot ${name} <= 512 KiB, ${long}x${short} within 1440 / 800`, buf.length <= 524_288 && dims !== null && long <= 1440 && short >= 800, `${buf.length} bytes, ${dims ? `${dims.width}x${dims.height}` : 'unreadable'}`);
}

// 7. Dossier <= 1.5 MiB.
const dossierSize = statSync(join(outDir, 'dossier.json')).size;
check('dossier.json <= 1.5 MiB', dossierSize <= 1_572_864, `${dossierSize} bytes`);

// 8. board.json <= 8 MiB.
const boardSize = statSync(join(outDir, 'board.json')).size;
check('board.json <= 8 MiB', boardSize <= 8_388_608, `${boardSize} bytes`);

// 9. data.js rows agree with board.json ranks.
const dataText = readFileSync(join(outDir, 'data.js'), 'utf8');
const windowObj = {};
new Function('window', dataText)(windowObj);
const dataRows = windowObj.RADAR.rows;
let rankOk = true;
for (let i = 0; i < rows.length; i++) if (dataRows[i].rank !== rows[i].rank || dataRows[i].slug !== rows[i].slug) rankOk = false;
check('data.js rows match board.json order and ranks', rankOk, `${dataRows.length} rows`);

// 10. Dashboard asset paths: source references ../out/data.js, generated references ../data.js
const sourceHtml = readFileSync(join(root, 'dashboard', 'index.html'), 'utf8');
const genHtml = readFileSync(join(dashDir, 'index.html'), 'utf8');
check('dashboard source has ../out/data.js', sourceHtml.includes('src="../out/data.js"'), 'source HTML has correct generated path');
check('dashboard generated has ../data.js', genHtml.includes('src="../data.js"'), 'generated HTML has fixed path');

if (failures.length > 0) {
  console.error(`gate: ${failures.length} check(s) failed: ${failures.join(', ')}`);
  process.exit(1);
}
console.log('gate: ALL CHECKS PASS');
