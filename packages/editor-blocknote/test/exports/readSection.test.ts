import { expect, test } from 'vitest';
import { readSection } from '../../src/index';

const DOC = '# 하나\n\n## 준비\n\n가 ^first\n\n# 둘\n\n## 준비\n\n나\n\n- 다 ^item\n  - 라\n- 마\n\n> 바\n\n^quote\n';
const read = (heading: string) => readSection(DOC, { target: '', heading });

test('제목의 길을 따라 겹친 제목을 가린다', () => {
  expect(read('준비')).toContain('가');
  expect(read('둘#준비')).toMatch(/^## 준비\n\n나/);
  expect(read('셋#준비')).toBeNull();
});
test('이름을 적은 블록만 읽고 이름은 뺀다', () => {
  expect(read('^first')).toBe('가');
  expect(read('^item')).toBe('- 다 ^item\n  - 라');
  expect(read('^quote')).toBe('> 바');
  expect(read('^none')).toBeNull();
});
