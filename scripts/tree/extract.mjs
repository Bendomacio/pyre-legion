// Extracts the drawable part of the PoE2 1.0 passive tree from Path of Building's data into src/tree/tree.json.
//   node scripts/tree/extract.mjs <PoB checkout> [--verify pob_ref.json]
// Positions and arcs follow PoB's PassiveTree:ProcessNode / BuildConnector. --verify compares every node and arc with a dump
// of PoB's own calculation (scripts/tree/pob_oracle.lua) and writes a 20 + 20 sample for the unit tests.
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '../../src/tree/tree.json');
const [pob, ...rest] = process.argv.slice(2);
if (!pob) { console.error('usage: extract.mjs <PoB checkout> [--verify pob_ref.json]'); process.exit(2); }
const CLASS = 'Witch', ASC = 'Infernalist';
export const KIND = { small: 0, attribute: 1, notable: 2, keystone: 3, socket: 4, classStart: 5, ascStart: 6, ascSmall: 7, ascNotable: 8 };

const raw = JSON.parse(readFileSync(path.join(pob, 'src/TreeData/1_0/tree.json'), 'utf8'));
const { orbitRadii, orbitAnglesByOrbit } = raw.constants;
const all = Object.values(raw.nodes);
const r1 = v => Math.round(v * 10) / 10;

const pobPos = n => {
  const g = raw.groups[n.group - 1], a = orbitAnglesByOrbit[n.orbit][n.orbitIndex], r = orbitRadii[n.orbit];
  return { x: g.x + Math.sin(a) * r, y: g.y - Math.cos(a) * r };
};
/** Centre of the arc PoB draws for a connection, or null for a straight line. */
function pobArc(n1, n2, orbit) {
  const p1 = pobPos(n1), p2 = pobPos(n2), r = orbitRadii[Math.abs(orbit)];
  if (orbit !== 0 && r !== undefined) {
    const dx = p2.x - p1.x, dy = p2.y - p1.y, dist = Math.hypot(dx, dy);
    if (dist < r * 2) {
      const perp = Math.sqrt(r * r - dist * dist / 4) * (orbit > 0 ? 1 : -1);
      return { cx: p1.x + dx / 2 + perp * (dy / dist), cy: p1.y + dy / 2 - perp * (dx / dist), r };
    }
  } else if (orbit === 0 && n1.group === n2.group && n1.orbit === n2.orbit) {
    const g = raw.groups[n1.group - 1];
    return { cx: g.x, cy: g.y, r: orbitRadii[n1.orbit] };
  }
  return null;
}

// What a Witch can see: no artwork-only masteries, no other ascendancies, no nodes another ascendancy unlocks,
// no quest-reward or sinister sockets (they are not bought with passive points).
const visible = n => !n.isOnlyImage && !n.isQuestReward && !n.sinister && (!n.ascendancyName || n.ascendancyName === ASC) && !n.unlockConstraint?.ascendancy;
const kindOf = n => n.classesStart ? KIND.classStart : n.isAscendancyStart ? KIND.ascStart
  : n.ascendancyName ? (n.isNotable ? KIND.ascNotable : KIND.ascSmall)
  : n.isJewelSocket ? KIND.socket : n.isKeystone ? KIND.keystone : n.isNotable ? KIND.notable : n.isAttribute ? KIND.attribute : KIND.small;

const nodes = all.filter(visible).sort((a, b) => a.skill - b.skill);
const index = new Map(nodes.map((n, i) => [n.skill, i]));
const start = nodes.find(n => n.classesStart?.includes(CLASS)), ascStart = nodes.find(n => n.isAscendancyStart);
// The game shows the chosen ascendancy inside the ring of class starts; PoB's data parks it outside the tree. Bring it home, unscaled.
const home = raw.groups[ascStart.group - 1];
const shift = n => n.ascendancyName ? [-home.x, -home.y] : [0, 0];

const intern = () => { const list = [], map = new Map(); return { list, id: s => { if (!map.has(s)) { map.set(s, list.length); list.push(s); } return map.get(s); } }; };
const names = intern(), stats = intern();
const out = { source: 'PathOfBuilding-PoE2 TreeData/1_0', start: start.skill, ascStart: ascStart.skill, ascName: ASC,
  id: [], x: [], y: [], kind: [], name: [], stats: [], anoint: [], e: [], arc: [], names: names.list, statText: stats.list };
