import type { FormatMerge } from '../../contract/format';
import type { MergeRegion } from '../../contract/types';
import { readJson } from '../../lib/jsonText';
import { insertByNeighbor } from '../../lib/order';
import { indexOutline, isOutline, type OutlineDoc, type OutlineNode, type Side } from './tree';

type Fields = Record<string, unknown>;
type Conflict = Extract<MergeRegion, { type: 'conflict' }>;

/** 시각은 늦은 것을 쓴다. 고칠 때마다 바뀌므로 겹쳐도 묻지 않는다 */
const TIMES = new Set(['createdAt', 'updatedAt', 'completedAt']);
/** 보는 상태는 local의 것을 쓴다 */
const VIEW = new Set(['isFolded']);
const INSIDE = new Set(['children', 'rootNodes']);
/** 충돌이 들어갈 자리. JSON으로 쓴 뒤에 그 줄을 찾아 충돌로 바꾼다 */
const HOLE = '@@conflict:';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** 같은 아웃라인에서 갈라진 둘을 노드 id로 이어 합친다. 읽을 수 없거나 들여쓰지 않은 파일이면 null */
export function mergeOutlines(texts: { base: string; local: string; external: string }): FormatMerge | null {
  const [base, local, external] = [read(texts.base), read(texts.local), read(texts.external)];
  if (!base || !local || !external || !local.indent) return null;

  const conflicts: Conflict[] = [];
  const mergeFields = (id: string, name: string, [b, l, e]: [Fields, Fields, Fields]): Fields => {
    const plain: [string, unknown][] = [];
    const holes: [string, unknown][] = [];
    for (const key of new Set([...Object.keys(l), ...Object.keys(e)])) {
      if (INSIDE.has(key)) continue;
      if (same(l[key], e[key]) || same(e[key], b[key]) || VIEW.has(key)) plain.push([key, l[key]]);
      else if (same(l[key], b[key])) plain.push([key, e[key]]);
      else if (TIMES.has(key)) plain.push([key, Math.max(Number(l[key] ?? 0), Number(e[key] ?? 0))]);
      else {
        const lines = (value: unknown) => (value === undefined ? [] : `${JSON.stringify(key)}: ${JSON.stringify(value, null, local.indent)},`.split('\n'));
        holes.push([HOLE + conflicts.length, 0]);
        conflicts.push({ type: 'conflict', id: `${id}:${key}`, label: name, base: lines(b[key]), local: lines(l[key]), external: lines(e[key]) });
      }
    }
    // 고른 줄은 쉼표로 끝난다. 뒤에 늘 다른 칸이 오도록 앞쪽에 둔다
    return Object.fromEntries([...plain.slice(0, 1), ...holes, ...plain.slice(1)]);
  };

  const { children, kept } = mergeTrees(base.side, local.side, external.side);
  const build = (id: string): OutlineNode => {
    const [b, l, e] = [base, local, external].map(({ side }) => side.nodes.get(id)?.node);
    const inside = (children.get(id) ?? []).map(build);
    const fields = l && e ? mergeFields(id, l.text, [b ?? {}, l, e]) : (l ?? e)!;
    return withInside(fields, 'children', inside, l ?? e!) as OutlineNode;
  };
  const roots = (children.get(null) ?? []).map(build);
  const doc = withInside(mergeFields('', local.doc.title ?? '', [base.doc, local.doc, external.doc]), 'rootNodes', roots, local.doc);

  return {
    regions: cut(JSON.stringify(doc, null, local.indent) + local.tail, conflicts),
    kept: kept.map((id) => (local.side.nodes.get(id) ?? external.side.nodes.get(id))!.node.text),
    // 둘 다 고르면 같은 칸이 두 번 적힌다. 그대로 읽으면 하나가 말없이 사라진다
    isValid: (text) => readJson(text)?.exact ?? false,
  };
}

