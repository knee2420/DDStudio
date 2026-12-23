import type { OutlineChangeTag, OutlineDiffResult, OutlineDoc, OutlineNode, OutlineNodeDiff } from './types';

interface IndexedNode {
  node: OutlineNode;
  parentId: string | null;
  index: number;
  tags: string[];
}

function extractTags(text: string): string[] {
  const found = text.match(/#[0-9A-Za-z가-힣/_-]+/g);
  return found ? Array.from(new Set(found)).sort() : [];
}

function indexOutline(nodes: OutlineNode[], parentId: string | null = null, out = new Map<string, IndexedNode>()): Map<string, IndexedNode> {
  nodes.forEach((node, index) => {
    out.set(node.id, { node, parentId, index, tags: extractTags(node.text) });
    if (node.children?.length) {
      indexOutline(node.children, node.id, out);
    }
  });
  return out;
}

/**
 * 12자 고유 노드 ID를 기준으로 .outline 트리의 내용 수정·부모 이동·순서 이동·완료 토글·타입·태그 변화를 추적한다.
 */
export function diffOutlineDocs(before: OutlineDoc, after: OutlineDoc): OutlineDiffResult {
  const oldMap = indexOutline(before.rootNodes);
  const newMap = indexOutline(after.rootNodes);
  const entries: OutlineNodeDiff[] = [];
  const stats = { added: 0, removed: 0, modified: 0, moved: 0 };

  for (const [id, oldInfo] of oldMap) {
    const newInfo = newMap.get(id);
    if (!newInfo) {
      stats.removed++;
      entries.push({
        nodeId: id,
        changes: ['removed'],
        oldText: oldInfo.node.text,
        oldParentId: oldInfo.parentId,
        oldIndex: oldInfo.index,
      });
      continue;
    }

    const changes: OutlineChangeTag[] = [];
    if (oldInfo.node.text !== newInfo.node.text) changes.push('text_changed');
    if (oldInfo.parentId !== newInfo.parentId) changes.push('reparented');
    else if (oldInfo.index !== newInfo.index) changes.push('moved');
    if (Boolean(oldInfo.node.isCompleted) !== Boolean(newInfo.node.isCompleted)) changes.push('completed_toggled');
    if ((oldInfo.node.nodeType ?? 'bullet') !== (newInfo.node.nodeType ?? 'bullet')) changes.push('type_changed');

    const addedTags = newInfo.tags.filter((t) => !oldInfo.tags.includes(t));
    const removedTags = oldInfo.tags.filter((t) => !newInfo.tags.includes(t));
    if (addedTags.length > 0 || removedTags.length > 0) changes.push('tags_changed');

    if (changes.length > 0) {
      if (changes.includes('moved') || changes.includes('reparented')) stats.moved++;
      if (changes.some((c) => c !== 'moved' && c !== 'reparented')) stats.modified++;
      entries.push({
        nodeId: id,
        changes,
        oldText: oldInfo.node.text,
        newText: newInfo.node.text,
        oldParentId: oldInfo.parentId,
        newParentId: newInfo.parentId,
        oldIndex: oldInfo.index,
        newIndex: newInfo.index,
        oldCompleted: oldInfo.node.isCompleted,
        newCompleted: newInfo.node.isCompleted,
        addedTags: addedTags.length > 0 ? addedTags : undefined,
        removedTags: removedTags.length > 0 ? removedTags : undefined,
      });
    }
  }

  for (const [id, newInfo] of newMap) {
    if (!oldMap.has(id)) {
      stats.added++;
      entries.push({
        nodeId: id,
        changes: ['added'],
        newText: newInfo.node.text,
        newParentId: newInfo.parentId,
        newIndex: newInfo.index,
      });
    }
  }

  return { kind: 'outline', entries, stats };
}
