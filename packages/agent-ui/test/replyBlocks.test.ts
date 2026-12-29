import { expect, it } from 'vitest';
import { sectionOf } from '../src/headless/replyBlocks';

const reply = '앞말\n\n## 하나\n\n글\n\n### 안\n\n속\n\n```\n## 코드\n```\n\n## 둘\n\n끝';
it('제목부터 같거나 큰 제목 앞까지 준다', () => {
  expect(sectionOf(reply, 0)).toBe('## 하나\n\n글\n\n### 안\n\n속\n\n```\n## 코드\n```');
  expect(sectionOf(reply, 1)).toContain('### 안');
  expect(sectionOf(reply, 2)).toBe('## 둘\n\n끝');
  expect(sectionOf(reply, 3)).toBe('');
});
