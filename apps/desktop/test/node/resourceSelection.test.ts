import { describe, expect, it } from 'vitest';
import { buildWorkspacePathIndex, countCoveredFiles } from '../../src/sessions/common/workspacePathOrder';
import {
  buildSelectionLookup,
  getDirectorySelection,
  getExtraSelectedItems,
  isFileSelected,
  ofDocument,
  toggleDirectorySelection,
  toggleFileSelection,
} from '../../src/sessions/contrib/contextSources/common/resourceSelection';

describe('resourceSelection', () => {
  const index = buildWorkspacePathIndex([
    '루트.md',
    '1.프로젝트/개요.md',
    '1.프로젝트/A팀/일정.md',
    '1.프로젝트/A팀/예산.md',
    '1.프로젝트/B팀/계획.md',
    '2.보관/하위/기록.md',
  ]);

  it('최상위 디렉토리와 폴더별 직속 하위 디렉토리·직속 파일을 계층으로 색인한다', () => {
    expect(index.rootFolders.map((folder) => folder.id)).toEqual(['1.프로젝트/', '2.보관/']);
    expect(index.childFoldersByFolder.get('1.프로젝트')?.map((folder) => folder.id)).toEqual([
      '1.프로젝트/A팀/',
      '1.프로젝트/B팀/',
    ]);
    expect(index.directFilesByFolder.get('1.프로젝트')?.map((file) => file.id)).toEqual(['1.프로젝트/개요.md']);
    expect(index.directFilesByFolder.get('1.프로젝트/A팀')?.map((file) => file.id)).toEqual([
      '1.프로젝트/A팀/예산.md',
      '1.프로젝트/A팀/일정.md',
    ]);
    expect(index.childFoldersByFolder.get('2.보관')?.map((folder) => folder.id)).toEqual(['2.보관/하위/']);
    expect(index.directFilesByFolder.get('2.보관')).toBeUndefined();
  });

  it('상위 디렉토리를 체크하면 하위 디렉토리·파일 전체가 선택되고, 하위 일부를 해제하면 상위만 분리·부분선택된다', () => {
    const selected = toggleDirectorySelection([], index, '1.프로젝트', true);
    expect(selected).toHaveLength(1);
    expect(selected[0]).toMatchObject({ kind: 'folder', target: { uri: '1.프로젝트' } });
    expect(countCoveredFiles(index, selected)).toBe(4);

    const lookup1 = buildSelectionLookup(selected, index);
    expect(getDirectorySelection(lookup1, index, '1.프로젝트')).toMatchObject({ checked: true, indeterminate: false, selectedCount: 4, totalCount: 4 });
    expect(getDirectorySelection(lookup1, index, '1.프로젝트/A팀')).toMatchObject({ checked: true, indeterminate: false, selectedCount: 2, totalCount: 2 });
    expect(isFileSelected(lookup1, '1.프로젝트/A팀/일정.md')).toBe(true);

    // 깊은 파일 하나 해제 → 1.프로젝트와 A팀은 부분선택(-), B팀과 개요.md는 그대로 유지
    const withoutOneFile = toggleFileSelection(selected, index, '1.프로젝트/A팀/일정.md', false);
    expect(countCoveredFiles(index, withoutOneFile)).toBe(3);
    expect(withoutOneFile.map((item) => ({ kind: item.kind, uri: item.target.uri }))).toEqual([
      { kind: 'folder', uri: '1.프로젝트/B팀' },
      { kind: 'document', uri: '1.프로젝트/개요.md' },
      { kind: 'document', uri: '1.프로젝트/A팀/예산.md' },
    ]);

    const lookup2 = buildSelectionLookup(withoutOneFile, index);
    expect(getDirectorySelection(lookup2, index, '1.프로젝트')).toMatchObject({ checked: false, indeterminate: true, selectedCount: 3, totalCount: 4 });
    expect(getDirectorySelection(lookup2, index, '1.프로젝트/A팀')).toMatchObject({ checked: false, indeterminate: true, selectedCount: 1, totalCount: 2 });
    expect(getDirectorySelection(lookup2, index, '1.프로젝트/B팀')).toMatchObject({ checked: true, indeterminate: false, selectedCount: 1, totalCount: 1 });
    expect(isFileSelected(lookup2, '1.프로젝트/A팀/일정.md')).toBe(false);
    expect(isFileSelected(lookup2, '1.프로젝트/A팀/예산.md')).toBe(true);

    // 해제했던 파일을 다시 체크 → 상위 1.프로젝트 폴더 1개로 다시 접힘
    const restored = toggleFileSelection(withoutOneFile, index, '1.프로젝트/A팀/일정.md', true);
    expect(restored).toHaveLength(1);
    expect(restored[0]).toMatchObject({ kind: 'folder', target: { uri: '1.프로젝트' } });
  });

  it('상위 디렉토리가 체크된 상태에서 하위 디렉토리 하나만 해제할 수 있다', () => {
    const selected = toggleDirectorySelection([], index, '1.프로젝트', true);
    const withoutTeamB = toggleDirectorySelection(selected, index, '1.프로젝트/B팀', false);
    expect(countCoveredFiles(index, withoutTeamB)).toBe(3);

    const lookup = buildSelectionLookup(withoutTeamB, index);
    expect(getDirectorySelection(lookup, index, '1.프로젝트')).toMatchObject({ checked: false, indeterminate: true, selectedCount: 3, totalCount: 4 });
    expect(getDirectorySelection(lookup, index, '1.프로젝트/A팀')).toMatchObject({ checked: true, indeterminate: false, selectedCount: 2, totalCount: 2 });
    expect(getDirectorySelection(lookup, index, '1.프로젝트/B팀')).toMatchObject({ checked: false, indeterminate: false, selectedCount: 0, totalCount: 1 });

    // 부분 선택된 상위 디렉토리를 다시 해제하면 하위 선택도 모두 비워진다
    const cleared = toggleDirectorySelection(withoutTeamB, index, '1.프로젝트', false);
    expect(cleared).toEqual([]);
  });

  it('루트에 고정된 개별 문서만 기타 선택 항목으로 남긴다', () => {
    const items = [
      ofDocument('루트.md'),
      ...toggleDirectorySelection([], index, '1.프로젝트/A팀', true),
    ];
    expect(getExtraSelectedItems(items, index).map((item) => item.target.uri)).toEqual(['루트.md']);
  });

  it('빈 하위 폴더가 섞인 디렉토리에서도 빈 폴더를 색인하고 체크·부분선택·복원을 정확히 계산한다', () => {
    const withEmpty = buildWorkspacePathIndex(
      ['99.작업/템플릿/회의판.canvas', '99.작업/기타.md'],
      ['99.작업/템플릿/A1', '99.작업/템플릿/A2'],
    );
    expect(withEmpty.childFoldersByFolder.get('99.작업/템플릿')?.map((folder) => folder.id)).toEqual([
      '99.작업/템플릿/A1/',
      '99.작업/템플릿/A2/',
    ]);
    expect(withEmpty.folderCounts.get('99.작업/템플릿/A1')).toBe(0);

    // 전체 체크 후 빈 폴더 A1만 해제 → 상위 템플릿은 파일 수가 1/1이라도 partial(-)이어야 한다
    const all = toggleDirectorySelection([], withEmpty, '99.작업/템플릿', true);
    const withoutA1 = toggleDirectorySelection(all, withEmpty, '99.작업/템플릿/A1', false);
    const lookup1 = buildSelectionLookup(withoutA1, withEmpty);
    expect(getDirectorySelection(lookup1, withEmpty, '99.작업/템플릿')).toMatchObject({
      checked: false,
      indeterminate: true,
      selectedCount: 1,
      totalCount: 1,
    });
    expect(getDirectorySelection(lookup1, withEmpty, '99.작업/템플릿/A1')).toMatchObject({ checked: false, indeterminate: false });
    expect(getDirectorySelection(lookup1, withEmpty, '99.작업/템플릿/A2')).toMatchObject({ checked: true, indeterminate: false });

    // A1을 다시 체크하면 상위 템플릿 폴더 1개로 다시 접힌다
    const restored = toggleDirectorySelection(withoutA1, withEmpty, '99.작업/템플릿/A1', true);
    expect(restored).toHaveLength(1);
    expect(restored[0]).toMatchObject({ kind: 'folder', target: { uri: '99.작업/템플릿' } });

    // 빈 폴더 A1 하나만 단독 체크 → 상위 템플릿은 파일 수가 0이어도 partial(-)이어야 한다
    const onlyA1 = toggleDirectorySelection([], withEmpty, '99.작업/템플릿/A1', true);
    const lookup2 = buildSelectionLookup(onlyA1, withEmpty);
    expect(getDirectorySelection(lookup2, withEmpty, '99.작업/템플릿')).toMatchObject({ checked: false, indeterminate: true });
    expect(getDirectorySelection(lookup2, withEmpty, '99.작업/템플릿/A1')).toMatchObject({ checked: true, indeterminate: false });
  });
});
