import { did, featurePage, order, outcome, step, type T } from '../features';

let hasCache = false;

export default featurePage({
  order: 2,
  title: '감싸기, 건너뛰기, 도중에 마치기',
  does: '뒤의 단계를 통째로 감싸고, 조건에 따라 건너뛰고, 할 일이 없으면 실패 없이 마칩니다.',
  cannot: 'next()를 두 번 부르거나 기다리지 않는 것은 막습니다.',
  ours: 'wrap(context, next) · when(context) · tools.stop(reason)',
  original: 'koa-compose의 (context, next)',
  stages: () => [
    step('읽기'),
    { name: '잠금', wrap: async ({ log }, next) => { log.push('잠금'); await next(); log.push('풂'); } },
    { name: '캐시 보기', run: (_, { stop }) => { if (hasCache) stop('이미 있음'); } },
    step('바꾸기'),
    step('그림 받기', { when: ({ log }) => log.includes('그림 있음') }),
  ],
  actions: [
    { label: '돌리기', run: (demo) => ((hasCache = false), void demo.run()) },
    { label: '캐시가 있을 때', run: (demo) => ((hasCache = true), void demo.run()) },
  ],
  checks: [
    {
      title: '감싼 단계는 안이 끝난 뒤에 이어진다',
      steps: '「잠금」이 있는 흐름을 돌린다.',
      async run(t: T) {
        hasCache = false;
        await t.expect('감싸는 단계도 줄에 보인다', () => order(t), (s) => s.includes('잠금'));
        await t.code('run()', () => t.demo.run());
        await t.expect('안의 일이 모두 끝난 뒤에 푼다', () => did(t), (s) => s === '읽기 → 잠금 → 바꾸기 → 풂');
        await t.expect('조건이 맞지 않는 「그림 받기」는 건너뛴다', () => t.demo.getView().outcome?.skipped, (s) => s?.join() === '그림 받기');
      },
    },
    {
      title: '도중에 마쳐도 감싼 것은 닫는다',
      steps: '캐시가 있는 것처럼 하고 돌린다.',
      async run(t: T) {
        hasCache = true;
        await t.code('run()', () => t.demo.run());
        await t.expect('실패가 아니라 도중에 마친 것이다', () => outcome(t), (s) => s === '도중에 마침');
        await t.expect('「바꾸기」는 하지 않고 잠금은 푼다', () => did(t), (s) => s === '읽기 → 잠금 → 풂');
        hasCache = false;
      },
    },
  ],
});
