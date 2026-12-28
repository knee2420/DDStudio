import type { ContractName } from '../src/index';

const anchor = { kind: 'page', parts: [{ page: 3, region: { x: 0.1, y: 0.2, width: 0.5, height: 0.1 } }] };
const target = { uri: '자료/시장조사.pdf', anchor, label: '시장조사 · 3쪽' };
const limits = { minutes: 60, rounds: 5 };

/** 올바른 예시와 일부러 틀린 예시. 자주 틀리는 것만 둔다 */
export const EXAMPLES = {
  Anchor: { valid: anchor, invalid: { kind: 'page', parts: [{ page: 0, region: { x: 0.1, y: 0.2, width: 0.5, height: 0.1 } }] } },
  Target: { valid: target, invalid: { uri: '가.md' } },
  ErrorShape: { valid: { code: 'conflict', message: '파일이 바뀌었습니다' }, invalid: { code: 'oops', message: '' } },
  TaskRequest: {
    valid: {
      taskId: 't1',
      conversationId: 'c1',
      prompt: '요약해줘',
      context: [],
      activeDocument: '기획.md',
      openDocuments: ['기획.md'],
      snapshotIds: [],
      allowed: [],
      scope: { uris: [], sourceIds: [], web: 'ask' },
      permission: 'ask',
      limits,
      previousReview: [],
      resume: false,
    },
    invalid: { taskId: '', prompt: '요약해줘' },
  },
  Activity: {
    valid: { callId: 'k1', seq: 1, taskId: 't1', agentId: 'a1', command: 'document.read', target, status: 'running', text: '시장조사 읽는 중', items: [], at: 1 },
    invalid: { callId: 'k1', status: 'sleeping' },
  },
  EditOperation: { valid: { op: 'replaceText', nodeId: 'b1', find: '고객', replace: '사용자', nth: 1 }, invalid: { op: 'replaceText', nodeId: 'b1', find: '' } },
  CommandInfo: {
    valid: { id: 'document.read', title: '문서 읽기', description: '', inputSchema: {}, outputSchema: {}, callers: ['agent'], access: 'read', long: false, say: { doing: '읽는 중', done: '읽음' } },
    invalid: { id: 'document.read', title: '문서 읽기', description: '', callers: ['robot'] },
  },
} satisfies Partial<Record<ContractName, { valid: unknown; invalid: unknown }>>;
export type ExampleName = keyof typeof EXAMPLES;
