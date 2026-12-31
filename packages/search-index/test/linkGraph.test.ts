import { expect, it, vi } from 'vitest';
import { nameKeys, nameResolver } from '../dev/fixture';
import type { CreateLinkResolver } from '../src';
import { LinkGraph } from '../src/core/linkGraph';

const record = (path: string, targets: readonly string[]) => ({ path, stamp: '1', links: targets.map((target) => ({ target, start: 0, end: 0 })), headings: [], tags: [] });
/** 돌릴 때마다 같은 차례 */
function dice(seed: number) {
  let at = seed;
  return (max: number) => (at = (at * 48271) % 2147483647) % max;
}

it('바뀐 이름의 링크만 다시 이어도, 처음부터 모두 이은 것과 같다', () => {
  for (let seed = 1; seed <= 30; seed += 1) {
    const roll = dice(seed);
    const path = () => `${['', 'a/', 'b/', 'a/c/'][roll(4)]}${['가', '나', '다', '라'][roll(4)]}.md`;
    const target = () => ['가', '나', '다', '라', 'a/가', 'b/나', 'a/c/다', '없음'][roll(8)]!;
    const files = new Map<string, string[]>();
    const graph = new LinkGraph(nameResolver, nameKeys);
    for (let step = 0; step < 40; step += 1) {
      const at = path();
      if (roll(3) === 0) {
        files.delete(at);
        graph.delete(at);
      } else {
        files.set(at, [target(), target()]);
        graph.set(record(at, files.get(at)!));
      }
      if (roll(2) === 0) continue;
      const whole = new LinkGraph(nameResolver);
      for (const [each, targets] of files) whole.set(record(each, targets));
      const look = (of: LinkGraph) => of.names.map((each) => [each, of.linksOf(each), of.linkedFrom(each)]);
      expect(look(graph)).toEqual(look(whole));
      const moves = [{ from: ['a', 'a/c', path()][roll(3)]!, to: ['옮김', 'b/새.md'][roll(2)]! }, { from: '나.md', to: 'z/나.md' }];
      expect(graph.planMove(moves)).toEqual(whole.planMove(moves));
    }
  }
});

it('이름 하나가 바뀌면 그 이름을 적은 글만 다시 본다', () => {
  const resolve = vi.fn();
  const counted: CreateLinkResolver = (paths) => {
    const real = nameResolver(paths);
    return { ...real, resolve: (target, from) => (resolve(from), real.resolve(target, from)) };
  };
  const graph = new LinkGraph(counted, nameKeys);
  for (let at = 0; at < 50; at += 1) graph.set(record(`글 ${at}.md`, ['가']));
  graph.set(record('나를 이은 글.md', ['나']));
  graph.addName('가.md');
  graph.addName('나.md');
  graph.linksOf('가.md');
  resolve.mockClear();
  graph.delete('나.md');
  graph.addName('폴더/나.md');
  expect(graph.linkedFrom('폴더/나.md')).toEqual(['나를 이은 글.md']);
  expect(resolve.mock.calls).toEqual([['나를 이은 글.md']]);
});
