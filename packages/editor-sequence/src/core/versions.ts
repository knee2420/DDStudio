import { compareVersions, toOrigins } from './compare';
import { insertAt } from './edit';
import { oneLine, partsOf, readSequence } from './read';
import type { NewNode, ReviewPort, Sequence, SequenceNode, SequenceRequest, Undo } from './types';

const HISTORY = 'history';
const ENTRY = /^v(\d+)\s*(?::\s*(.*))?$/;

export interface Version {
  /** 「history」에 적힌 줄. 아직 적지 않은 지금 버전이면 null */
  id: string | null;
  number: number;
  /** 무엇을 왜 바꿨는지 */
  reason: string;
  createdAt?: number;
  /** 그때의 모습. 지금 버전이거나, 적힌 것이 모자라 되살릴 수 없으면 null */
  roots: SequenceNode[] | null;
}

type Compare = ReviewPort['compare'];

const historyOf = (roots: SequenceNode[]) => roots.find((node) => node.text.trim() === HISTORY);
/** 예전에는 그때의 모습을 통째로 하위에 담았다 */
const snapshotOf = (node: SequenceNode | null) => (node && partsOf(node.children).length > 0 ? partsOf(node.children) : null);

/** 새것부터. 맨 앞은 늘 지금 버전이다 */
function readEntries(roots: SequenceNode[]) {
  const entries = (historyOf(roots)?.children ?? []).flatMap((node): { node: SequenceNode | null; number: number; reason: string }[] => {
    const entry = ENTRY.exec(node.text.trim());
    return entry ? [{ node, number: Number(entry[1]), reason: entry[2] ?? '' }] : [];
  });
  entries.sort((a, b) => b.number - a.number);
  if (!entries[0] || snapshotOf(entries[0].node)) entries.unshift({ node: null, number: (entries[0]?.number ?? 0) + 1, reason: '' });

  let state: SequenceNode[] | null = toOrigins(roots).nodes;
  return entries.map((entry, i) => {
    const later = entries[i - 1]?.node;
    const written = i > 0 ? (snapshotOf(entry.node) ?? later?.base) : null;
    if (written) state = toOrigins(written).nodes;
    else if (i > 0) state = state && later?.undo ? revert(state, later.undo) : null;
    return { ...entry, state };
  });
}

export const readVersions = (roots: SequenceNode[]): Version[] =>
  readEntries(roots).map(({ node, number, reason, state }, i) => ({ id: node?.id ?? null, number, reason, createdAt: node?.startedAt ?? node?.createdAt, roots: i === 0 ? null : state }));

export const formatVersion = ({ number, reason }: Pick<Version, 'number' | 'reason'>): string => `v${number}${oneLine(reason) && ` : ${oneLine(reason)}`}`;

export const sequenceOf = (version: Version, roots: SequenceNode[]): Sequence | null => readSequence(version.roots ?? roots);

/** 지금 버전에서 바뀐 것을 history에 패치 노트로 적고 다음 버전을 시작한다 */
export function startVersion(roots: SequenceNode[], compare: Compare, reason = ''): SequenceRequest[] {
  const [now, last] = readEntries(roots);
  const state = now!.state!;
  const next: NewNode = { text: formatVersion({ number: now!.number + 1, reason }), base: state };
  const closed: NewNode = {
    text: now!.node?.text ?? formatVersion({ number: now!.number, reason: now!.number === 1 ? '처음 작성' : '' }),
    ...(now!.node && { ...(now!.node.note && { note: now!.node.note }), startedAt: now!.node.startedAt ?? now!.node.createdAt }),
    ...closing(now!.node, last?.state ?? null, state, compare),
  };
  const history = historyOf(roots);
  if (!history) return [insertAt({ parentId: '', afterId: roots.at(-1)!.id }, [{ text: HISTORY, children: [next, closed] }])];
  return [insertAt({ parentId: history.id, afterId: null }, [next, closed]), ...(now!.node ? [{ op: 'delete' as const, id: now!.node.id, recursively: true }] : [])];
}

/**
 * 끝난 버전에 통째로 담긴 모습을 패치 노트로 줄인다. 에이전트가 파일에 직접 버전을 올렸거나 예전 방식으로 적힌 파일을 위한 것이다.
 * 줄일 것이 없으면 받은 배열을 그대로 돌려준다.
 */
