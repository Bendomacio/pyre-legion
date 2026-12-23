// Screenshots of every screen. node scripts/ui-shots.mjs <outDir> [sizes] [screens] ; env BASE, REAL=1 (3D), GPU=1, LEVEL
import { mkdir } from 'node:fs/promises';
import { EXTRA, launch, open, SCREENS, serve, SIZES } from './ui-kit.mjs';
const [out, sizes = SIZES.join(), only = [...SCREENS, ...EXTRA].join()] = process.argv.slice(2), errors = [];
await mkdir(out, { recursive: true }); const { base, stop } = await serve(), b = await launch();
for (const size of sizes.split(',')) for (const s of only.split(',')) { const p = await open(b, base, s, size, { level: Number(process.env.LEVEL ?? 34), flat: process.env.REAL !== '1', errors }); await p.screenshot({ path: `${out}/${size}-${s}.png` }); await p.context().close(); }
await b.close(); await stop(); console.log(errors.length ? [...new Set(errors)].join('\n') : 'no console errors');
