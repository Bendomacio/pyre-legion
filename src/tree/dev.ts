/** Dev page only, never part of the build. ?level= ?swap (every offered swap on) ?bad (broken path) */
import { data } from '../data';
import { swapsOf, withSwaps } from '../ui/swaps';
import { createTree } from './index';
const q = new URLSearchParams(location.search), $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const d = structuredClone(q.has('swap') ? withSwaps(data, Object.fromEntries(swapsOf(data).map(s => [s.id, 1 as const]))) : data);
if (q.has('bad')) d.stages[0].treeOrder = [...d.stages[0].treeOrder.slice(3), 999999];
const tree = createTree() as any; (window as any).tree = tree;
const lv = $<HTMLInputElement>('lv'); lv.value = q.get('level') ?? '1';
const go = (animate: boolean): void => { $('ln').textContent = lv.value; tree.setLevel(+lv.value, animate); };
await tree.mount($('host'), d); go(!q.has('level')); (window as any).ready = true;
lv.oninput = () => go(true); $('pa').onclick = () => tree.focus('path'); $('al').onclick = () => tree.focus('all');
const st = $('st'); $<HTMLInputElement>('se').oninput = e => { const n = tree.search((e.target as HTMLInputElement).value); st.dataset.n = String(n); };
setInterval(() => { const x = tree.debug(); st.textContent = `${x.fps.toFixed(0)} fps, cpu ${x.cpuMs.toFixed(2)} ms, gpu ${x.gpuMs.toFixed(2)} ms, ${x.lit} lit ${st.dataset.n ? st.dataset.n + ' found' : ''}`; }, 300);
