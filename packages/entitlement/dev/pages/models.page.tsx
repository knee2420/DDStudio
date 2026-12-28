import { featurePage, message, open } from '../features';

export default featurePage({
  order: 3,
  title: '연결할 수 있는 AI',
  does: '베이직과 프로는 자기 AI 계정(ACP)까지, 프리미엄은 API 키와 우리 모델까지 모두 연결합니다.',
  cannot: '우리 모델을 얼마나 썼는지는 모릅니다. 돈이 드는 사용량은 서버가 셉니다.',
  ours: "check('model.acp') · check('model.api') · check('model.hosted')",
  original: '—',
  options: { features: ['ai', 'model.acp', 'model.api', 'model.hosted'] },
  checks: [
    {
      title: '무료는 아무 AI도 연결하지 못한다',
      steps: '무료인 채로 열린 것을 본다.',
      run: (t) => t.expect('모두 잠겨 있다', () => open(t), (s) => s === ''),
    },
    {
      title: '베이직과 프로는 ACP까지',
      steps: '프로로 바꾸고 API 키를 써 본다.',
      async run(t) {
        await t.click('베이직');
        await t.expect('ACP만 열린다', () => open(t), (s) => s === 'ai model.acp');
        await t.click('프로');
        await t.expect('프로도 같다', () => open(t), (s) => s === 'ai model.acp');
        await t.click('API 키 쓰기');
        await t.expect('프리미엄을 안내한다', () => message(t), (s) => s.includes('프리미엄부터'));
      },
    },
    {
      title: '프리미엄은 모두',
      steps: '프리미엄으로 바꾼다.',
      async run(t) {
        await t.click('프리미엄');
        await t.expect('모두 열린다', () => open(t), (s) => s === 'ai model.acp model.api model.hosted');
      },
    },
  ],
});
