import { expect, it } from 'vitest';
import { buildGraph, createLayout } from '../src/index';

const node = (id: string) => ({ id, label: id, group: 'note' });
const nodes = ['가', '나', '다', '라', '홀로'].map(node);
const links = [{ from: '가', to: '나' }, { from: '나', to: '가' }, { from: '나', to: '다' }, { from: '다', to: '라' }, { from: '가', to: '가' }, { from: '가', to: '없음' }];
const settle = (graph: ReturnType<typeof buildGraph>, before?: Parameters<typeof createLayout>[1]) => {
  const layout = createLayout(graph, before);
  let steps = 0;
  while (layout.step()) steps += 1;
  return { layout, steps };
};

it('겹친 선, 자기에게 가는 선, 없는 점으로 가는 선을 뺀다', () => {
  const graph = buildGraph({ nodes, links });
  expect(graph.links).toHaveLength(3);
  expect(graph.nodes).toHaveLength(5);
});
it('둘레만 고른다', () => {
  const ids = (depth: number) => buildGraph({ nodes, links, current: '가', depth }).nodes.map(({ id }) => id);
  expect(ids(1)).toEqual(['가', '나']);
  expect(ids(2)).toEqual(['가', '나', '다']);
  expect(buildGraph({ nodes, links, current: '없음', depth: 1 }).nodes).toEqual([]);
});
it('가라앉아 멈추고, 이어진 점이 더 가깝고, 늘 같은 자리다', () => {
  const graph = buildGraph({ nodes, links, current: '가' });
  const { layout, steps } = settle(graph);
  const far = (a: string, b: string) => Math.hypot(layout.places.get(a)!.x - layout.places.get(b)!.x, layout.places.get(a)!.y - layout.places.get(b)!.y);
  expect(steps).toBeLessThan(400);
  expect(far('가', '나')).toBeLessThan(far('가', '라'));
  expect([...settle(graph).layout.places]).toEqual([...layout.places]);
});
it('점이 더해져도 있던 점에서 이어 간다', () => {
  const { layout } = settle(buildGraph({ nodes: nodes.slice(0, 3), links }));
  const next = createLayout(buildGraph({ nodes, links }), layout.places);
  expect(next.places.get('나')).toMatchObject({ x: layout.places.get('나')!.x });
});
it('잡은 점은 움직이지 않는다', () => {
  const layout = createLayout(buildGraph({ nodes, links }));
  layout.hold('가', { x: 500, y: 5 });
  for (let step = 0; step < 30; step += 1) layout.step();
  expect(layout.places.get('가')).toMatchObject({ x: 500, y: 5 });
  layout.hold('가', null);
  for (let step = 0; step < 30; step += 1) layout.step();
  expect(layout.places.get('가')!.x).toBeLessThan(500);
});
it('점 3천 개도 한 걸음이 짧다', () => {
  const many = Array.from({ length: 3000 }, (_, index) => node(`n${index}`));
  const layout = createLayout(buildGraph({ nodes: many, links: many.slice(1).map(({ id }, index) => ({ from: id, to: `n${Math.floor(index / 3)}` })) }));
  for (let step = 0; step < 10; step += 1) layout.step();
  const times = Array.from({ length: 15 }, () => { const start = performance.now(); layout.step(); return performance.now() - start; }).sort((a, b) => a - b);
  console.log(`걸음의 가운데 값 ${times[7]!.toFixed(1)}ms`);
  // 바쁜 컴퓨터에서 흔들리지 않게 넉넉히 둔다
  expect(times[7]).toBeLessThan(60);
});
