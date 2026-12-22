import { expect, test } from 'vitest';
import { propertyKind } from '../../src/index';

test.each([
  ['title', '글', 'text'],
  ['count', 3, 'number'],
  ['done', false, 'checkbox'],
  ['day', '2026-12-22', 'date'],
  ['at', '2026-12-22T09:00', 'datetime'],
  ['names', ['가', '나'], 'list'],
  ['tags', ['가'], 'tags'],
  ['nested', { a: 1 }, null],
])('%s: %j → %s', (name, value, kind) => {
  expect(propertyKind(name, value)).toBe(kind);
});
