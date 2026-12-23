/**
 * 트리 데이터를 칸반 보드(Column-Card) 2차원 뷰모델로 변환하는 프로젝션
 *
 * 매핑 규칙:
 * 1. 현재 줌인된 노드(또는 루트)의 1단계 직계 자식 노드들을 '컬럼(Column)'으로 취급합니다.
 * 2. 각 컬럼 노드의 직계 자식 노드들을 해당 컬럼의 '카드(Card)'로 취급합니다.
 */

import type { NodeId, OutlineNode } from './types';
import { findNode } from './find';

export interface BoardColumn {
  id: NodeId;
  columnNode: OutlineNode;
  cards: OutlineNode[];
}

export interface BoardViewModel {
  /** 줌인한 불릿. 맨 위면 null */
  contextNode: OutlineNode | null;
  columns: BoardColumn[];
}

export function toBoardViewModel(
  rootNodes: OutlineNode[],
  zoomedId?: NodeId | null,
  options?: { hideCompletedCards?: boolean }
): BoardViewModel {
  let contextNode: OutlineNode | null = null;
  let columnSourceNodes: OutlineNode[] = rootNodes;

  if (zoomedId) {
    contextNode = findNode(rootNodes, zoomedId);
    if (contextNode) {
      columnSourceNodes = contextNode.children;
    }
  }

  const hideCompletedCards = options?.hideCompletedCards ?? false;

  const columns: BoardColumn[] = columnSourceNodes.map((colNode) => {
    const cards = hideCompletedCards
      ? colNode.children.filter((card) => !card.isCompleted || card.nodeType === 'choice')
      : colNode.children;

    return {
      id: colNode.id,
      columnNode: colNode,
      cards,
    };
  });

  return {
    contextNode,
    columns,
  };
}
