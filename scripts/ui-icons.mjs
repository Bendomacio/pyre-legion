// Contact sheet of every icon at 24, 48 and 96 px. usage: node scripts/ui-icons.mjs <out.png>
import { chromium } from 'playwright';
import { build } from 'vite';
const r = await build({ configFile: false, logLevel: 'error', build: { write: false, lib: { entry: 'src/ui/icons.ts', formats: ['iife'], name: 'I' } } });
const code = (Array.isArray(r) ? r[0] : r).output[0].code;
const b = await chromium.launch({ channel: 'msedge' });
const p = await b.newPage({ viewport: { width: 1600, height: 1100 } });
await p.setContent(`<style>body{margin:0;background:#1d1614;color:#ff8a2b;font:11px sans-serif;display:grid;grid-template-columns:repeat(10,1fr);gap:4px;padding:8px}
div{display:flex;align-items:flex-end;flex-wrap:wrap;gap:6px;padding:6px;background:#120d0c}span{width:100%;color:#8f867d}.c{fill:#fff1cf}.k{fill:#120d0c}svg{fill:currentColor}</style>`);
await p.addScriptTag({ content: code });
await p.evaluate(() => { for (const n of I.iconNames) { const d = document.createElement('div'); for (const s of [24, 44, 72]) { const i = I.icon(n); i.style.width = i.style.height = s + 'px'; d.append(i); } const t = document.createElement('span'); t.textContent = n; d.append(t); document.body.append(d); } });
await p.screenshot({ path: process.argv[2], fullPage: true });
await b.close();
