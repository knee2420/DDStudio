import { insertAt, moveTo } from './edit';
import { flatten, formatArrow, parseArrow, partsOf, readSequence } from './read';
import type { Decision, Item, Review, ReviewPort, SequenceNode, SequencePort, SequenceRequest } from './types';

export interface Change {
  /** 버전이 달라도 같은 줄이면 같다 */
  id: string;
  /** 뒤의 그림에서 이 줄의 id. 뺀 줄이면 null */
  rowId: string | null;
  kind: 'new' | 'changed' | 'moved' | 'removed';
  /** 달라진 것. 예) 이름, 메모 */
  what: string[];
  label: string;
  /** 앞 버전의 줄 */
  before: { text: string; label: string; note: string } | null;
  /** 수락한 것을 기억하는 표. 그 뒤에 또 고치면 표가 달라져 다시 정하게 된다 */
  mark: string;
}

export interface Comparison {
  changes: Change[];
  decide: (ids: readonly string[] | 'all', decision: Decision) => { ids: string[]; nodes: SequenceNode[] };
}

/** 두 버전을 견준다. 무엇이 다른지는 앱이 이어 준 것이 찾고, 여기서는 그림의 말로 옮긴다 */
export function compareVersions(before: SequenceNode[], after: SequenceNode[], compare: ReviewPort['compare']): Comparison | null {
  const [first, now] = [toOrigins(before), toOrigins(after)];
  // 세로줄의 이름만 바뀌었으면 화살표는 그대로다. 앞의 화살표도 새 이름으로 불러 놓고 견준다
  const renamed = renamedLanes(first.nodes, now.nodes);
  const old = renameEnds(first.nodes, new Map(renamed));
  const review: Review | null = compare(old, now.nodes);
  if (!review) return null;

  const [was, is] = [index(old), index(now.nodes)];
  const changes = review.changes.map(({ id, kind }): Change => {
    const [from, to] = [was.get(id), is.get(id)];
    const what = from && to ? differences(from, to) : [];
    const shown = kind === 'added' ? 'new' : kind === 'removed' ? 'removed' : kind === 'moved' && what.length === 0 ? 'moved' : 'changed';
    if (kind === 'moved') what.push('자리');
    return {
      id,
      rowId: to ? now.rowIds.get(id)! : null,
      kind: shown,
      what: what.length > 0 || !from || !to ? what : ['적는 모양'],
      label: labelOf((to ?? from)!),
      before: from ? { text: from.node.text, label: labelOf(from), note: from.node.note ?? '' } : null,
      mark: JSON.stringify([id, shown, to && [to.parent, to.node.text, to.node.note, to.node.isCompleted]]),
    };
  });
  return {
    changes,
    decide(ids, decision) {
      const { ids: decided, nodes } = review.decide(ids, decision);
      // 세로줄의 이름을 되돌렸으면 화살표도 옛 이름으로 부른다
      const back = renamedLanes(first.nodes, nodes);
      const undone = renamed.filter(([from]) => !back.some(([name]) => name === from));
      return { ids: decided, nodes: renameEnds(nodes, new Map(undone.map(([from, to]) => [to, from]))) };
    },
  };
}

/** 지금 그림을 이 모습으로 만든다. 남는 줄은 id를 지키고, 되살린 줄에는 원래 id를 적어 둔다. 한 번에 되돌아간다 */
export function rewrite(port: SequencePort, target: SequenceNode[]): void {
  const live = toOrigins(port.getRoots());
  const now = index(live.nodes);
  const kept = new Set<string>();
  const place = (nodes: SequenceNode[], parentId: string) => {
    let afterId: string | null = null;
    for (const node of nodes) {
      const gap = { parentId, afterId };
      let id = live.rowIds.get(node.id);
      if (id === undefined) {
        const { text, note, isCompleted } = node;
        [id] = port.apply([insertAt(gap, [{ text, ...(note && { note }), ...(isCompleted && { isCompleted }), versionOf: node.id }])]);
        if (!id) continue;
      } else {
        kept.add(id);
        port.apply([moveTo(gap, [id]), ...edits(id, now.get(node.id)!.node, node)]);
      }
      place(node.children, id);
      afterId = id;
    }
  };
  port.batch(() => {
    for (const part of target) {
      const id = live.rowIds.get(part.id);
      if (id === undefined) continue;
      kept.add(id);
      place(part.children, id);
    }
    // 남길 줄이 모두 빠져나온 뒤에 지운다
    port.apply([...live.rowIds.values()].filter((id) => !kept.has(id)).map((id) => ({ op: 'delete', id, recursively: true })));
  });
}

