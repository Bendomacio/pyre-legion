// Dev server for interface work. PYRE_DATA=<file> swaps in another build.json without touching the real one.
import { createServer } from 'vite';
import { readFile } from 'node:fs/promises';
const alt = process.env.PYRE_DATA;
const server = await createServer({
  configFile: 'vite.config.ts', server: { port: Number(process.env.PORT ?? 5203), strictPort: true, hmr: false, watch: { ignored: ['**/dist*/**'] } },
  plugins: alt ? [{ name: 'pyre-data', enforce: 'pre', async load(id) { if (id.replace(/\\/g, '/').split('?')[0].endsWith('/src/data/build.json')) return readFile(alt, 'utf8'); } }] : [],
});
await server.listen();
server.printUrls();
