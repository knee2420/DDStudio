import { describe, expect, it } from 'vitest';
import { buildWorkspacePathIndex } from '../../src/sessions/common/workspacePathOrder';
import {
  buildExplorerContextDecorations,
  buildTabContextDecorations,
} from '../../src/sessions/contrib/contextSources/common/contextDecorations';
import {
  toggleDirectorySelection,
  toggleFileSelection,
} from '../../src/sessions/contrib/contextSources/common/resourceSelection';
import { createContextItem, type SentContext } from '../../src/sessions/services/contextSources/common/contextSources';
import { mergeDecoration } from '../../src/workbench/services/decorations/common/decorations';
import { mergeTabDecoration } from '../../src/workbench/services/tabDecorations/common/tabDecorations';

const folder = (uri: string) =>
  createContextItem({ kind: 'folder', role: 'material', target: { uri, sourceId: null, snapshotId: null, anchor: null, label: uri } });
const doc = (uri: string, change: Partial<Parameters<typeof createContextItem>[0]> = {}) =>
  createContextItem({ kind: 'document', role: 'edit', target: { uri, sourceId: null, snapshotId: null, anchor: null, label: uri }, ...change });

const baseSent = (over: Partial<SentContext> = {}): SentContext => ({
  items: [],
  onlyPicked: false,
  activeDocument: null,
  openDocuments: [],
  openPages: [],
  web: 'off',
  notes: [],
  ...over,
});

describe('contextDecorations', () => {
  it('전체 폴더 선택 시 agentInherit=true로 하위 상속되고, 1개만 해제하면 상위 폴더가 partial로 바뀐다', () => {
    const index = buildWorkspacePathIndex([
      '0.인박스/개린/메모.md',
      '0.인박스/회의록/주간.md',
      '0.인박스/대시보드.md',
      '0.인박스/인박스.base',
    ]);

    const allSelected = toggleDirectorySelection([], index, '0.인박스', true);
    const explorerAll = buildExplorerContextDecorations(baseSent({ items: allSelected }), []);
    expect(explorerAll.get('0.인박스')).toEqual({
      agent: 'context',
      agentInherit: true,
      agentLabel: '에이전트가 볼 리소스 · 재료',
    });
    expect(explorerAll.get('0.인박스')?.tone).toBeUndefined();

    const withoutBase = toggleFileSelection(allSelected, index, '0.인박스/인박스.base', false);
    const explorerPartial = buildExplorerContextDecorations(baseSent({ items: withoutBase }), []);
    expect(explorerPartial.get('0.인박스')).toEqual({
      agent: 'partial',
      agentLabel: '하위 일부 선택됨',
    });
    expect(explorerPartial.get('0.인박스/개린')).toMatchObject({ agent: 'context', agentInherit: true });
    expect(explorerPartial.get('0.인박스/회의록')).toMatchObject({ agent: 'context', agentInherit: true });
    expect(explorerPartial.get('0.인박스/대시보드.md')).toMatchObject({ agent: 'context', agentInherit: undefined });
    expect(explorerPartial.get('0.인박스/인박스.base')).toBeUndefined();
  });

  it('탭 바 표시는 탭 체크박스 상태와 1:1로 연동되며 리소스 폴더 선택에 영향받지 않는다', () => {
    const tabDecorations = buildTabContextDecorations(
      baseSent({
        items: [folder('0.인박스')],
        activeDocument: null,
        openDocuments: ['새로만든문서.md'],
      }),
      [],
      ['새로만든문서.md', '0.인박스/인박스.base'],
    );

    expect(tabDecorations.get('새로만든문서.md')).toEqual({
      agent: 'context',
      label: '에이전트에게 알리는 탭',
    });
    // 0.인박스 리소스가 켜져 있어도 탭 체크박스가 꺼져 있으면 탭 바 보라색은 꺼진다
    expect(tabDecorations.get('0.인박스/인박스.base')).toBeUndefined();
  });

  it('입력창 조각(IComposerContext.items)은 탐색기와 해당 열린 탭 모두에 반영되고, 이것만 보기(use: only)가 우선한다', () => {
    const sent = baseSent({
      items: [folder('3.자료')],
      activeDocument: '보고.md',
      openDocuments: ['보고.md', '집중.md'],
    });
    const chips = [doc('집중.md', { role: 'material', use: 'only' })];

    const explorer = buildExplorerContextDecorations(sent, chips);
    expect(explorer.get('3.자료')).toBeUndefined();
    expect(explorer.get('집중.md')).toMatchObject({ agent: 'context' });

    const tabs = buildTabContextDecorations(sent, chips, ['보고.md', '집중.md']);
    expect(tabs.get('보고.md')).toBeUndefined();
    expect(tabs.get('집중.md')).toEqual({
      agent: 'context',
      label: '에이전트에게 알리는 탭 · 이번 메시지에 붙인 항목',
    });
  });

  it('mergeDecoration은 active > context > partial 우선순위와 버전·승인 표시 공존을 지킨다', () => {
    const version = { tone: 'warning' as const, letter: 'M', label: '수정됨' };
    const review = { tone: 'info' as const, badge: '2', label: '승인 대기 2곳' };
    const partial = { agent: 'partial' as const, agentLabel: '하위 일부 선택됨' };
    const active = { agent: 'active' as const, agentLabel: '에이전트가 읽는 중' };

    const merged = mergeDecoration(mergeDecoration(mergeDecoration(version, review), active), partial);
    expect(merged).toEqual({
      tone: 'info',
      letter: 'M',
      badge: '2',
      label: '승인 대기 2곳 · 수정됨',
      agent: 'active',
      agentLabel: '하위 일부 선택됨 · 에이전트가 읽는 중',
    });
  });

  it('mergeTabDecoration은 active > context 우선순위를 지키고 설명을 잇는다', () => {
    const merged = mergeTabDecoration(
      { agent: 'active', label: '에이전트가 고치는 중' },
      { agent: 'context', label: '에이전트에게 알리는 탭' },
    );
    expect(merged).toEqual({
      agent: 'active',
      label: '에이전트에게 알리는 탭 · 에이전트가 고치는 중',
    });
  });
});
