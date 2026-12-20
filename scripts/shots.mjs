// Dev helper: screenshots of the running preview at iPhone size, plus the app
// icon rendered from assets/icon.svg. Usage: node scripts/shots.mjs [outDir]
import { mkdirSync, readFileSync } from 'node:fs';
import { webkit, devices } from '@playwright/test';

const out = process.argv[2] ?? 'test-results/shots';
mkdirSync(out, { recursive: true });
const browser = await webkit.launch();

const phone = await browser.newContext({ ...devices['iPhone 15'] });
const page = await phone.newPage();
await page.goto('http://127.0.0.1:4173/');
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/home.png` });

const iconCtx = await browser.newContext({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
const iconPage = await iconCtx.newPage();
const svg = readFileSync('assets/icon.svg', 'utf8');
await iconPage.setContent(`<html><body style="margin:0">${svg}</body></html>`);
await iconPage.screenshot({ path: 'assets/icon-1024.png', omitBackground: false });

await browser.close();
console.log('done');
