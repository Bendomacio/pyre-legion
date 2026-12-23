// Share picture: node scripts/og.mjs <folder with og.html> -> public/og.png
import { chromium } from 'playwright'; import { pathToFileURL } from 'node:url'; import { resolve } from 'node:path';
const b = await chromium.launch({ channel: 'msedge' }).catch(() => chromium.launch());
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.goto(pathToFileURL(resolve(process.argv[2], 'og.html')).href); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
await p.screenshot({ path: 'public/og.png' }); await b.close();
