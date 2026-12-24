export interface OutlineNode {
  id: string;
  text: string;
  children?: OutlineNode[];
  nodeType?: string;
  isCompleted?: boolean;
  [field: string]: unknown;
}

export interface OutlineDoc {
  title?: string;
  rootNodes: OutlineNode[];
  [field: string]: unknown;
}

export interface Placed {
  node: OutlineNode;
  /** 맨 위면 null */
  parent: string | null;
}

export interface Side {
  nodes: Map<string, Placed>;
  children: Map<string | null, string[]>;
}

export const isOutline = (value: unknown): value is OutlineDoc => typeof value === 'object' && value !== null && Array.isArray((value as OutlineDoc).rootNodes);

/** 번호가 겹치거나 모양이 다르면 null */
export function indexOutline(doc: OutlineDoc): Side | null {
  const side: Side = { nodes: new Map(), children: new Map() };
  const visit = (nodes: OutlineNode[], parent: string | null): boolean => {
    side.children.set(parent, nodes.map((node) => node.id));
    return nodes.every((node) => {
      if (typeof node?.id !== 'string' || typeof node.text !== 'string' || side.nodes.has(node.id)) return false;
      side.nodes.set(node.id, { node, parent });
      return visit(node.children ?? [], node.id);
    });
  };
  return visit(doc.rootNodes, null) ? side : null;
}
