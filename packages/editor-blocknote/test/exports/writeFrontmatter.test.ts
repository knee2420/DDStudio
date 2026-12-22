import { describe, expect, test } from 'vitest';
import { writeFrontmatter } from '../../src/index';

describe('writeFrontmatter', () => {
  test('넘긴 속성만 바꾸고 주석, 나머지 속성, 본문은 그대로 둔다', () => {
    const markdown = '---\ntitle: 가 # 주석\ndone: false\n---\n\n본문  _그대로_\n';
    expect(writeFrontmatter(markdown, { title: '나' })).toBe('---\ntitle: 나 # 주석\ndone: false\n---\n\n본문  _그대로_\n');
  });

  test('없던 문서에는 만들고, undefined면 지운다', () => {
    expect(writeFrontmatter('본문\n', { title: '가' })).toBe('---\ntitle: 가\n---\n\n본문\n');
    expect(writeFrontmatter('---\ntitle: 가\n---\n\n본문\n', { title: undefined })).toBe('본문\n');
  });

  test('읽을 수 없는 속성은 고치지 않고 오류를 낸다', () => {
    expect(() => writeFrontmatter('---\na: [\n---\n', { b: 1 })).toThrow(expect.objectContaining({ code: 'invalidFrontmatter' }));
  });
});
