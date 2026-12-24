import { insertAt } from './edit';
import { oneLine, partsOf, readSequence } from './read';
import type { NewNode, Sequence, SequenceNode, SequenceRequest } from './types';

const HISTORY = 'history';
const ENTRY = /^v(\d+)\s*(?::\s*(.*))?$/;

export interface Version {
  /** 「history」에 적힌 줄. 아직 적지 않은 지금 버전이면 null */
  id: string | null;
  number: number;
  /** 무엇을 왜 바꿨는지 */
  reason: string;
  createdAt?: number;
  /** 그때의 모습. 지금 버전이면 null */
  roots: SequenceNode[] | null;
}

const historyOf = (roots: SequenceNode[]) => roots.find((node) => node.text.trim() === HISTORY);

/** 새것부터. 맨 앞은 늘 지금 버전이다 */
export function readVersions(roots: SequenceNode[]): Version[] {
  const listed = (historyOf(roots)?.children ?? []).flatMap((node): Version[] => {
    const entry = ENTRY.exec(node.text.trim());
    if (!entry) return [];
    return [{ id: node.id, number: Number(entry[1]), reason: entry[2] ?? '', createdAt: node.createdAt, roots: node.children.length > 0 ? node.children : null }];
  });
  const past = listed.filter((version) => version.roots).sort((a, b) => b.number - a.number);
  const now = listed.find((version) => !version.roots) ?? { id: null, number: (past[0]?.number ?? 0) + 1, reason: '', roots: null };
  return [now, ...past];
}

export const formatVersion = ({ number, reason }: Pick<Version, 'number' | 'reason'>): string => `v${number}${oneLine(reason) && ` : ${oneLine(reason)}`}`;

/** 통째로 베낀다. 새 id를 받으므로, 어느 줄이었는지는 versionOf에 남긴다 */
const copy = (node: SequenceNode): NewNode => ({
  text: node.text,
  ...(node.note !== undefined && { note: node.note }),
  ...(node.isCompleted !== undefined && { isCompleted: node.isCompleted }),
  versionOf: node.versionOf ?? node.id,
  children: node.children.map(copy),
});

/** 지금 모습을 history에 남기고 다음 버전을 시작한다 */
export function startVersion(roots: SequenceNode[], reason = ''): SequenceRequest[] {
  const [now] = readVersions(roots);
  const kept = partsOf(roots).map(copy);
  const next: NewNode = { text: formatVersion({ number: now.number + 1, reason }) };
  const history = historyOf(roots);
  if (history && now.id) {
    return [insertAt({ parentId: now.id, afterId: null }, kept), insertAt({ parentId: history.id, afterId: null }, [next])];
  }
  const entries = [next, { text: formatVersion({ ...now, reason: now.number === 1 ? '처음 작성' : '' }), children: kept }];
  return history
    ? [insertAt({ parentId: history.id, afterId: null }, entries)]
    : [insertAt({ parentId: '', afterId: roots.at(-1)!.id }, [{ text: HISTORY, children: entries }])];
}

export const sequenceOf = (version: Version, roots: SequenceNode[]): Sequence | null => readSequence(version.roots ?? roots);
