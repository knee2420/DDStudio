import { describe, expect, it } from 'vitest';
import { indexMentions, MAX_MENTION_RESULTS, searchMentions } from '../src/headless/mentions';

describe('searchMentions', () => {
  it('빈 검색어에서는 입력 순서를 유지하며 최대 개수까지만 돌려준다', () => {
    const pool = Array.from({ length: 200 }, (_, i) => ({
      id: `folder/doc-${i}.md`,
      label: `doc-${i}.md`,
      description: 'folder',
    }));
    const indexed = indexMentions(pool);

    const results = searchMentions(indexed, '');
    expect(results).toHaveLength(MAX_MENTION_RESULTS);
    expect(results[0]?.id).toBe('folder/doc-0.md');
    expect(results[MAX_MENTION_RESULTS - 1]?.id).toBe(`folder/doc-${MAX_MENTION_RESULTS - 1}.md`);
  });

  it('이름 정확 일치 → 앞글자 일치 → 부분 일치 → 경로 일치 순으로 정렬한다', () => {
    const indexed = indexMentions([
      { id: '메모/잡다한파일.md', label: '잡다한파일.md', description: '메모' },
      { id: 'a/오늘의메모.md', label: '오늘의메모.md', description: 'a' },
      { id: 'b/메모장.md', label: '메모장.md', description: 'b' },
      { id: 'c/메모', label: '메모', description: 'c' },
    ]);

    expect(searchMentions(indexed, '메모').map((item) => item.id)).toEqual([
      'c/메모',
      'b/메모장.md',
      'a/오늘의메모.md',
      '메모/잡다한파일.md',
    ]);
  });

  it('공백으로 나눈 여러 검색어를 이름과 경로에 걸쳐 찾고 개수를 제한한다', () => {
    const indexed = indexMentions([
      { id: '1.project/회의록.md', label: '회의록.md', description: '1.project' },
      { id: '2.area/회의록.md', label: '회의록.md', description: '2.area' },
      { id: '1.project/메모.md', label: '메모.md', description: '1.project' },
    ]);

    expect(searchMentions(indexed, 'project 회의', 10).map((item) => item.id)).toEqual(['1.project/회의록.md']);
  });
});
