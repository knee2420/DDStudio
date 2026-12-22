import { expect, test } from 'vitest';
import { editTable, reopened } from '../editTable';

test('열 제목을 켠다. 저장하고 다시 열어도 같다', () => {
  const saved = editTable(() => ({ headerCols: 1 }));
  expect(saved).toContain('<th scope="row">');
  expect(reopened(saved)).toBe(saved);
});
