/** 트리 노드 탐색 및 인접 관계 조회 (Query) */

import type { FlattenedNode, NodeId, OutlineNode } from './types';

/** 트리 전체에서 특정 ID의 노드를 재귀 탐색 */
export function findNode(nodes: OutlineNode[], targetId: NodeId): OutlineNode | null {
  for (const node of nodes) {
    if (node.id === targetId) return node;
    const found = findNode(node.children, targetId);
    if (found) return found;
  }
  return null;
}

/** 위/아래 방향키 이동 시 다음 타깃 노드 ID 계산 */
export function getNextFocusId(
  flattened: FlattenedNode[],
  currentId: NodeId,
  direction: 'up' | 'down'
): NodeId | null {
  const currentIndex = flattened.findIndex((item) => item.id === currentId);
  if (currentIndex === -1) return null;

  if (direction === 'up') {
    return currentIndex > 0 ? flattened[currentIndex - 1].id : null;
  } else {
    return currentIndex < flattened.length - 1
      ? flattened[currentIndex + 1].id
      : null;
  }
}
