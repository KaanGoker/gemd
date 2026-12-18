// @ts-check
// The link graph of a vault: nodes, edges, the local graph around one note, and without orphans.
import { titleOf } from './navigate.mjs';
import { resolve } from './vault.mjs';

const reindex = (g, keep) => {
  const map = new Map(),
    nodes = [];
  g.nodes.forEach((n, i) => {
    if (keep(n, i)) {
      map.set(i, nodes.length);
      nodes.push(n);
    }
  });
  return {
    nodes,
    edges: g.edges.filter(([a, b]) => map.has(a) && map.has(b)).map(([a, b]) => [map.get(a), map.get(b)]),
  };
};

// The link graph of a vault: one node per note, one edge per pair of notes joined by a resolved link
// (either direction, once); `degree` is the number of notes a note is joined to. files: [{path, links: [link text]}].
/**
 * @param {any} files
 * @param {import("./vault.mjs").VaultIndex} ix
 * @returns {{ nodes: { id: any; title: any; degree: number; }[]; edges: any[][]; }}
 */
export function buildGraph(files, ix) {
  const nodes = [],
    at = new Map();
  for (const f of files)
    if (/\.md$/i.test(f.path) && !at.has(f.path)) {
      at.set(f.path, nodes.length);
      nodes.push({ id: f.path, title: titleOf(f.path), degree: 0 });
    }
  const seen = new Set(),
    edges = [];
  for (const f of files) {
    const a = at.get(f.path);
    if (a == null) continue;
    for (const l of f.links) {
      const t = resolve(ix, l, f.path),
        b = t == null ? null : at.get(t);
      if (b == null || b === a) continue;
      const key = a < b ? a * 1e7 + b : b * 1e7 + a;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push([a, b]);
      nodes[a].degree++;
      nodes[b].degree++;
    }
  }
  return { nodes, edges };
}

/**
 * @param {Graph} g
 * @returns {{ nodes: any[]; edges: any; }}
 */
export const withoutOrphans = g => reindex(g, n => n.degree > 0);

// The note and the notes within `depth` links of it, in either direction. Empty when the note is not in the graph.
/**
 * @param {Graph} g
 * @param {any} id
 * @param {number} [depth=2]
 * @returns {{ nodes: any[]; edges: any; }}
 */
export function localGraph(g, id, depth = 2) {
  const start = g.nodes.findIndex(n => n.id === id);
  if (start < 0) return { nodes: [], edges: [] };
  const adj = g.nodes.map(() => []);
  for (const [a, b] of g.edges) {
    adj[a].push(b);
    adj[b].push(a);
  }
  const dist = new Map([[start, 0]]);
  for (let q = [start]; q.length;) {
    const i = q.shift();
    if (dist.get(i) >= depth) continue;
    for (const j of adj[i])
      if (!dist.has(j)) {
        dist.set(j, dist.get(i) + 1);
        q.push(j);
      }
  }
  return reindex(g, (n, i) => dist.has(i));
}
