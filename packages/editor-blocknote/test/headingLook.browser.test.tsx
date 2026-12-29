import { expect, test } from 'vitest';
import { openEditor } from './openEditor';

test('제목의 처음 모양은 BlockNote의 기본과 같다', async () => {
  const { container } = await openEditor([1, 2, 3, 4, 5, 6].map((level) => `${'#'.repeat(level)} 제목`).join('\n\n'));
  const headings = [...container.querySelectorAll('[data-content-type="heading"]')].map((element) => getComputedStyle(element));
  expect(headings.map(({ fontSize }) => Number.parseFloat(fontSize).toFixed(1))).toEqual(['48.0', '32.0', '20.8', '16.0', '14.4', '12.8']);
  expect(headings.every(({ fontWeight, paddingTop }) => fontWeight === '700' && paddingTop === '18px')).toBe(true);
});
