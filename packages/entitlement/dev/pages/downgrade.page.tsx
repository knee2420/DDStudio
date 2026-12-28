import { count, featurePage, message } from '../features';

export default featurePage({
  order: 5,
  title: '요금제를 낮췄을 때',
  does: '이미 있는 볼트는 그대로 열립니다. 새로 더하는 것만 막습니다. 자료를 볼모로 잡지 않습니다.',
  cannot: '넘친 것을 고르게 하거나 지우지 않습니다.',
  ours: "checkLimit('vault.count', used, add)",
  original: '—',
  options: { plan: 'pro', vaults: 7 },
  checks: [
    {
      title: '있던 것은 열리고 새것만 막힌다',
      steps: '프로에서 볼트 일곱을 두고 무료로 낮춘다.',
      async run(t) {
        await t.click('무료');
        await t.expect('일곱이 그대로 있다', () => count(t), (s) => s === '볼트 7 / 1');
        await t.click('볼트 7 열기');
        await t.expect('넘친 볼트도 열린다', () => message(t), (s) => s === '볼트 7을 열었습니다');
        await t.click('볼트 더하기');
        await t.expect('더하는 것은 막고, 여덟이 되는 요금제를 안내한다', () => message(t), (s) => s.includes('프로부터'));
        await t.expect('지운 것은 없다', () => t.demo.vaults.length, (n) => n === 7);
      },
    },
  ],
});
