import type { FormatHandler } from '../../contract/format';
import type { DiffTools, ReviewChange, SourceLine } from '../../contract/types';
import { isJsonPath, readJson } from '../../lib/jsonText';
import { insertByNeighbor, keptInOrder } from '../../lib/order';
import { mergeOutlines } from './merge';
import { indexOutline as index, isOutline, type OutlineDoc, type OutlineNode, type Side } from './tree';

export type { OutlineNode } from './tree';

export interface OutlineRow {
  change: string | null;
  id: string;
  depth: number;
  before: OutlineNode | null;
  after: OutlineNode | null;
  /** 자리가 바뀌었으면 원래 부모의 글. 맨 위였으면 '' */
  movedFrom?: string;
}

export interface OutlineBody {
  type: 'outline';
  /** 문서의 제목. 그대로면 change가 null이다. 파일의 이름을 제목으로 쓰는 문서에는 없다 */
  title?: { change: string | null; before: string; after: string };
  rows: OutlineRow[];
  inline: DiffTools['inline'];
}

/** 보는 상태와 시각은 내용이 아니다 */
const NOT_CONTENT = new Set(['children', 'isFolded', 'createdAt', 'updatedAt']);
const TITLE = 'title';

const contentOf = (node: OutlineNode) => {
  const fields = Object.entries({ nodeType: 'bullet', isCompleted: false, ...node }).filter(([key]) => !NOT_CONTENT.has(key));
  return JSON.stringify(fields.sort(([a], [b]) => (a < b ? -1 : 1)));
};

/** 번호가 겹치거나 모양이 다르면 null */
function reviewOutline(before: OutlineDoc, after: OutlineDoc, tools: DiffTools) {
  const [old, now] = [index(before), index(after)];
  if (!old || !now) return null;

  const kinds = new Map<string, 'added' | 'removed' | 'modified' | 'moved'>();
  for (const id of old.nodes.keys()) if (!now.nodes.has(id)) kinds.set(id, 'removed');
  const reparented = new Set<string>();
  for (const [id, { node, parent }] of now.nodes) {
    const was = old.nodes.get(id);
    if (!was) kinds.set(id, 'added');
    else if (was.parent !== parent) {
      kinds.set(id, 'moved');
      reparented.add(id);
    } else if (contentOf(was.node) !== contentOf(node)) kinds.set(id, 'modified');
  }
  // 앞에 하나가 끼어 번호만 밀린 것은 옮긴 것이 아니다
  for (const [parent, ids] of now.children) {
    const were = (parent === null || old.nodes.has(parent) ? old.children.get(parent) : undefined) ?? [];
    const stayed = ids.filter((id) => were.includes(id));
    const positions = stayed.map((id) => were.indexOf(id));
    const kept = keptInOrder(positions);
    stayed.forEach((id, i) => !kept.has(positions[i]!) && kinds.set(id, 'moved'));
  }

  const changeId = (id: string) => `node:${id}`;
  const loops = groupsThatCouldLoop(old, now);
  const changes: ReviewChange[] = [];
  if (before.title !== after.title) changes.push({ id: TITLE, kind: 'modified', target: 'node', label: `${before.title ?? ''} → ${after.title ?? ''}`, requires: [] });

  const requires = (id: string): string[] => {
    const parent = now.nodes.get(id)?.parent;
    const needed = [
      // 새 항목 안의 것은 그 항목이 있어야 한다
      ...(parent && kinds.get(parent) === 'added' ? [parent] : []),
      // 항목을 지우려면 안에 있던 것도 지워졌거나 나가 있어야 한다
      ...(kinds.get(id) === 'removed' ? old.children.get(id)! : []),
      ...(reparented.has(id) ? (loops.get(id) ?? []) : []),
    ];
    return [...new Set(needed)].filter((other) => other !== id).map(changeId);
  };

  const rows: OutlineRow[] = [];
  const visit = (parent: string | null, depth: number, seen: Set<string>) => {
    const extra = new Set((old.children.get(parent) ?? []).filter((id) => kinds.get(id) === 'removed'));
    for (const id of insertByNeighbor(now.children.get(parent) ?? [], old.children.get(parent) ?? [], extra)) {
      if (seen.has(id)) continue;
      seen.add(id);
      const kind = kinds.get(id);
      const [was, is] = [old.nodes.get(id), now.nodes.get(id)];
      const node = (is ?? was)!.node;
      if (kind) changes.push({ id: changeId(id), kind, target: 'node', label: node.text, requires: requires(id) });
      rows.push({
        id,
        depth,
        change: kind ? changeId(id) : null,
        before: was?.node ?? null,
        after: is?.node ?? null,
        ...(kind === 'moved' && { movedFrom: was!.parent === null ? '' : old.nodes.get(was!.parent)!.node.text }),
      });
      visit(id, depth + 1, seen);
    }
  };
  visit(null, 0, new Set());

  const compose = (rejected: ReadonlySet<string>): OutlineDoc => {
    const undone = (id: string) => rejected.has(changeId(id));
    const parentOf = new Map<string, string | null>();
    for (const [id, { parent }] of now.nodes) {
      if (undone(id) && kinds.get(id) === 'added') continue;
      parentOf.set(id, undone(id) ? old.nodes.get(id)!.parent : parent);
    }
    for (const [id, kind] of kinds) if (kind === 'removed' && undone(id)) parentOf.set(id, old.nodes.get(id)!.parent);

    const build = (parent: string | null): OutlineNode[] => {
      const here = [...parentOf].filter(([, at]) => at === parent).map(([id]) => id);
      const back = new Set(here.filter(undone).filter((id) => kinds.get(id) !== 'modified'));
      const staying = (now.children.get(parent) ?? []).filter((id) => parentOf.get(id) === parent && !back.has(id));
      return insertByNeighbor(staying, old.children.get(parent) ?? [], back).map((id) => {
        const node = (undone(id) ? old : now).nodes.get(id)!.node;
        const children = build(id);
        return node.children || children.length ? { ...node, children } : node;
      });
    };
    return { ...after, ...(rejected.has(TITLE) && { title: before.title }), rootNodes: build(null) };
  };
  const titled = before.title !== undefined || after.title !== undefined;
  const title = { change: before.title === after.title ? null : TITLE, before: before.title ?? '', after: after.title ?? '' };
  const body: OutlineBody = { type: 'outline', ...(titled && { title }), rows, inline: tools.inline };
  const [oldPaths, newPaths] = [pathsOf(before), pathsOf(after)];
  const places = [
    ...(title.change === null ? [] : [{ change: TITLE, side: after.title === undefined ? ('before' as const) : ('after' as const), path: ['title'] }]),
    ...rows.flatMap(({ change, id, after: node }) => (change === null ? [] : [{ change, side: node ? ('after' as const) : ('before' as const), path: (node ? newPaths : oldPaths).get(id)! }])),
  ];
  return { body, changes, places, compose, shown: [...(title.change === null ? [] : [TITLE]), ...rows.flatMap((row) => row.change ?? [])] };
}

