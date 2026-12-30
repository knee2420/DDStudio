import type { ConversationSummary } from 'agent-ui';
import { describe, expect, it } from 'vitest';
import { contextOfPlace, toInlineSession } from '../../src/sessions/contrib/chat/common/inlineSession';
import { closeTab, frontOf, MAIN_TAB, MAX_TABS, NO_TABS, previousTab, showTab } from '../../src/sessions/contrib/chat/common/sessionTabs';

describe('대화 탭', () => {
  const show = (...keys: string[]) => keys.reduce(showTab, NO_TABS);
  it('첫 탭은 그대로 두고 뒤에 놓는다. 다시 보아도 차례는 바뀌지 않는다', () => {
    const state = show('가', '나', '가');
    expect(state.open).toEqual(['가', '나']);
    expect([frontOf(state), previousTab(state)]).toEqual(['가', '나']);
    expect(closeTab(state, MAIN_TAB)).toBe(state);
  });
  it('보던 탭을 닫으면 바로 앞에 보던 것으로, 다 닫으면 첫 탭으로 간다', () => {
    const state = closeTab(show('가', '나'), '나');
    expect(frontOf(state)).toBe('가');
    expect(frontOf(closeTab(state, '가'))).toBe(MAIN_TAB);
    expect(previousTab(closeTab(state, '가'))).toBeNull();
  });
  it('여덟을 넘으면 가장 오래 보지 않은 것을 치운다', () => {
    const state = show('1', '2', '3', '4', '5', '6', '7', '1', '8');
    expect(state.open).toHaveLength(MAX_TABS - 1);
    expect(state.open).toEqual(['1', '3', '4', '5', '6', '7', '8']);
  });
});

describe('자리에 붙은 세션', () => {
  const place = { uri: '글.md', sourceId: null, snapshotId: null, anchor: { kind: 'quote' as const, exact: '매출', prefix: '', suffix: '' }, label: '글' };
  const item = (change: Partial<ConversationSummary> = {}, state = 'done'): ConversationSummary => ({ id: 'c', title: '고쳐', archived: false, phase: 'idle', updatedAt: 0, pinned: false, unread: false, kind: 'inline', parentId: '', targetUri: '글.md', metadata: { place, work: 'ask.edit', key: null, state }, ...change });
  const quiet = { isAsking: false, waiting: 0, isLost: false };
  it('상태를 하나로 정한다. 돌지 않는데 돌던 표시가 남았으면 끊긴 것이다', () => {
    expect(toInlineSession(item(), quiet)).toMatchObject({ status: 'done', isMarked: true, uri: '글.md' });
    expect(toInlineSession(item({}, 'running'), quiet)?.status).toBe('interrupted');
    expect(toInlineSession(item({ phase: 'running' }, 'running'), quiet)?.status).toBe('running');
    expect(toInlineSession(item(), { ...quiet, waiting: 2 })?.status).toBe('needs_review');
    expect(toInlineSession(item({ phase: 'running' }), { ...quiet, isAsking: true })?.status).toBe('awaiting_approval');
  });
  it('보통의 대화나 모르는 모양이면 없다', () => {
    expect(toInlineSession(item({ kind: 'chat' }), quiet)).toBeNull();
    expect(toInlineSession(item({ metadata: {} }), quiet)).toBeNull();
  });
  it('이어 시킬 때 자리를 고칠 곳으로 준다', () => {
    expect(contextOfPlace('c', place)).toMatchObject({ kind: 'selection', role: 'edit', preview: '매출', target: place });
    expect(contextOfPlace('c', { ...place, uri: null, sourceId: 's', anchor: null })).toMatchObject({ kind: 'source', role: 'material' });
  });
});
