import type { Review, ReviewPort, SequenceNode } from 'editor-sequence';
import { PATH, versionControl } from './versionControl';

const ACCEPTED = 'toolbox.accepted';

const pack = (rootNodes: SequenceNode[]) => [{ path: PATH, content: JSON.stringify({ rootNodes }) }];
const readAccepted = () => JSON.parse(localStorage.getItem(ACCEPTED) ?? '{}') as Record<string, string[]>;

/** version-control은 변경을 `node:<줄 id>`로 부른다 */
const PREFIX = 'node:';

/** 그림판의 버전 견주기와 수락·거절을 version-control에 잇는다 */
export function compare(before: SequenceNode[], after: SequenceNode[]): Review | null {
  const start = () => versionControl.review(pack(before), pack(after));
  const [file] = start().getState().files;
  if (!file) return { changes: [], undo: () => after };
  if (file.body.type !== 'outline') return null;
  return {
    changes: file.changes.map(({ id, kind }) => ({ id: id.slice(PREFIX.length), kind: kind as Review['changes'][number]['kind'] })),
    undo(ids) {
      const session = start();
      session.decide(PATH, ids === 'all' ? ids : ids.map((id) => PREFIX + id), 'rejected');
      const [operation] = session.operations();
      return operation?.type === 'write' ? (JSON.parse(operation.content as string) as { rootNodes: SequenceNode[] }).rootNodes : after;
    },
  };
}

/** 수락한 것은 이 컴퓨터의 브라우저에만 남는다. 파일에는 적지 않는다 */
export const createReviewPort = (documentId: string): ReviewPort => ({
  compare,
  loadAccepted: () => readAccepted()[documentId] ?? [],
  saveAccepted: (marks) => localStorage.setItem(ACCEPTED, JSON.stringify({ ...readAccepted(), [documentId]: marks })),
});
