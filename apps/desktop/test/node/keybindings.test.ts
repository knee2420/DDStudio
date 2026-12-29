import { expect, it } from 'vitest';

// 단축키는 기능마다 자기 파일에 적으므로, 겹치는지는 모아 봐야 안다
const files = import.meta.glob<string>('../../src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });

it('단축키 하나에 일 하나', () => {
  const uses = new Map<string, string[]>();
  for (const [path, text] of Object.entries(files)) for (const [, keys] of text.matchAll(/keybinding: '((?:[^'\\]|\\.)+)'/g)) uses.set(keys!, [...(uses.get(keys!) ?? []), path.split('/').at(-1)!]);
  expect(uses.size).toBeGreaterThan(20);
  expect([...uses].filter(([, paths]) => paths.length > 1)).toEqual([]);
});
