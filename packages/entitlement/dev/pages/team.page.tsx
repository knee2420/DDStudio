import { count, featurePage, message, open } from '../features';

export default featurePage({
  order: 6,
  title: '팀 규칙으로 좁히기',
  does: '팀 관리자가 정한 규칙은 요금제 위에 얹혀 막거나 줄이기만 합니다. 요금제를 올려도 풀리지 않습니다.',
  cannot: '규칙으로 요금제에 없는 것을 열 수는 없습니다.',
  ours: "policies: [{ deny: ['ai.web', 'model.api'], limits: { 'vault.count': 3 } }]",
  original: '—',
  options: { plan: 'premium', vaults: 3, features: ['ai', 'ai.web', 'model.acp', 'model.api'], policy: { deny: ['ai.web', 'model.api'], limits: { 'vault.count': 3 } } },
  checks: [
    {
      title: '막은 것만 잠기고 까닭이 다르다',
      steps: '프리미엄에서 팀 규칙을 켜고 웹 찾아보기를 쓴다.',
      async run(t) {
        await t.click('팀 규칙 켜기');
        await t.expect('둘만 잠긴다', () => open(t), (s) => s === 'ai model.acp');
        await t.click('웹 찾아보기 쓰기');
        await t.expect('요금제가 아니라 팀 때문이라고 말한다', () => message(t), (s) => s.includes('팀에서 막아'));
      },
    },
    {
      title: '개수도 줄어든다',
      steps: '규칙을 켜고 볼트를 더한다.',
      async run(t) {
        await t.click('팀 규칙 켜기');
        await t.click('볼트 더하기');
        await t.expect('셋에서 멈춘다', () => count(t), (s) => s === '볼트 3 / 3');
      },
    },
    {
      title: '규칙이 요금제를 넓히지는 못한다',
      steps: '규칙을 켠 채 무료로 낮춘다.',
      async run(t) {
        await t.click('팀 규칙 켜기');
        await t.click('무료');
        await t.expect('규칙은 3개지만 무료는 1개다', () => count(t), (s) => s === '볼트 3 / 1');
      },
    },
  ],
});
