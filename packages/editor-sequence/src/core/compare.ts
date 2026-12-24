import { insertAt, moveTo } from './edit';
import { flatten, formatArrow, parseArrow, partsOf, readSequence } from './read';
import type { Item, Review, ReviewPort, SequenceNode, SequencePort, SequenceRequest } from './types';

export interface Change {
  /** 버전이 달라도 같은 줄이면 같다 */
  id: string;
  /** 뒤의 그림에서 이 줄의 id. 뺀 줄이면 null */
  rowId: string | null;
  kind: 'new' | 'changed' | 'moved' | 'removed';
  /** 무엇이 무엇으로 바뀌었는지. 새것과 뺀 것이면 비어 있다 */
  details: Detail[];
  label: string;
  /** 줄에 적힌 글 */
  text: string;
  /** 수락한 것을 기억하는 표. 그 뒤에 또 고치면 표가 달라져 다시 정하게 된다 */
  mark: string;
}

export interface Detail {
  /** 예) 이름, 방향, 자리 */
  field: string;
  from: string;
  to: string;
}

export interface Comparison {
  changes: Change[];
  /** 고른 줄을 앞 버전으로 되돌린 모습. 얽힌 줄도 함께 돌아간다 */
  undo: (ids: readonly string[] | 'all') => SequenceNode[];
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
  const kinds = new Map(review.changes.map(({ id, kind }) => [id, kind]));
  // 새로 넣거나 뺀 부르기에 딸린 줄은 따로 정할 것이 아니다. 부르기와 함께 움직인다
  const isPart = (id: string, kind: string) => {
    const place = is.get(id) ?? was.get(id)!;
    return kind !== 'modified' && !place.item && kinds.get(place.parent) === kind && (is.get(place.parent) ?? was.get(place.parent))?.item !== undefined;
  };
  const parts = review.changes.filter(({ id, kind }) => isPart(id, kind));
  const changes = review.changes.filter((change) => !parts.includes(change)).map(({ id, kind }): Change => {
    const [from, to] = [was.get(id), is.get(id)];
    const details = from && to ? differences(from, to) : [];
    const shown = kind === 'added' ? 'new' : kind === 'removed' ? 'removed' : kind === 'moved' && details.length === 0 ? 'moved' : 'changed';
    if (kind === 'moved') details.push({ field: '자리', from: whereIs(from!, was), to: whereIs(to!, is) });
    if (details.length === 0 && from && to) details.push({ field: '적는 모양', from: from.node.text, to: to.node.text });
    return {
      id,
      // 화살표나 부르기에 딸린 줄은 그림에 따로 없으므로 그것이 달린 줄을 가리킨다
      rowId: to ? now.rowIds.get(!to.item && is.get(to.parent)?.item ? to.parent : id)! : null,
      kind: shown,
      details,
      label: labelOf((to ?? from)!),
      text: (to ?? from)!.node.text,
      mark: JSON.stringify([id, shown, to && [to.parent, to.node.text, to.node.note, to.node.isCompleted]]),
    };
  });
  return {
    changes,
    undo(ids) {
      const own = ids === 'all' ? [] : parts.filter(({ id }) => ids.includes((is.get(id) ?? was.get(id)!).parent));
      const nodes = review.undo(ids === 'all' ? ids : [...ids, ...own.map(({ id }) => id)]);
      // 세로줄의 이름을 되돌렸으면 화살표도 옛 이름으로 부른다
      const left = renamedLanes(first.nodes, nodes);
      const undone = renamed.filter(([from]) => !left.some(([name]) => name === from));
      return renameEnds(nodes, new Map(undone.map(([from, to]) => [to, from])));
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
      if (id === undefined) {
        // 세로줄과 순서는 늘 있다. 없을 수 있는 것은 부르는 법뿐이다
        const [made] = port.apply([insertAt({ parentId: '', afterId: live.rowIds.get(target[1]!.id)! }, [{ text: part.text, versionOf: part.id }])]);
        if (made) place(part.children, made);
        continue;
      }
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
export function toOrigins(roots: SequenceNode[]): { nodes: SequenceNode[]; rowIds: Map<string, string> } {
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
  /** 바로 앞의 형제 */
  previous: string | null;
  /** 그림에 나오는 줄이면 */
  item?: Item;
  isLane: boolean;
}

function index(nodes: SequenceNode[]): Map<string, Place> {
  const sequence = readSequence(nodes);
  const items = new Map(flatten(sequence?.items ?? []).map((item) => [item.id, item]));
  const places = new Map<string, Place>();
  const visit = (list: SequenceNode[], parent: string) => {
    for (const [i, node] of list.entries()) {
      places.set(node.id, { node, parent, previous: list[i - 1]?.id ?? null, item: items.get(node.id), isLane: parent === sequence?.lanesId });
      visit(node.children, node.id);
    }
  };
  visit(nodes, '');
  return places;
}

const labelOf = ({ node, item, isLane }: Place): string => (isLane ? `세로줄 「${node.text}」` : (item?.label ?? node.text) || '이름 없음');

/** 예) [실험] 안, 「읽기」 다음 */
function whereIs({ parent, previous }: Place, places: ReadonlyMap<string, Place>): string {
  const group = places.get(parent)?.item;
  return `${group ? `[${group.label}] 안, ` : ''}${previous ? `${labelOf(places.get(previous)!)} 다음` : '맨 앞'}`;
}

function differences(before: Place, after: Place): Detail[] {
  const details: Detail[] = [];
  const add = (field: string, from: string, to: string) => {
    if (from !== to) details.push({ field, from, to });
  };
  const [was, is] = [before.item, after.item];
  if (was && is) {
    const kinds = { arrow: '화살표', group: '묶음', comment: '메모 줄', call: '부르기' };
    add('종류', kinds[was.kind], kinds[is.kind]);
    add('이름', was.label, is.label);
    if (was.kind === 'arrow' && is.kind === 'arrow') {
      add('방향', `${was.from} → ${was.to}`, `${is.from} → ${is.to}`);
      add('contract', was.name, is.name);
    }
    if (was.kind === 'call' && is.kind === 'call') add('원문', was.ref, is.ref);
  } else add('이름', before.node.text, after.node.text);
  add('빼고 보기', before.node.isCompleted ? '켬' : '끔', after.node.isCompleted ? '켬' : '끔');
  add('메모', before.node.note ?? '', after.node.note ?? '');
  return details;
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
