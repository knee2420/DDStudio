/** 가상화 및 선형 불릿 뷰용 평탄화(Flatten) 프로젝션 */

import type { FlattenedNode, NodeId, OutlineNode } from './types';
import { findNode } from './find';
import { getPath } from './path';

/**
 * 트리를 1차원 평탄화(Flatten) 배열로 변환하여 불릿 렌더러에 공급
 * - 줌인된 노드가 있으면 해당 노드의 children만 전개
 * - hideCompleted 옵션 시 완료된 노드 및 그 하위 필터링 지원
 */
export function flattenTree(
  rootNodes: OutlineNode[],
  zoomedId?: NodeId | null,
  options?: { hideCompleted?: boolean }
): FlattenedNode[] {
  let displayNodes = rootNodes;
  let basePath: NodeId[] = [];
  let baseAncestorCompleted = false;

  if (zoomedId) {
    const target = findNode(rootNodes, zoomedId);
    if (target) {
      displayNodes = target.children;
      const pathNodes = getPath(rootNodes, zoomedId);
      basePath = pathNodes.map((n) => n.id);
      baseAncestorCompleted = pathNodes.some((n) => n.isCompleted === true && n.nodeType !== 'choice');
    }
  }

  const result: FlattenedNode[] = [];
  const hideCompleted = options?.hideCompleted ?? false;

  function traverse(
    nodes: OutlineNode[],
    depth: number,
    parentId: NodeId | null,
    currentPath: NodeId[],
    ancestorCompleted: boolean
  ) {
    for (const node of nodes) {
      // 고른 "선택" 불릿은 끝난 것이 아니다: 숨기거나 하위를 흐리지 않는다.
      const isSelfCompleted = node.isCompleted === true && node.nodeType !== 'choice';
      if (hideCompleted && (isSelfCompleted || ancestorCompleted)) {
        continue;
      }

      const nodePath = [...currentPath, node.id];
      const hasChildren = node.children.length > 0;
      const isFolded = !!node.isFolded;

      result.push({
        id: node.id,
        node,
        depth,
        parentId,
        hasChildren,
        isFolded,
        path: nodePath,
        isAncestorCompleted: ancestorCompleted,
      });

      // 접혀있지 않은 자식 노드만 전개
      if (hasChildren && !isFolded) {
        traverse(
          node.children,
          depth + 1,
          node.id,
          nodePath,
          ancestorCompleted || isSelfCompleted
        );
      }
    }
  }

  traverse(displayNodes, 0, zoomedId || null, basePath, baseAncestorCompleted);
  return result;
}
