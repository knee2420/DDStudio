import { describe, expect, it } from 'vitest';
import { resolveTabScreen, toggleTabSelection } from '../../src/sessions/contrib/contextSources/common/tabSelection';

describe('tabSelection', () => {
  const open = ['보고.md', '메모.md', '인박스.base'];

  it('mode에 따라 알릴 탭 목록과 활성 탭을 계산한다', () => {
    expect(resolveTabScreen(open, '메모.md', { mode: 'open', uris: [] })).toEqual({
      activeDocument: '메모.md',
      openDocuments: ['보고.md', '메모.md', '인박스.base'],
    });
    expect(resolveTabScreen(open, '메모.md', { mode: 'active', uris: [] })).toEqual({
      activeDocument: '메모.md',
      openDocuments: ['메모.md'],
    });
    expect(resolveTabScreen(open, '메모.md', { mode: 'off', uris: [] })).toEqual({
      activeDocument: null,
      openDocuments: [],
    });
    expect(resolveTabScreen(open, '메모.md', { mode: 'picked', uris: ['보고.md', '닫힌문서.md'] })).toEqual({
      activeDocument: null,
      openDocuments: ['보고.md'],
    });
  });

  it('개별 탭을 토글하면 picked 모드로 전환되며 체크 상태가 정확히 바뀐다', () => {
    const unchecked = toggleTabSelection(open, '인박스.base', { mode: 'open', uris: [] }, '인박스.base', false);
    expect(unchecked).toEqual({ mode: 'picked', uris: ['보고.md', '메모.md'] });
    expect(resolveTabScreen(open, '인박스.base', unchecked)).toEqual({
      activeDocument: null,
      openDocuments: ['보고.md', '메모.md'],
    });

    const rechecked = toggleTabSelection(open, '인박스.base', unchecked, '인박스.base', true);
    expect(rechecked).toEqual({ mode: 'picked', uris: ['보고.md', '메모.md', '인박스.base'] });
  });
});
