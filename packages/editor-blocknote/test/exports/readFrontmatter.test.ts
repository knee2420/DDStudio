import { describe, expect, test } from 'vitest';
import { readFrontmatter } from '../../src/index';

describe('readFrontmatter', () => {
  test('Markdown 맨 앞의 속성을 읽는다', () => {
    expect(readFrontmatter('---\ntitle: 가\ntags: [하나, 둘]\n---\n\n본문\n')).toEqual({ title: '가', tags: ['하나', '둘'] });
  });

  test.each(['본문\n', '본문\n\n---\ntitle: 가\n---\n', '---\na: [\n---\n'])('없거나 읽을 수 없으면 null: %j', (markdown) => {
    expect(readFrontmatter(markdown)).toBeNull();
  });
});
