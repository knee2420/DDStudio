import type { FileOperation, OperationConflict } from '../contract/types';

/** keep: 지금 파일을 그대로 둔다. overwrite: 지금 내용을 버리고 하려던 대로 한다. text: 합쳐서 정한 글 */
export type ConflictAnswer = 'keep' | 'overwrite' | { text: string };

/** 사람이 고른 대로 할 일을 다시 만든다 */
export function resolveConflict({ operation, reason, current }: OperationConflict, answer: ConflictAnswer): FileOperation[] {
  if (answer === 'keep') return [];
  if (operation.type === 'delete') return current === null ? [] : [{ ...operation, expected: current }];
  const content = typeof answer === 'object' ? answer.text : operation.content;
  if (operation.type === 'write') return [{ ...operation, content, expected: current }];
  // 받는 자리를 다른 파일이 차지했으면 그 파일을 덮고 옛 자리를 비운다
  if (reason === 'occupied') return [{ type: 'write', path: operation.to, content, expected: current }, { type: 'delete', path: operation.from, expected: operation.expected }];
  if (current === null) return [{ type: 'write', path: operation.to, content, expected: null }];
  return [{ ...operation, content, expected: current }];
}