function read(text: string) {
  const json = readJson(text);
  if (!json || !isOutline(json.value)) return null;
  const doc: OutlineDoc = json.value;
  const side = indexOutline(doc);
  return side && { doc, side, indent: /^\{\r?\n([ \t]+)/.exec(text)?.[1] ?? '', tail: /\s*$/.exec(text)![0].replaceAll('\r\n', '\n') };
}

/** 안에 든 것을 원래 있던 차례에 끼운다 */
function withInside(fields: Fields, key: string, inside: OutlineNode[], like: Fields): Fields {
  const order = Object.keys(like);
  const later = new Set(order.slice(order.indexOf(key) + 1));
  const entries = Object.entries(fields).filter(([name]) => name !== key);
  const at = order.includes(key) ? entries.findIndex(([name]) => later.has(name)) : -1;
  entries.splice(at === -1 ? entries.length : at, 0, [key, inside]);
  return Object.fromEntries(entries);
}

/** 충돌 자리의 줄을 충돌로 바꾼다 */
function cut(text: string, conflicts: Conflict[]): MergeRegion[] {
  const regions: MergeRegion[] = [];
  let lines: string[] = [];
  const flush = () => {
    if (lines.length) regions.push({ type: 'merged', lines });
    lines = [];
  };
  for (const line of text.split('\n')) {
    const [, indent = '', hole] = new RegExp(`^(\\s*)"${HOLE}(\\d+)": 0,$`).exec(line) ?? [];
    if (hole === undefined) {
      lines.push(line);
      continue;
    }
    flush();
    const conflict = conflicts[Number(hole)]!;
    const deep = (list: string[]) => list.map((one) => indent + one);
    regions.push({ ...conflict, base: deep(conflict.base), local: deep(conflict.local), external: deep(conflict.external) });
  }
  flush();
  return regions;
}

const contentOf = ({ children: _children, isFolded: _isFolded, createdAt: _createdAt, updatedAt: _updatedAt, ...content }: OutlineNode) => content;

/** 무엇을 남기고 어디에 둘지 정한다 */
function mergeTrees(base: Side, local: Side, external: Side): { children: Map<string | null, string[]>; kept: string[] } {
  const alive = new Set<string>();
  const kept: string[] = [];
  const keepWith = (side: Side, id: string) => {
    if (alive.has(id)) return;
    alive.add(id);
    for (const child of side.children.get(id) ?? []) keepWith(side, child);
  };
  for (const [side, other] of [[local, external], [external, local]] as const) {
    for (const [id, { node }] of side.nodes) {
      const was = base.nodes.get(id);
      if (other.nodes.has(id) || !was) alive.add(id);
      else if (!same(contentOf(was.node), contentOf(node))) {
        // 저쪽은 지웠는데 이쪽은 고쳤다. 잃지 않도록 안에 든 것까지 남긴다
        kept.push(id);
        keepWith(side, id);
      }
    }
  }

  const ownParent = (id: string) => (local.nodes.get(id) ?? external.nodes.get(id))!.parent;
  const newParent = (id: string): string | null => {
    const [b, l, e] = [base.nodes.get(id), local.nodes.get(id), external.nodes.get(id)];
    return b && l && e && l.parent === b.parent ? e.parent : ownParent(id);
  };
  const place = (parentOf: (id: string) => string | null) => {
    const parents = new Map([...alive].map((id) => [id, parentOf(id)]));
    const restored: string[] = [];
    // 지운 묶음 안에 새것을 넣었거나 옮겨 두었으면 그 묶음도 남긴다
    for (const id of alive) {
      for (let parent = parents.get(id) ?? null; parent !== null && !parents.has(parent); parent = parents.get(parent) ?? null) {
        restored.push(parent);
        parents.set(parent, ownParent(parent));
      }
    }
    return { parents, restored };
  };
  // 서로의 안으로 옮겼으면 local의 자리를 따른다
  const placed = place(newParent);
  const { parents, restored } = hasLoop(placed.parents) ? place(ownParent) : placed;
  kept.push(...restored);

  const members = new Map<string | null, Set<string>>();
  for (const [id, parent] of parents) members.set(parent, (members.get(parent) ?? new Set()).add(id));
  const children = new Map([...members].map(([parent, ids]) => {
    const [b, l, e] = [base, local, external].map((side) => side.children.get(parent) ?? []) as [string[], string[], string[]];
    // 차례를 바꾼 쪽을 따르고, 저쪽에만 있는 것은 이웃을 보고 끼운다
    const reordered = (list: string[]) => !same(list.filter((id) => b.includes(id)), b.filter((id) => list.includes(id)));
    const [first, second] = !reordered(l) && reordered(e) ? [e, l] : [l, e];
    const start = first.filter((id) => ids.has(id));
    const rest = new Set([...ids].filter((id) => !start.includes(id)));
    const inserted = insertByNeighbor(start, second, rest);
    return [parent, [...inserted, ...[...rest].filter((id) => !inserted.includes(id))]] as [string | null, string[]];
  }));
  return { children, kept };
}

function hasLoop(parents: ReadonlyMap<string, string | null>): boolean {
  return [...parents.keys()].some((id) => {
    const seen = new Set<string>();
    for (let at: string | null = id; at !== null; at = parents.get(at) ?? null) {
      if (seen.has(at)) return true;
      seen.add(at);
    }
    return false;
  });
}
