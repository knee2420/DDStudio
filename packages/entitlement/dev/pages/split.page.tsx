import { withPlan } from '../catalog';
import { featurePage, message, open } from '../features';

export default featurePage({
  order: 4,
  title: '기능 하나만 떼어 제한하기',
  does: '처음에는 AI 전체를 유료로 두었다가 나중에 몇 가지만 다르게 할 때, 코드는 두고 요금표에 한 줄만 적습니다. 여기서는 무료에 AI를 열고 웹 찾아보기와 병렬 처리만 잠갔습니다.',
  cannot: '이름표를 나중에 바꾸면 요금표와 코드를 함께 고쳐야 합니다. 이름은 한번 정하면 그대로 둡니다.',
  ours: "features: { ai: true, 'ai.web': false, 'ai.parallel': false }",
  original: '—',
  options: {
    catalog: withPlan('free', (plan) => ({ ...plan, features: { ...plan.features, ai: true, 'ai.web': false, 'ai.parallel': false } })),
    features: ['ai', 'ai.edit', 'ai.web', 'ai.parallel'],
  },
  checks: [
    {
      title: '적지 않은 것은 위를 따른다',
      steps: '무료에서 문서 고치기를 쓴다.',
      async run(t) {
        await t.expect('따로 적은 둘만 잠긴다', () => open(t), (s) => s === 'ai ai.edit');
        await t.click('문서 고치기 쓰기');
        await t.expect('적지 않아도 된다', () => t.demo.ran, (ran) => ran.join() === 'ai.edit');
      },
    },
    {
      title: '떼어 낸 것만 유료다',
      steps: '웹 찾아보기를 쓰고, 베이직으로 바꾼다.',
      async run(t) {
        await t.click('웹 찾아보기 쓰기');
        await t.expect('이것만 베이직을 안내한다', () => message(t), (s) => s.includes('베이직부터'));
        await t.click('베이직');
        await t.expect('모두 열린다', () => open(t), (s) => s === 'ai ai.edit ai.web ai.parallel');
      },
    },
  ],
});