nodes.forEach((n, i) => {
  const over = !Array.isArray(n.options) && n.options?.[CLASS] || {};
  const p = pobPos(n), [sx, sy] = shift(n);
  let lines = over.stats ?? n.stats;
  if (n.isMultipleChoiceVariant) lines = ['Choose one:', ...n.options.flatMap(o => o.stats)];
  out.id.push(n.skill); out.x.push(r1(p.x + sx)); out.y.push(r1(p.y + sy)); out.kind.push(kindOf(n));
  out.name.push(names.id(n.classesStart ? n.classesStart.join(' / ') : over.name ?? n.name));
  out.stats.push(lines.flatMap(s => s.split(/\n|\\n/)).filter(Boolean).map(stats.id));
  if (n.recipe && !n.connections.length) out.anoint.push(i);
});
// Edges: e = [a, b, ...] node indices; arc = [edge number, centre x, centre y, ...] for curved ones. The arc is always the short way round.
const seen = new Set(), pobEdges = [];
for (const n of nodes) for (const c of n.connections) {
  const m = raw.nodes[c.id];
  if (!m || !index.has(c.id) || c.id === n.skill) continue;
  const cross = n.ascendancyName !== m.ascendancyName, st = n.classesStart || m.classesStart;
  if (cross && !(st && (n === start || m === start))) continue;
  const key = Math.min(n.skill, c.id) + ':' + Math.max(n.skill, c.id);
  if (!cross && !st) pobEdges.push({ a: n.skill, b: c.id, arc: pobArc(n, m, c.orbit) });
  if (seen.has(key)) continue;
  seen.add(key);
  const arc = cross ? null : pobArc(n, m, c.orbit), [sx, sy] = shift(n);
  if (arc) out.arc.push(out.e.length / 2, r1(arc.cx + sx), r1(arc.cy + sy));
  out.e.push(index.get(n.skill), index.get(c.id));
}
writeFileSync(OUT, JSON.stringify(out));
const count = k => out.kind.filter(v => v === k).length;
const summary = { nodes: nodes.length, edges: out.e.length / 2, arcs: out.arc.length / 3, pobEdges: pobEdges.length,
  kinds: Object.fromEntries(Object.entries(KIND).map(([k, v]) => [k, count(v)])), anoint: out.anoint.length };
console.log(summary, `tree.json ${(statSync(OUT).size / 1024).toFixed(0)} KB, gzip ${(gzipSync(readFileSync(OUT)).length / 1024).toFixed(0)} KB`);

const v = rest.indexOf('--verify');
if (v >= 0) {
  const ref = JSON.parse(readFileSync(rest[v + 1], 'utf8'));
  let bad = 0, worstNode = 0, worstArc = 0;
  const refNodes = new Map(ref.nodes.map(n => [n.id, n]));
  // 1. every node of the raw file, drawn or not
  if (refNodes.size !== all.length) { bad++; console.log('node count differs', refNodes.size, all.length); }
  for (const n of all) { const q = refNodes.get(n.skill), p = pobPos(n); worstNode = Math.max(worstNode, q ? Math.hypot(p.x - q.x, p.y - q.y) : Infinity); }
  // 2. PoB's drawn connectors, restricted to nodes we show
  const refEdges = ref.edges.filter(e => index.has(e.a) && index.has(e.b));
  if (refEdges.length !== pobEdges.length) { bad++; console.log('connection count differs', refEdges.length, pobEdges.length); }
  const mine = new Map(pobEdges.map(e => [e.a + ':' + e.b, e]));
  for (const e of refEdges) {
    const m = mine.get(e.a + ':' + e.b);
    if (!m || !!m.arc !== !!e.arc) { bad++; console.log('shape differs', e, m); continue; }
    if (e.arc) worstArc = Math.max(worstArc, Math.hypot(m.arc.cx - e.arc.cx, m.arc.cy - e.arc.cy), Math.abs(m.arc.r - orbitRadii[e.arc.orbit]));
  }
  // PoB draws arcs over 90 degrees as two halves, which is why it holds more connectors than connections
  const halves = ref.edges.filter(e => e.arc?.calls === 2).length;
  if (ref.edges.length + halves !== ref.connectors) { bad++; console.log('connector total differs'); }
  console.log({ pobNodes: refNodes.size, refEdges: refEdges.length, pobConnectors: ref.connectors, pobConnections: ref.edges.length, drawnInTwoHalves: halves, worstNode, worstArc, bad });
  const pick = (list, k) => Array.from({ length: k }, (_, i) => list[Math.floor((i + 0.5) * list.length / k)]);
  const visNodes = ref.nodes.filter(n => index.has(n.id) && !n.asc).sort((a, b) => a.id - b.id);
  const arcs = refEdges.filter(e => e.arc && !refNodes.get(e.a).asc).sort((a, b) => a.a - b.a || a.b - b.b);
  writeFileSync(path.join(HERE, 'pob_sample.json'), JSON.stringify({ ...summary,
    sampleNodes: pick(visNodes, 20).map(({ id, x, y }) => ({ id, x, y })),
    sampleArcs: pick(arcs, 20).map(e => ({ a: e.a, b: e.b, cx: e.arc.cx, cy: e.arc.cy, r: orbitRadii[e.arc.orbit], sweep: e.arc.sweep })) }, null, 1));
  if (bad || worstNode > 1e-3 || worstArc > 1e-3) process.exit(1);
}