function edits(id: string, now: SequenceNode, next: SequenceNode): SequenceRequest[] {
  return [
    ...(now.text !== next.text ? [{ op: 'replace' as const, id, text: next.text }] : []),
    ...(now.note !== next.note ? [{ op: 'set_note' as const, id, note: next.note }] : []),
    ...(now.isCompleted !== next.isCompleted ? [{ op: next.isCompleted ? ('complete' as const) : ('uncomplete' as const), id }] : []),
  ];
}

/** 베끼거나 되살린 줄을 원래 id로 부르고, 견줄 칸만 남긴다 */
function toOrigins(roots: SequenceNode[]): { nodes: SequenceNode[]; rowIds: Map<string, string> } {
  const parts = partsOf(roots);
  const own = new Set(all(parts).flatMap((node) => (node.versionOf ? [] : [node.id])));
  const rowIds = new Map<string, string>();
  const convert = (node: SequenceNode): SequenceNode => {
    // 같은 줄에서 나온 것이 둘이면 하나만 그 줄로 본다
    const id = node.versionOf && !own.has(node.versionOf) && !rowIds.has(node.versionOf) ? node.versionOf : node.id;
    rowIds.set(id, node.id);
    return { id, text: node.text, ...(node.note && { note: node.note }), ...(node.isCompleted && { isCompleted: true }), children: node.children.map(convert) };
  };
  return { nodes: parts.map(convert), rowIds };
}

const all = (nodes: SequenceNode[]): SequenceNode[] => nodes.flatMap((node) => [node, ...all(node.children)]);

interface Place {
  node: SequenceNode;
  parent: string;
  /** 그림에 나오는 줄이면 */
  item?: Item;
  isLane: boolean;
}

function index(nodes: SequenceNode[]): Map<string, Place> {
  const sequence = readSequence(nodes);
  const items = new Map(flatten(sequence?.items ?? []).map((item) => [item.id, item]));
  const places = new Map<string, Place>();
  const visit = (list: SequenceNode[], parent: string) => {
    for (const node of list) {
      places.set(node.id, { node, parent, item: items.get(node.id), isLane: parent === sequence?.lanesId });
      visit(node.children, node.id);
    }
  };
  visit(nodes, '');
  return places;
}

const labelOf = ({ node, item, isLane }: Place): string => (isLane ? `세로줄 「${node.text}」` : (item?.label ?? node.text) || '이름 없음');

function differences({ node: from, item: before }: Place, { node: to, item: after }: Place): string[] {
  const what: string[] = [];
  if (before && after) {
    if (before.kind !== after.kind) what.push('종류');
    if (before.label !== after.label) what.push('이름');
    if (before.kind === 'arrow' && after.kind === 'arrow') {
      if (before.from !== after.from || before.to !== after.to) what.push('방향');
      if (before.name !== after.name) what.push('contract');
    }
  } else if (from.text !== to.text) what.push('이름');
  if (from.isCompleted !== to.isCompleted) what.push('빼고 보기');
  if (from.note !== to.note) what.push('메모');
  return what;
}

/** 이름이 바뀐 세로줄의 [옛 이름, 새 이름] */
function renamedLanes(before: SequenceNode[], after: SequenceNode[]): [string, string][] {
  const names = new Map(before[0]?.children.map((node) => [node.id, node.text.trim()]));
  return (after[0]?.children ?? []).flatMap((node): [string, string][] => {
    const [old, now] = [names.get(node.id), node.text.trim()];
    return old !== undefined && old !== now ? [[old, now]] : [];
  });
}

function renameEnds(nodes: SequenceNode[], names: ReadonlyMap<string, string>): SequenceNode[] {
  if (names.size === 0) return nodes;
  const rename = (node: SequenceNode): SequenceNode => {
    const arrow = parseArrow(node.text);
    const isUsed = arrow && (names.has(arrow.from) || names.has(arrow.to));
    const text = isUsed ? formatArrow({ ...arrow, from: names.get(arrow.from) ?? arrow.from, to: names.get(arrow.to) ?? arrow.to }) : node.text;
    return { ...node, text, children: node.children.map(rename) };
  };
  return nodes.map((part, i) => (i === 0 ? part : rename(part)));
}
