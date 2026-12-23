// Fails when a screen says too much, clips its text, or is too faint to read. node scripts/check-words.mjs [sizes] [screens]
// Rules (DESIGN.md): resting screen <= 60 words, labels of 1-2 words are free; no sentence over 12 words; text contrast >= 4.5, large text >= 3.
import { EXTRA, launch, open, SCREENS, serve, SIZES } from './ui-kit.mjs';
const [sizes = SIZES.join(), only = [...SCREENS, ...EXTRA].join()] = process.argv.slice(2), levels = (process.env.LEVELS ?? '34').split(',').map(Number), errors = [], bad = [], table = [];
const { base, stop } = await serve(), b = await launch(), lab = await b.newPage();
const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
for (const level of levels) for (const size of sizes.split(',')) for (const s of only.split(',')) {
  const p = await open(b, base, s, size, { level, flat: process.env.REAL !== '1', errors }), at = `L${level} ${size} ${s}`;
  const found = await p.evaluate(() => {
    const top = document.querySelector('dialog[open]') ?? document.querySelector('.opening:not([hidden])') ?? document.querySelector('.card.on') ?? document.body, groups = new Map(), W = innerWidth, H = innerHeight, probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgba = c => { probe.clearRect(0, 0, 1, 1); probe.fillStyle = c; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data]; };
    const w = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      const t = n.data.trim(), el = n.parentElement; if (!t || el.closest('script,style,noscript,textarea,option,[inert],[hidden]') || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const r = document.createRange(); r.selectNodeContents(n); const full = r.getBoundingClientRect(), lh = parseFloat(getComputedStyle(el).lineHeight), fs = parseFloat(getComputedStyle(el).fontSize), trim = lh < fs * 1.1 ? (full.height - Math.min(full.height, fs * 0.95)) / 2 : 0, box = new DOMRect(full.x, full.y + trim, full.width, full.height - trim * 2); if (box.width < 1 || box.height < 1) continue;
      let scroll = false, clip = '', o = 1, off = false; for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e), q = e.getBoundingClientRect(); o *= Number(c.opacity); if (/auto|scroll/.test(c.overflowY + c.overflowX)) scroll = true; else if (!scroll && /hidden|clip/.test(c.overflow) && e !== document.body && e !== document.documentElement && (box.right > q.right + 1.5 || box.left < q.left - 1.5 || box.bottom > q.bottom + 3 || box.top < q.top - 3)) clip = `cut by .${e.className}`; }
      if (el.closest('.fuse')) { if (box.right > W || box.left < 0) continue; } // the rope slides past the edge on purpose
      if (scroll && (box.bottom > H || box.top < 0)) continue; if (!scroll && (box.right > W + 1 || box.left < -1 || box.bottom > H + 1 || box.top < -1)) clip = 'off screen';
      const block = el.closest('button,li,p,h1,h2,h3,dt,dd,summary,label,small,.now-pob') ?? el, dim = el.closest('[aria-hidden=true]'), cs = getComputedStyle(el), px = parseFloat(cs.fontSize);
      const g = groups.get(block) ?? { text: '', free: !!dim }; g.text += ` ${t}`; groups.set(block, g);
      (g.bits ??= []).push({ t, clip, disabled: !!el.closest(':disabled'), o, color: rgba(cs.color), big: px >= 24 || (px >= 18.6 && Number(cs.fontWeight) >= 700), box: [box.left, box.top, box.width, box.height] });
    }
    return { groups: [...groups.values()], wide: document.documentElement.scrollWidth > W + 1 };
  });
  let words = 0; const count = t => t.split(/\s+/).filter(x => /[\p{L}\p{N}]/u.test(x)).length;
  for (const g of found.groups) { const n = count(g.text); if (n > 2 && !g.free) words += n; for (const line of g.text.split(/[.!?]\s/)) if (count(line) > 12 && !g.free) bad.push(`${at}: ${count(line)} words in "${line.trim()}"`); for (const q of g.bits) if (q.clip) bad.push(`${at}: "${q.t}" ${q.clip}`); }
  if (SCREENS.includes(s) && words > 60) bad.push(`${at}: ${words} words at rest`); if (found.wide) bad.push(`${at}: page scrolls sideways`);
  // Contrast: photograph the page with its text invisible, then compare each text colour with what is really behind it.
  await p.addStyleTag({ content: '*,*::placeholder{color:transparent!important;text-shadow:none!important;transition:none!important;animation-play-state:paused!important}' }); await p.waitForTimeout(60);
  const png = (await p.screenshot({ scale: 'css' })).toString('base64'), bits = found.groups.flatMap(g => g.bits).filter(q => !q.disabled && q.box[1] + q.box[3] <= p.viewportSize().height);
  const back = await lab.evaluate(async ({ png, boxes }) => { const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob()), c = new OffscreenCanvas(i.width, i.height), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0); return boxes.map(([x, y, w, h]) => { x = Math.max(0, x | 0); y = Math.max(0, y | 0); w = Math.max(1, Math.min(i.width - x, w | 0)); h = Math.max(1, Math.min(i.height - y, h | 0)); const d = g.getImageData(x, y, w, h).data, all = []; for (let k = 0; k < d.length; k += 4 * Math.max(1, (d.length / 4 / 400) | 0)) all.push([d[k], d[k + 1], d[k + 2]]); return all; }); }, { png, boxes: bits.map(q => q.box) });
  let worst = 99;
  bits.forEach((q, i) => { const a = q.o * (q.color[3] / 255), rs = back[i].map(px => { const T = lum(q.color.slice(0, 3).map((v, k) => v * a + px[k] * (1 - a))), B = lum(px); return (Math.max(T, B) + 0.05) / (Math.min(T, B) + 0.05); }).sort((x, y) => x - y), r = rs[Math.floor(rs.length * 0.1)] ?? 99; if (r < worst) worst = r; if (r < (q.big ? 3 : 4.5)) bad.push(`${at}: contrast ${r.toFixed(1)} on "${q.t}"`); });
  table.push({ level, size, screen: s, words, 'lowest contrast': Number(worst.toFixed(1)) }); await p.context().close();
}
await b.close(); await stop(); console.table(table); for (const e of new Set(errors)) bad.push(`console: ${e}`);
if (bad.length) { console.log([...new Set(bad)].join('\n')); process.exitCode = 1; } else console.log('Words, text fit, contrast and console: all good.');