export function tidyHistory(roots: SequenceNode[], compare: Compare, newId: () => string): SequenceNode[] {
  if (partsOf(roots).length === 0) return roots;
  const history = historyOf(roots);
  const entries = readEntries(roots);
  const isDone = entries.every(({ node }, i) => !snapshotOf(node) && !(i > 0 && node?.base));
  if (!history || isDone) return roots;

  const at = Date.now();
  const create = ({ children = [], ...node }: NewNode): SequenceNode => ({ id: newId(), ...node, children: children.map(create), createdAt: at, updatedAt: at });
  const base = entries[1]?.state ?? undefined;
  const [now] = entries;
  const tidied = new Map<string, SequenceNode>();
  if (now!.node && !now!.node.base && base) tidied.set(now!.node.id, { ...now!.node, base });
  entries.slice(1).forEach(({ node, state }, i) => {
    if (!node || !state || (!snapshotOf(node) && !node.base)) return;
    const { base: _base, undo: _undo, ...rest } = node;
    const { children, undo } = closing(null, entries[i + 2]?.state ?? null, state, compare);
    const own = node.children.filter((child) => !snapshotOf(node)?.includes(child));
    tidied.set(node.id, { ...rest, ...(undo && { undo }), children: [...own, ...children.map(create)] });
  });
  const children = history.children.map((node) => tidied.get(node.id) ?? node);
  if (!now!.node) children.unshift(create({ text: formatVersion(now!), base }));
  return roots.map((node) => (node === history ? { ...history, children } : node));
}

function closing(node: SequenceNode | null, before: SequenceNode[] | null, after: SequenceNode[], compare: Compare): { children: NewNode[]; undo?: Undo } {
  const own = (node?.children ?? []).map(copy);
  return before ? { children: [...own, ...notes(before, after, compare)], undo: makeUndo(before, after) } : { children: own };
}

const copy = ({ text, note, isCompleted, children }: SequenceNode): NewNode => ({ text, ...(note && { note }), ...(isCompleted && { isCompleted }), children: children.map(copy) });

const KIND = { new: '새로', changed: '고침', moved: '옮김', removed: '뺌' };

/** 사람이 읽는 패치 노트. 무엇이 무엇으로 바뀌었는지만 적는다 */
function notes(before: SequenceNode[], after: SequenceNode[], compare: Compare): NewNode[] {
  return (compareVersions(before, after, compare)?.changes ?? []).map(({ kind, label, text, details }) => ({
    text: `${KIND[kind]} : ${kind === 'new' || kind === 'removed' ? text : label}`,
    children: details.map(({ field, from, to }) => ({ text: `${field} : 「${oneLine(from) || '없음'}」 → 「${oneLine(to) || '없음'}」` })),
  }));
}

const contentOf = ({ id: _id, children: _children, ...content }: SequenceNode) => content;
const idsOf = (nodes: SequenceNode[]) => nodes.map((node) => node.id);

/** 뒤의 모습을 앞의 모습으로 되돌리는 데 드는 것만 담는다 */
export function makeUndo(before: SequenceNode[], after: SequenceNode[]): Undo {
  const now = byId(after);
  const undo: Undo = { nodes: {}, children: {} };
  const visit = (id: string, nodes: SequenceNode[], were: SequenceNode[] | undefined) => {
    if (!were || idsOf(nodes).join() !== idsOf(were).join()) undo.children[id] = idsOf(nodes);
    for (const node of nodes) {
      const is = now.get(node.id);
      if (!is || JSON.stringify(contentOf(is)) !== JSON.stringify(contentOf(node))) undo.nodes[node.id] = contentOf(node);
      visit(node.id, node.children, is?.children);
    }
  };
  visit('', before, after);
  return undo;
}

export function revert(after: SequenceNode[], undo: Undo): SequenceNode[] {
  const now = byId(after);
  const build = (id: string): SequenceNode[] => {
    const is = now.get(id);
    const content = undo.nodes[id] ?? (is && contentOf(is));
    if (!content) return [];
    return [{ id, ...content, children: (undo.children[id] ?? idsOf(is?.children ?? [])).flatMap(build) }];
  };
  return (undo.children[''] ?? idsOf(after)).flatMap(build);
}

function byId(nodes: SequenceNode[], found = new Map<string, SequenceNode>()): Map<string, SequenceNode> {
  for (const node of nodes) {
    found.set(node.id, node);
    byId(node.children, found);
  }
  return found;
}
