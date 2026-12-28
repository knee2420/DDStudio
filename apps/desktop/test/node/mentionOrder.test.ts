import { describe, expect, it } from 'vitest';
import { buildWorkspacePathIndex, countCoveredFiles, orderWorkspacePaths } from '../../src/sessions/common/workspacePathOrder';

describe('workspacePathOrder', () => {
  it('활성 문서 → 열린 탭 → 최근 문서 → 상위 폴더 → 나머지 파일 순으로 중복 없이 정렬한다', () => {
    const uris = [
      '0.inbox/note.md',
      '1.project/sub/spec.md',
      '2.area/plan.outline',
      '3.resource/ref.md',
      'root.md',
    ];
    const index = buildWorkspacePathIndex(uris);

    const ordered = orderWorkspacePaths(index, {
      activeUri: '2.area/plan.outline',
      tabUris: ['2.area/plan.outline', '1.project/sub/spec.md', null, 'deleted.md'],
      recentUris: ['3.resource/ref.md', '2.area/plan.outline', 'ghost.md'],
    });

    expect(ordered.map((entry) => entry.id)).toEqual([
      '2.area/plan.outline',
      '1.project/sub/spec.md',
      '3.resource/ref.md',
      '0.inbox/',
      '1.project/',
      '2.area/',
      '3.resource/',
      '1.project/sub/',
      '0.inbox/note.md',
      'root.md',
    ]);
  });

  it('폴더별 하위 파일 수를 한 번에 집계하고, 겹치는 폴더를 골라도 중복 없이 센다', () => {
    const uris = [
      '1.project/a.md',
      '1.project/sub/b.md',
      '1.project/sub/c.outline',
      '2.area/d.md',
    ];
    const index = buildWorkspacePathIndex(uris);

    expect(index.folderCounts.get('1.project')).toBe(3);
    expect(index.folderCounts.get('1.project/sub')).toBe(2);
    expect(index.folderCounts.get('2.area')).toBe(1);

    expect(
      countCoveredFiles(index, [
        { kind: 'folder', target: { uri: '1.project' } },
        { kind: 'folder', target: { uri: '1.project/sub' } },
        { kind: 'document', target: { uri: '1.project/a.md' } },
        { kind: 'source', target: { uri: null } },
      ]),
    ).toBe(4);
  });
});
