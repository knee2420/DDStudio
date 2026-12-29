import { expect, it } from 'vitest';
import { sameEntries } from '../../src/base/common/collections';

it('열쇠와 값이 같으면 다른 객체여도 같다고 본다', () => {
  const mark = () => ({ tone: 'warning', letter: 'M', label: '고침' });
  expect(sameEntries(new Map([['가.md', mark()]]), new Map([['가.md', mark()]]))).toBe(true);
  expect(sameEntries(new Map(), new Map())).toBe(true);
});

it('하나라도 다르면 다르다고 본다', () => {
  const base = new Map<string, object>([['가.md', { letter: 'M' }]]);
  expect(sameEntries(base, new Map<string, object>([['가.md', { letter: 'A' }]]))).toBe(false);
  expect(sameEntries(base, new Map<string, object>([['나.md', { letter: 'M' }]]))).toBe(false);
  expect(sameEntries(base, new Map<string, object>([['가.md', { letter: 'M', badge: '1' }]]))).toBe(false);
  expect(sameEntries(base, new Map())).toBe(false);
});
