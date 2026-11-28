// Take the entry's three screenshots from the built out/ served on localhost.
// Usage: node serve.ts (in another shell, serves out/ on :8080) then:
//   node scripts/screenshots.mjs [base-url] [out-screenshots-dir]
// Writes 1-board.jpg, 2-detail.jpg, 3-filtered.jpg at 1280x800 JPEG.
// Requires the Playwright Chromium already downloaded on this machine.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('/home/hatch/workspace/make-fun/training/household-budget-site/node_modules/playwright-core');

const base = process.argv[2] ?? 'http://localhost:8080/dashboard/index.html';
const dir = process.argv[3] ?? '/home/hatch/workspace/make-fun/training/token-radar-01/entry/screenshots';
mkdirSync(dir, { recursive: true });

const exe = '/home/hatch/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--force-device-scale-factor=1'] });

async function shot(name, url, quality) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  const buf = await page.screenshot({ type: 'jpeg', quality });
  writeFileSync(join(dir, name), buf);
  console.log(`${name}: ${buf.length} bytes (${(buf.length / 1024).toFixed(1)} KiB) quality ${quality}`);
  await page.close();
  return buf.length;
}

// Board view.
await shot('1-board.jpg', base, 100);
// Detail dialog open on rank 1.
await shot('2-detail.jpg', `${base}#p=steakhouse-financial`, 100);
// Filtered view: one category applied.
await shot('3-filtered.jpg', `${base}#category=Lending`, 100);

await browser.close();
console.log('done');