/** 항목마다 파일 안에서 글이 적힌 자리 */
function pathsOf(doc: OutlineDoc): Map<string, Array<string | number>> {
  const paths = new Map<string, Array<string | number>>();
  const visit = (nodes: readonly OutlineNode[], at: Array<string | number>) =>
    nodes.forEach((node, index) => {
      paths.set(node.id, [...at, index, 'text']);
      visit(node.children ?? [], [...at, index, 'children']);
    });
  visit(doc.rootNodes, ['rootNodes']);
  return paths;
}

/**
 * 일부만 되돌리면 서로의 안에 들어가 버릴 수 있는 항목들. 옛 부모와 새 부모를 모두 이은 그림에서
 * 한 바퀴 도는 것끼리는 함께 받거나 함께 되돌려야 한다.
 */
function groupsThatCouldLoop(old: Side, now: Side): Map<string, string[]> {
  const parents = (id: string) => [old.nodes.get(id)?.parent, now.nodes.get(id)?.parent].filter((parent) => typeof parent === 'string');
  const moved = [...now.nodes].filter(([id, { parent }]) => old.nodes.has(id) && old.nodes.get(id)!.parent !== parent).map(([id]) => id);
  const reach = new Map(moved.map((id) => {
    const seen = new Set<string>();
    const next = parents(id);
    while (next.length) {
      const at = next.pop()!;
      if (!seen.has(at)) next.push(...parents(at));
      seen.add(at);
    }
    return [id, seen] as const;
  }));
  return new Map(moved.map((id) => [id, moved.filter((other) => other !== id && reach.get(id)!.has(other) && reach.get(other)!.has(id))]));
}

/** 아웃라인. 노드마다 정한다. 확장자가 .json이어도 모양이 아웃라인이면 맡는다 */
export const outlineFormat: FormatHandler<OutlineBody> = {
  id: 'outline',
  accepts: isJsonPath,
  compare({ before, after }, tools) {
    const [old, now] = [readJson(before), readJson(after)];
    if (!old || !now || !isOutline(old.value) || !isOutline(now.value)) return null;
    const found = reviewOutline(old.value, now.value, tools);
    if (!found) return null;
    const { places, ...result } = found;
    const lines = places.flatMap(({ change, side, path }): SourceLine[] => {
      const line = (side === 'after' ? now : old).lineOf(path);
      return line === undefined ? [] : [{ change, side, line }];
    });
    return { ...result, lines, compose: (rejected) => now.write(result.compose(rejected)), isAt: (anchor, change) => change.id === `node:${anchor}` };
  },
  merge: mergeOutlines,
  oneSided: ({ title, ...body }, added) => ({
    ...body,
    ...(title && { title: { ...title, ...(added ? { before: '' } : { after: '' }) } }),
    rows: body.rows.map((row) => ({ ...row, ...(added ? { before: null } : { after: null }) })),
  }),
};
