/** The passive tree as typed arrays, decoded from tree.json (made by scripts/tree/extract.mjs). Pure data: no DOM, no WebGL. */
export const Kind = { Small: 0, Attribute: 1, Notable: 2, Keystone: 3, Socket: 4, ClassStart: 5, AscStart: 6, AscSmall: 7, AscNotable: 8 } as const;
export interface RawTree {
  source: string; start: number; ascStart: number; ascName: string;
  id: number[]; x: number[]; y: number[]; kind: number[]; name: number[]; stats: number[][]; anoint: number[];
  e: number[]; arc: number[]; names: string[]; statText: string[];
}
/** a, b are node indices. Curved edges carry their circle; the drawn arc is always the short way round. */
export interface Edge { a: number; b: number; len: number; arc: { cx: number; cy: number; r: number; a0: number; sweep: number } | null; }
export interface Link { to: number; edge: number; }
export interface Tree {
  count: number; id: Int32Array; x: Float32Array; y: Float32Array; kind: Uint8Array;
  name(i: number): string; stats(i: number): string[]; anoint: Set<number>;
  edges: Edge[]; links: Link[][]; index: Map<number, number>; start: number; ascStart: number; ascName: string;
}
export const isAsc = (k: number): boolean => k >= Kind.AscStart;
export const isNamed = (k: number): boolean => k === Kind.Notable || k === Kind.Keystone || k === Kind.AscNotable;

export function decode(raw: RawTree): Tree {
  const count = raw.id.length, index = new Map(raw.id.map((id, i) => [id, i]));
  const arcs = new Map<number, [number, number]>();
  for (let i = 0; i < raw.arc.length; i += 3) arcs.set(raw.arc[i], [raw.arc[i + 1], raw.arc[i + 2]]);
  const edges: Edge[] = [], links: Link[][] = Array.from({ length: count }, () => []);
  for (let i = 0; i < raw.e.length; i += 2) {
    const a = raw.e[i], b = raw.e[i + 1], c = arcs.get(i / 2);
    const ax = raw.x[a], ay = raw.y[a], bx = raw.x[b], by = raw.y[b];
    let arc: Edge['arc'] = null, len = Math.hypot(bx - ax, by - ay);
    if (c) {
      const a0 = Math.atan2(ay - c[1], ax - c[0]);
      let sweep = Math.atan2(by - c[1], bx - c[0]) - a0;
      if (sweep > Math.PI) sweep -= 2 * Math.PI; else if (sweep < -Math.PI) sweep += 2 * Math.PI;
      const r = (Math.hypot(ax - c[0], ay - c[1]) + Math.hypot(bx - c[0], by - c[1])) / 2;
      arc = { cx: c[0], cy: c[1], r, a0, sweep }; len = r * Math.abs(sweep);
    }
    links[a].push({ to: b, edge: edges.length }); links[b].push({ to: a, edge: edges.length });
    edges.push({ a, b, len, arc });
  }
  return {
    count, id: Int32Array.from(raw.id), x: Float32Array.from(raw.x), y: Float32Array.from(raw.y), kind: Uint8Array.from(raw.kind),
    name: i => raw.names[raw.name[i]], stats: i => raw.stats[i].map(s => raw.statText[s]), anoint: new Set(raw.anoint),
    edges, links, index, start: index.get(raw.start)!, ascStart: index.get(raw.ascStart)!, ascName: raw.ascName,
  };
}

/** Point on an edge, t = 0 at node a. */
export function edgePoint(t: Tree, e: Edge, u: number): [number, number] {
  if (!e.arc) return [t.x[e.a] + (t.x[e.b] - t.x[e.a]) * u, t.y[e.a] + (t.y[e.b] - t.y[e.a]) * u];
  const an = e.arc.a0 + e.arc.sweep * u;
  return [e.arc.cx + Math.cos(an) * e.arc.r, e.arc.cy + Math.sin(an) * e.arc.r];
}

/** Shortest route (fewest points) from any node in `from` to `goal`; the result excludes the starting node. Null if unreachable. */
export function route(t: Tree, from: Iterable<number>, goal: number): number[] | null {
  const prev = new Map<number, number>(), queue: number[] = [];
  for (const s of from) { prev.set(s, -1); queue.push(s); }
  if (prev.has(goal)) return [];
  for (let h = 0; h < queue.length; h++) for (const { to } of t.links[queue[h]]) {
    if (prev.has(to) || t.kind[to] === Kind.ClassStart || isAsc(t.kind[to]) !== isAsc(t.kind[goal])) continue;
    prev.set(to, queue[h]);
    if (to === goal) { const out: number[] = []; for (let n = to; prev.get(n)! >= 0; n = prev.get(n)!) out.unshift(n); return out; }
    queue.push(to);
  }
  return null;
}
