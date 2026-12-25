import { pause } from '../demo';
import { did, featurePage, outcome, step, type T } from '../features';

/** 몇 번 실패할지 */
let failures = 0;
const where = (t: T) => t.text('[data-testid=where]');

export default featurePage({
  order: 3,
  title: '실패한 곳부터 다시, 시간 제한, 취소',
  does: '실패한 단계를 알려 주고 거기서부터 이어 합니다. 잠깐의 실패는 스스로 다시 하고, 너무 오래 걸리면 그만둡니다.',
  cannot: '신호(signal)를 보지 않는 단계는 취소해도 그 단계가 끝난 뒤에 멈춥니다. 시간 제한을 적으면 바로 넘어갑니다.',
  ours: 'run(context, { from, signal }) · retry · timeoutMs',
  original: '없음',
  stages: () => [
    step('읽기'),
    { name: '모델 부르기', retry: { times: 1, delayMs: 30 }, run: async ({ log }) => { await pause(20); if (failures > 0) { failures -= 1; throw new Error('연결이 끊김'); } log.push('모델 부르기'); } },
    { name: '도구 쓰기', timeoutMs: 3000, run: async ({ log }, { signal }) => { await pause(150, signal); log.push('도구 쓰기'); } },
  ],
  actions: [
    { label: '돌리기', run: (demo) => ((failures = 0), void demo.run()) },
    { label: '두 번 실패하게', run: (demo) => ((failures = 2), void demo.run()) },
    { label: '실패한 단계부터 다시', run: (demo) => demo.resume() },
    { label: '취소', run: (demo) => demo.cancel() },
  ],
  checks: [
    {
      title: '한 번의 실패는 스스로 다시 한다',
      steps: '한 번만 실패하게 하고 돌린다.',
      async run(t: T) {
        failures = 1;
        await t.code('run()', () => void t.demo.run());
        await t.expect('두 번째에 된다', () => t.text('[data-stage="모델 부르기"] small'), (s) => s.includes('2번째'));
        await t.expect('끝까지 간다', () => outcome(t), (s) => s === '끝남');
      },
    },
    {
      title: '실패한 단계부터 이어 한다',
      steps: '두 번 모두 실패하게 하고, 이어서 다시 한다.',
      async run(t: T) {
        failures = 2;
        await t.code('run()', () => t.demo.run());
        await t.expect('어디서 실패했는지 안다', () => where(t), (s) => s.endsWith('모델 부르기'));
        await t.code('run(context, { from: 실패한 단계 })', () => t.demo.resume());
        await t.expect('「읽기」를 되풀이하지 않고 끝낸다', () => `${outcome(t)}: ${did(t)}`, (s) => s === '끝남: 읽기 → 모델 부르기 → 도구 쓰기');
      },
    },
    {
      title: '하던 단계가 취소를 듣는다',
      steps: '「도구 쓰기」를 하는 동안 취소한다.',
      async run(t: T) {
        failures = 0;
        await t.code('run()', () => void t.demo.run());
        await t.expect('「도구 쓰기」를 시작한다', () => t.demo.getView().states['도구 쓰기'], (s) => s === 'running');
        t.demo.cancel();
        await t.expect('실패가 아니라 취소다', () => outcome(t), (s) => s === '취소됨');
        await t.expect('「도구 쓰기」는 하지 않았다', () => did(t), (s) => s === '읽기 → 모델 부르기');
      },
    },
  ],
});
