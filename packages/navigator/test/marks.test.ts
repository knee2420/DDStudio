import { expect, it } from 'vitest';
import { markFolders, type TreeMark } from '../src/index';

const ancestors = (id: string) => id.split('/').slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join('/'));
const marks = (tones: Record<string, TreeMark['tone']>) => new Map(Object.entries(tones).map(([id, tone]) => [id, { tone, label: '' }]));

it('위 폴더마다 개수를 세고, 한 가지 색이면 그 색, 섞이면 warning을 쓴다', () => {
  const folders = markFolders(marks({ 'a/새/1': 'success', 'a/새/2': 'success', 'a/3': 'danger', 4: 'info' }), ancestors);
  expect(Object.fromEntries(folders)).toEqual({ a: { tone: 'warning', count: 3 }, 'a/새': { tone: 'success', count: 2 } });
});
