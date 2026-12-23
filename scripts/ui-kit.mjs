// Shared by the screenshot and checking scripts: opens any screen of the guide in Edge, in a known state.
import { chromium } from 'playwright';
export const SCREENS = ['opening', 'ascent', 'arena', 'tree', 'armoury', 'judge', 'companion'], EXTRA = ['moment', 'card', 'cjudge', 'bonuses', 'settings', 'help', 'take'];
export const SIZES = ['400x850', '700x900', '1920x1080', '2560x1440', '3440x1440'];
const ITEM = 'Item Class: Rings\r\nRarity: Rare\r\nDoom Loop\r\nRuby Ring\r\n--------\r\nRequires: Level 28\r\n--------\r\nItem Level: 45\r\n--------\r\n+24% to Fire Resistance (implicit)\r\n--------\r\n+72 to maximum Life\r\n21(20-25)% increased Fire Damage\r\n+31% to Cold Resistance\r\n+14 to Dexterity\r\n9% increased Rarity of Items found\r\n--------\r\nCorrupted\r\n';
export const launch = (gpu = process.env.GPU === '1') => chromium.launch({ channel: 'msedge', args: gpu ? ['--use-angle=d3d11', '--ignore-gpu-blocklist'] : [] });
/** Uses a server that is already up, or starts one and returns how to stop it. */
export async function serve() {
  const base = process.env.BASE ?? 'http://localhost:5203/';
  try { await fetch(base); return { base, stop: async () => {} }; } catch { if (process.env.BASE) throw new Error(`Nothing answers at ${base}`); }
  const { createServer } = await import('vite'), s = await createServer({ server: { port: 5203, strictPort: true }, logLevel: 'error' }); await s.listen(); return { base, stop: () => s.close() };
}
export async function open(b, base, s, size, { level = 34, flat = true, wait, errors = [] } = {}) {
  const [width, height] = size.split('x').map(Number), touch = width < 900, c = await b.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 }), p = await c.newPage();
  p.on('console', m => { if (m.type() === 'error') errors.push(`${size} ${s}: ${m.text()}`); }); p.on('pageerror', e => errors.push(`${size} ${s}: ${e.message}`));
  const saved = { level, seen: s !== 'opening', companion: /^c(ompanion|judge)$/.test(s), station: { arena: 'arena', tree: 'tree', armoury: 'armoury', judge: 'armoury' }[s] ?? 'ascent', bonus: {}, muted: true };
  await c.addInitScript(v => { try { if (!sessionStorage.x) { sessionStorage.x = 1; localStorage.setItem('pyre.save', JSON.stringify(v)); } } catch { /* file:// */ } }, saved);
  await p.goto(base + (flat ? '?flat' : '')); await p.waitForSelector(s === 'opening' ? '.opening' : 'html:not(.opening-on)');
  if (!flat && !/^c(ompanion|judge)$/.test(s)) await p.waitForSelector('#world.up', { timeout: 45000 }).catch(() => errors.push(`${size} ${s}: 3D world did not arrive`)); await p.waitForTimeout(wait ?? (flat ? 900 : 3500));
  if (s === 'moment') { await p.keyboard.type('41'); await p.waitForTimeout(900); }
  if (s === 'card') { if (touch) await p.tap('.slot >> nth=1'); else await p.hover('.slot >> nth=1'); await p.waitForTimeout(400); }
  if (s === 'arena') { await p.keyboard.press('KeyQ'); await p.waitForTimeout(2500); }
  if (/judge/.test(s)) { await p.evaluate(t => { const d = new DataTransfer(); d.setData('text/plain', t); dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, ITEM); await p.waitForTimeout(600); }
  if (s === 'bonuses') await p.keyboard.press('b'); if (s === 'settings') await p.keyboard.press('o'); if (s === 'help') await p.keyboard.press('?'); if (s === 'take') await p.evaluate(() => document.querySelector('[aria-label="Take it with you"]').click());
  await p.waitForTimeout(350); return p;
}
