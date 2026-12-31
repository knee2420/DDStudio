import {
  findNode,
  flattenTree,
  getTopmostNodeIds,
  toOutlineText,
  type NodeId,
  type OutlineEditorStore,
  type OutlineModel,
  type OutlineNode,
} from 'editor-outline';
import { quoteAt } from '../../common/anchors';
import type { BlockPicker, PickedRun } from '../editorPane';

function collectAllNodes(nodes: readonly OutlineNode[], out: OutlineNode[] = []): OutlineNode[] {
  for (const node of nodes) {
    out.push(node);
    if (node.children.length > 0) collectAllNodes(node.children, out);
  }
  return out;
}

function previewOfNodes(roots: readonly OutlineNode[], groupIds: readonly NodeId[], topmost: readonly OutlineNode[]): string {
  const fromTopmost = topmost.map((node) => node.text.trim() || node.note?.trim() || node.file?.target || '').filter(Boolean);
  if (fromTopmost.length > 0) return fromTopmost.join(' ');
  const fromGroup = groupIds
    .map((id) => findNode([...roots], id))
    .filter((node): node is OutlineNode => node !== null)
    .map((node) => node.text.trim() || node.note?.trim() || node.file?.target || '')
    .filter(Boolean);
  return fromGroup.length > 0 ? fromGroup.join(' ') : '빈 불릿';
}

function anchorOfRun(roots: readonly OutlineNode[], topmost: readonly OutlineNode[]): PickedRun['anchor'] {
  if (topmost.length === 1) return { kind: 'node', nodeId: topmost[0]!.id, range: null };
  const allNodes = collectAllNodes(roots);
  const firstId = topmost[0]!.id;
  const lastNodes = collectAllNodes([topmost[topmost.length - 1]!]);
  const lastId = lastNodes[lastNodes.length - 1]!.id;
  let cursor = 0;
  let start = -1;
  let end = -1;
  for (let i = 0; i < allNodes.length; i += 1) {
    const node = allNodes[i]!;
    if (node.id === firstId && start < 0) start = cursor;
    cursor += node.text.length;
    if (node.id === lastId) end = cursor;
    if (i + 1 < allNodes.length) cursor += 1;
  }
  if (start < 0 || end <= start) return { kind: 'node', nodeId: firstId, range: null };
  const linear = allNodes.map((node) => node.text).join('\n');
  return linear.slice(start, end) ? quoteAt(linear, { start, end }) : { kind: 'node', nodeId: firstId, range: null };
}

function groupRuns(roots: OutlineNode[], activeRootId: NodeId | null, ids: readonly NodeId[]): NodeId[][] {
  const rows = flattenTree(roots, activeRootId);
  const indexById = new Map(rows.map((row, index) => [row.id, index]));
  const inView: Array<{ id: NodeId; index: number }> = [];
  const offView: NodeId[] = [];
  const seen = new Set<NodeId>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const index = indexById.get(id);
    if (index !== undefined) inView.push({ id, index });
    else if (findNode(roots, id)) offView.push(id);
  }
  inView.sort((a, b) => a.index - b.index);
  const groups: NodeId[][] = [];
  for (let i = 0; i < inView.length; i += 1) {
    const current = inView[i]!;
    const prev = inView[i - 1];
    if (!prev || current.index !== prev.index + 1) groups.push([current.id]);
    else groups[groups.length - 1]!.push(current.id);
  }
  for (const id of offView) groups.push([id]);
  return groups;
}

export function readOutlineRuns(store: OutlineEditorStore, ids: readonly NodeId[]): readonly PickedRun[] {
  const { getRoots, activeRootId } = store.getState();
  const roots = getRoots();
  return groupRuns(roots, activeRootId, ids).flatMap((groupIds): PickedRun[] => {
    const topmostIds = getTopmostNodeIds(roots, groupIds);
    const topmost = topmostIds.map((id) => findNode(roots, id)).filter((node): node is OutlineNode => node !== null);
    if (topmost.length === 0) return [];
    return [{
      ids: groupIds,
      markdown: toOutlineText(topmost),
      text: previewOfNodes(roots, groupIds, topmost),
      nth: 1,
      anchor: anchorOfRun(roots, topmost),
    }];
  });
}

/** 아웃라인 편집기의 불릿 선택을 공용 `BlockPicker` 계약에 맞춘다 */
export function createOutlineBlockPicker(
  outline: OutlineModel,
  store: OutlineEditorStore,
  onDocumentChange: (listener: () => void) => () => void,
): BlockPicker {
  const picked = (): readonly string[] => {
    const { selectedNodeIds, getRoots, activeRootId } = store.getState();
    if (selectedNodeIds.length === 0) return [];
    const wanted = new Set(selectedNodeIds);
    const ordered = flattenTree(getRoots(), activeRootId).filter((row) => wanted.has(row.id)).map((row) => row.id);
    if (ordered.length > 0) return ordered;
    const roots = getRoots();
    return selectedNodeIds.filter((id) => findNode(roots, id) !== null);
  };

  return {
    picked,
    read: (ids) => readOutlineRuns(store, ids),
    watch: (listener) => {
      const stopStore = store.subscribe((next, prev) => {
        if (next.selectedNodeIds !== prev.selectedNodeIds || next.activeRootId !== prev.activeRootId) listener();
      });
      const stopDoc = onDocumentChange(() => {
        if (store.getState().selectedNodeIds.length > 0) listener();
      });
      const stopOutline = outline.subscribe(() => {
        if (store.getState().selectedNodeIds.length > 0) listener();
      });
      return () => {
        stopStore();
        stopDoc();
        stopOutline();
      };
    },
    clear: () => store.getState().clearSelection(),
  };
}
