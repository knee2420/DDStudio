import type { Graph, GraphLink, GraphNode } from '../contract/types';

export interface GraphInput {
  nodes: readonly GraphNode[];
  links: readonly GraphLink[];
  current?: string | null;
  /** 지금 문서에서 몇 다리까지. 없으면 모두 */
  depth?: number | null;
}
export function buildGraph({ nodes, links, current = null, depth = null }: GraphInput): Graph {
  const known = new Map(nodes.map((node) => [node.id, node]));
  const neighbors = new Map<string, Set<string>>(nodes.map(({ id }) => [id, new Set()]));
  for (const { from, to } of links) {
    if (from === to || !known.has(from) || !known.has(to)) continue;
    neighbors.get(from)!.add(to);
    neighbors.get(to)!.add(from);
  }
  const start = current !== null && known.has(current) ? current : null;
  const shown = new Set<string>(depth === null ? known.keys() : start === null ? [] : [start]);
  if (depth !== null) {
    let edge = [...shown];
    for (let left = depth; left > 0; left -= 1) {
      edge = edge.flatMap((id) => [...neighbors.get(id)!]).filter((id) => !shown.has(id));
      edge.forEach((id) => shown.add(id));
    }
  }
  const kept: GraphLink[] = [];
  const near = new Map<string, Set<string>>();
  for (const id of shown) {
    const own = new Set([...neighbors.get(id)!].filter((other) => shown.has(other)));
    near.set(id, own);
    for (const other of own) if (!near.get(other)?.has(id)) kept.push({ from: id, to: other });
  }
  return { nodes: nodes.filter(({ id }) => shown.has(id)), links: kept, current: start, neighbors: near };
}
