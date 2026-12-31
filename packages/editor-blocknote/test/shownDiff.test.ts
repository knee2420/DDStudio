import { expect, test } from 'vitest';
import { contribExtensions, fitsInline } from '../src/index';

const extensions = contribExtensions();
const table = (...rows: string[]) => ['| a | b |', '| --- | --- |', ...rows].join('\n');

test.each([
  ['글만 고친 문단', '옛 글', '새 글', true],
  ['글만 고친 항목 (들여 쓴 것)', '  - 옛 글', '  - 새 글', true],
  ['표의 칸', table('| 1 | 2 |'), table('| 1 | 3 |'), true],
  ['코드', '```ts\nconst a = 1\n```', '```ts\nconst a = 2\n```', true],
  ['줄만 바꾼 문단', '한 줄', '한\n줄', true],
  ['표에 줄을 더함', table('| 1 | 2 |'), table('| 1 | 2 |', '| 3 | 4 |'), false],
  ['서식만 바꿈', '같은 글', '**같은 글**', false],
  ['제목의 단계', '# 제목', '## 제목', false],
  ['할 일을 마침', '- [ ] 할 일', '- [x] 할 일', false],
  ['문단을 나눔', '하나 둘', '하나\n\n둘', false],
  ['그림', '![a](a.png)', '![a](b.png)', false],
])('%s', (_, before, after, fits) => {
  expect(fitsInline(before, after, extensions)).toBe(fits);
});
