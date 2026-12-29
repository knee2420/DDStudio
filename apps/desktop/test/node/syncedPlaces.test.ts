import { expect, it } from 'vitest';
import { findSyncedPlaces, syncedTargets } from '../../src/workbench/services/editor/browser/syncedPlaces';

const files: Record<string, string> = {
  '가.md': ':::syncedSource {#a}\n\n글\n\n:::\n\n:::syncedBlock {target="가.md" block="a"} :::\n',
  '나.md': ':::syncedBlock {target="가.md" block="a"} :::',
  '다.md': ':::syncedBlock {target="가.md" block="ab"} :::',
  '라.md': '[[가.md]]',
};
const sources = {
  linksTo: async () => ['나.md', '다.md', '라.md'].map((uri) => ({ uri, places: [{ text: files[uri]! }] })),
  read: async (uri: string) => files[uri]!,
  resolve: async (target: string) => target,
  describe: async (uri: string) => ({ target: uri, name: uri, isCurrent: false }),
};

it('같은 원본을 넣은 문서만 센다. 같은 문서에 넣은 것도 든다', async () => {
  const found = await findSyncedPlaces('가.md', 'a', sources);
  expect(found.original.name).toBe('가.md');
  expect(found.copies.map(({ name }) => name)).toEqual(['가.md', '나.md']);
});

it('속성의 순서와 상관없이 읽는다', () => {
  expect(syncedTargets(':::syncedBlock {block="a" target="나 문서"} :::', 'a')).toEqual(['나 문서']);
});
