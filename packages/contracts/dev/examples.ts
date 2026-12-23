import type { ContractName } from '../src/index';

const anchor = { kind: 'page', uri: '자료/시장조사.pdf', page: 3, region: { x: 0.1, y: 0.2, width: 0.5, height: 0.1 } };

/** 계약마다 올바른 예시와 일부러 틀린 예시 */
export const EXAMPLES: Record<ContractName, { valid: unknown; invalid: unknown }> = {
  ErrorShape: { valid: { code: 'conflict', message: '파일이 바뀌었습니다' }, invalid: { code: 'oops', message: '' } },
  Anchor: { valid: anchor, invalid: { ...anchor, page: 0 } },
  Marker: { valid: { id: 'm1', kind: 'evidence', anchor }, invalid: { id: 'm1', kind: 'sparkle', anchor } },
  Annotation: {
    valid: { id: 'a1', author: 'agent', createdAt: 1, kind: 'suggestion', anchor, replacement: '새 문장' },
    invalid: { id: 'a1', author: 'agent', createdAt: 1, kind: 'reply', body: '부모가 없음' },
  },
  TaskRequest: { valid: { taskId: 't1', prompt: '요약해줘', scope: ['자료/'] }, invalid: { taskId: 't1', prompt: '' } },
  Progress: {
    valid: { taskId: 't1', seq: 0, kind: 'textEdit', uri: '기획.md', baseHash: 'abc', edits: [{ start: 0, end: 2, text: '안녕' }] },
    invalid: { taskId: 't1', seq: 0, kind: 'textEdit', uri: '기획.md', edits: [] },
  },
  ApprovalRequest: {
    valid: { approvalId: 'p1', taskId: 't1', toolName: 'write_file', summary: '기획.md 수정', input: { path: '기획.md' } },
    invalid: { approvalId: 'p1', taskId: 't1', toolName: 'write_file' },
  },
  ApprovalDecision: { valid: 'allow_once', invalid: 'maybe' },
  CommandInfo: {
    valid: { id: 'editor.insertText', title: '글 넣기', description: '', inputSchema: { type: 'object' } },
    invalid: { id: 'insertText', title: '글 넣기', description: '', inputSchema: {} },
  },
};
