import { TaskRequest } from 'contracts';
import { describe, expect, it } from 'vitest';
import { ToolScope } from '../../src/platform/agentTasks/common/toolScope';
import { SentExtra } from '../../src/sessions/contrib/chat/common/chatService';
import { combineContributions, createContextItem, isSameScope, relinkPages, toRequestContext, type SentContext } from '../../src/sessions/services/contextSources/common/contextSources';

const doc = (uri: string, change: object = {}) => createContextItem({ kind: 'document', role: 'material', target: { uri, sourceId: null, snapshotId: null, anchor: null, label: uri }, ...change });
const screen = { activeDocument: 'a.md', openDocuments: ['a.md', 'b.md'] };
const scopeOf = (sent: SentContext, chips = [] as ReturnType<typeof doc>[]) =>
  new ToolScope(TaskRequest.parse({ taskId: 't', conversationId: 'c', prompt: 'x', snapshotIds: [], claimId: null, allowed: [], permission: 'ask', limits: { minutes: 1, rounds: 1 }, previousReview: [], resume: false, ...toRequestContext(sent, chips) }), [], false);
const seen = (scope: ToolScope, ...uris: string[]) => uris.filter((uri) => scope.canRead(uri));

describe('볼 것 합치기', () => {
  it('아무것도 좁히지 않으면 폴더 전체를 본다', () => {
    const scope = scopeOf(combineContributions([{ screen }, { items: [doc('자료/c.md')] }, { web: 'ask' }], []));
    expect(seen(scope, 'a.md', '자료/c.md', '밖.md')).toEqual(['a.md', '자료/c.md', '밖.md']);
  });
  it('「고른 것만」이면 고른 것과 알린 탭만 보고, 고른 것이 없으면 아무것도 못 본다', () => {
    const scope = scopeOf(combineContributions([{ screen }, { items: [doc('자료')], onlyPicked: true }], []));
    expect(seen(scope, 'a.md', 'b.md', '자료/c.md', '밖.md')).toEqual(['a.md', 'b.md', '자료/c.md']);
    expect(seen(scopeOf(combineContributions([{ onlyPicked: true }], [])), 'a.md', '밖.md')).toEqual([]);
  });
  it('알린 탭과 붙인 문서는 모두 고칠 수 있다', () => {
    const scope = scopeOf(combineContributions([{ screen }, { items: [doc('c.md')], onlyPicked: true }], []));
    scope.requireEdit('a.md', { onlyAdds: false });
    scope.requireEdit('c.md', { onlyAdds: false });
    expect(() => scope.requireEdit('밖.md', { onlyAdds: false })).toThrow('범위에 없는 문서');
  });
  it('조각의 「이것만 보기」가 걸어 둔 것을 이긴다', () => {
    const request = toRequestContext(combineContributions([{ screen }, { items: [doc('c.md')] }], []), [doc('b.md', { use: 'only' })]);
    expect(request).toMatchObject({ activeDocument: null, openDocuments: ['b.md'], scope: { uris: ['b.md'], onlyListed: true } });
    expect(request.context.map(({ target }) => target.uri)).toEqual(['b.md']);
  });
  it('같은 것을 조각으로도 붙이면 조각의 쓰임을 따른다', () => {
    const { context } = toRequestContext(combineContributions([{ items: [doc('c.md')] }], []), [doc('c.md', { role: 'edit' })]);
    expect(context.map(({ role }) => role)).toEqual(['edit']);
  });
  it('화면이나 웹을 두 출처가 내놓으면 알린다. 웹을 맡은 출처가 없으면 보내지 않는다', () => {
    expect(() => combineContributions([{ web: 'on' }, { web: 'off' }], [])).toThrow('둘');
    expect(combineContributions([], []).web).toBe('off');
  });
});

describe('다시 시킬 때', () => {
  const page = (tabId: string, address: string, change: object = {}) => ({ tabId, address, title: address, shown: false, ...change });
  it('웹 탭을 새로 열었으면 같은 주소의 탭에 다시 잇고, 없으면 닫힌 것으로 뺀다', () => {
    const now = page('new', 'https://a.com', { shown: true });
    const gone = page('old2', 'https://b.com');
    expect(relinkPages([page('old', 'https://a.com'), gone], [now])).toEqual({ pages: [now], closed: [gone] });
  });
  it('번호가 그대로인 탭은 주소가 바뀌어도 그 탭이고, 같은 주소의 다른 탭에 빼앗기지 않는다', () => {
    const open = [page('kept', 'https://a.com/next'), page('other', 'https://a.com')];
    expect(relinkPages([page('kept', 'https://a.com')], open).pages).toEqual([open[0]]);
    const twins = [page('1', 'https://a.com'), page('2', 'https://a.com')];
    expect(relinkPages([page('old', 'https://a.com'), page('1', 'https://a.com')], twins).pages.map(({ tabId }) => tabId)).toEqual(['2', '1']);
  });
  it('조각의 번호나 탭의 번호만 다르면 같은 범위이고, 고른 것이 다르면 다른 범위다', () => {
    const sent = (tabId: string, uri: string) => combineContributions([{ screen: { ...screen, openPages: [page(tabId, 'https://a.com')] } }, { items: [doc(uri)] }], []);
    expect(isSameScope(sent('old', 'c.md'), sent('new', 'c.md'))).toBe(true);
    expect(isSameScope(sent('old', 'c.md'), sent('new', 'd.md'))).toBe(false);
  });
});

it('옛 메시지와 옛 일의 기록도 읽힌다', () => {
  expect(SentExtra.parse({ context: [], permission: 'ask', web: 'off' })).toMatchObject({ sent: null, web: 'off' });
  expect(TaskRequest.shape.scope.parse({ uris: [], sourceIds: [], web: 'ask' }).onlyListed).toBe(false);
});
