import type { ChatMessage } from 'agent-ui';
import type { Activity, Claim, Evaluation, TodoItem } from 'contracts';
import { describe, expect, it } from 'vitest';
import { countColors } from '../../src/platform/native/common/countColors';
import { extractorFor } from '../../src/editor/common/textExtractors';
import { pairFootnotes } from '../../src/sessions/contrib/evaluation/node/compareMethods/footnotesPair';
import { historyOf } from '../../src/sessions/contrib/chat/common/conversationCodec';
import { mergeTodos, whatIsLeft, type FinishCheck } from '../../src/sessions/contrib/plan/common/whatIsLeft';

const nothing: FinishCheck = { todos: [], agents: [], jobs: [], activities: [], claims: [], evaluation: null };
const row = (command: string, seq: number, uri = '글.md'): Activity => ({ callId: `c${seq}`, parentCallId: null, seq, taskId: 't', agentId: 'main', command, stage: null, target: { uri, sourceId: null, snapshotId: null, anchor: null, label: uri }, status: 'done', done: null, total: null, text: '', items: [], ask: null, reason: null, at: seq });
const todo = (id: string, status: TodoItem['status'], reason: string | null = null): TodoItem => ({ id, text: id, status, reason });
const notes = (check: Partial<FinishCheck>) => whatIsLeft({ ...nothing, ...check }).map(({ note }) => note);

it('앞 대화: 시작도 전에 멈춘 부탁은 빼고, 조금이라도 한 것과 실패한 것과 이어 한 것은 남긴다', () => {
  const extra = (resume: string | null) => ({ permission: 'ask', web: 'ask', context: [], claimId: null, resume, limits: null });
  const pair = (id: string, end: 'done' | 'cancelled' | 'failed', parts: ChatMessage['parts'], resume: string | null = null): ChatMessage[] => [
    { id: `u-${id}`, parentId: null, role: 'user', parts: [{ type: 'text', text: id }], extra: extra(resume) },
    { id: `a-${id}`, parentId: `u-${id}`, role: 'assistant', parts, end },
  ];
  const said = (...messages: ChatMessage[][]) => historyOf(messages.flat(), (callId) => callId !== 'rules').filter(({ role }) => role === 'user').map(({ text }) => text);
  expect(said(
    pair('거둠', 'cancelled', []), pair('생각만', 'cancelled', [{ type: 'tool', callId: 'rules' }, { type: 'reasoning', text: '음' }]),
    pair('쓰다 멈춤', 'cancelled', [{ type: 'text', text: '반' }]), pair('읽다 멈춤', 'cancelled', [{ type: 'tool', callId: 'c' }]),
    pair('실패', 'failed', []), pair('다 함', 'done', [{ type: 'text', text: '답' }]),
  )).toEqual(['쓰다 멈춤', '읽다 멈춤', '실패', '다 함']);
  expect(said(pair('처음', 'cancelled', []), pair('이어서', 'done', [{ type: 'text', text: '답' }], 't1'))).toEqual(['처음', '이어서']);
});

describe('끝내도 되는지', () => {
  it('할 일과 보조', () => {
    expect(notes({ todos: [todo('a', 'done'), todo('b', 'doing'), todo('c', 'dropped'), todo('d', 'dropped', '없음')] })).toEqual(['끝나지 않은 할 일', '하지 않기로 한 까닭이 없음']);
    expect(notes({ agents: [{ agentId: 'main', parentId: null, name: '', kind: '', status: 'working' }, { agentId: 'x', parentId: 'main', name: '보조 1', kind: '', status: 'working' }] })).toEqual(['아직 하는 보조']);
  });
  it('고친 문서는 그 뒤에 다시 봐야 한다', () => {
    const edit = row('document.applyBlocks', 2);
    expect(notes({ activities: [row('document.read', 1), edit] })).toEqual(['고치고 다시 읽지 않음']);
    expect(notes({ activities: [edit, row('document.capture', 3, '다른.md')] })).toEqual(['고치고 다시 읽지 않음']);
    expect(notes({ activities: [edit, row('document.capture', 3)] })).toEqual([]);
  });
  it('근거와 평가', () => {
    const claim: Claim = { claimId: 'k', taskId: 't', target: row('', 0).target!, quote: '', text: '셋이다', needs: true, why: '', blanks: [], falseIf: null, state: 'open' };
    expect(notes({ claims: [claim, { ...claim, needs: false }, { ...claim, state: 'given_up' }] })).toEqual(['판정 없는 주장']);
    const evaluation: Evaluation = { evaluationId: 'e', taskId: 't', criteria: [], show: 'list', rounds: [] };
    const round = { number: 1, passed: 0, total: 0, gaps: [], change: null, imageId: null };
    expect(notes({ evaluation })).toEqual(['기준만 짜고 평가하지 않음']);
    const activities = [row('evaluation.save', 1), row('document.applyBlocks', 2), row('document.read', 3)];
    expect(notes({ evaluation: { ...evaluation, rounds: [round] }, activities })).toEqual(['마지막 평가 뒤에 고친 것이 있음']);
  });
  it('목록에서 빠뜨린 할 일은 남는다', () => expect(mergeTodos([todo('a', 'todo'), todo('b', 'todo')], [todo('b', 'done')]).map(({ id, status }) => `${id} ${status}`)).toEqual(['b done', 'a todo']));
});

it('각주의 짝. 코드 안의 것은 세지 않는다', () => {
  expect(pairFootnotes('가[^1] 나[^2] `[^9]`\n\n```\n[^8]\n```\n\n[^1]: 하나\n[^3]: 셋\n')).toEqual({ paired: ['1'], noNote: ['2'], noMark: ['3'] });
});
it('글이 잇는 문서', () => {
  expect(extractorFor('글.md')!('[[가|보기]] [wikilink target="폴더/나"] [다](%EB%8B%A4.md) [밖](https://a.b)').links.map(({ target }) => target)).toEqual(['가', '폴더/나', '%EB%8B%A4.md']);
});
it('많이 쓴 색부터', () => {
  const red = [0, 0, 250, 255]; const nearRed = [0, 0, 254, 255]; const white = [255, 255, 255, 255];
  expect(countColors(new Uint8Array([...red, ...nearRed, ...white, 9, 9, 9, 0]), 2)).toEqual([{ color: '#fc0000', share: 2 / 3 }, { color: '#ffffff', share: 1 / 3 }]);
});
