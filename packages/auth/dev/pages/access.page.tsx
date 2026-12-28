import { featurePages, type Feature, type Tester } from 'dev-book/checks';
import { AccessDemo, AccessView } from '../accessDemo';

type T = Tester<AccessDemo>;
const message = (t: T) => t.text('[data-testid=message]');
const plan = (t: T) => t.text('[data-testid=plan]');

export default featurePages<AccessDemo, Feature<AccessDemo>>({
  group: '함께 쓰기',
  exportPath: 'auth · entitlement · pipeline',
  setup: () => new AccessDemo(),
  render: (demo) => <AccessView demo={demo} />,
  dispose: (demo) => demo.dispose(),
})({
  order: 1,
  title: '로그인 → 요금제 → 실행',
  does: '일을 맡기면 로그인과 요금제를 차례로 봅니다. 막히면 그 자리에서 풀고 하던 일을 이어서 합니다. 앱이 세 패키지를 이렇게 잇습니다.',
  cannot: '결제는 없습니다. 「올리기」는 요금제가 바뀐 것처럼만 합니다.',
  ours: 'createAuthSession + createEntitlements + createPipeline',
  original: '—',
  checks: [
    {
      title: '막힌 곳을 풀면 하던 일이 이어진다',
      steps: '로그인하지 않은 채 맡기고, 안내를 따라간다.',
      async run(t) {
        await t.click('내 AI 계정으로 맡기기');
        await t.expect('로그인부터 부탁한다', () => message(t), (s) => s.includes('로그인이 필요'));
        await t.click('로그인하고 이어서');
        await t.expect('이번에는 요금제에서 막힌다', () => message(t), (s) => s.includes('요금제'));
        await t.expect('아직 한 번도 돌지 않았다', () => t.demo.runs, (n) => n === 0);
        await t.click('베이직으로 올리고 이어서');
        await t.expect('다시 누르지 않아도 맡겨진다', () => message(t), (s) => s === '맡겼습니다 (1번째)');
      },
    },
    {
      title: 'API 키는 프리미엄을 안내한다',
      steps: '베이직으로 로그인하고 API 키로 맡긴다.',
      async run(t) {
        await t.code('베이직으로 로그인', async () => (await t.demo.auth.signIn(), await t.demo.setPlan('basic')));
        await t.click('API 키로 맡기기');
        await t.click('프리미엄으로 올리고 이어서');
        await t.expect('맡겨진다', () => message(t), (s) => s === '맡겼습니다 (1번째)');
      },
    },
    {
      title: '나가면 요금제도 함께 내려간다',
      steps: '프리미엄으로 로그인하고 로그아웃한다.',
      async run(t) {
        await t.code('프리미엄으로 로그인', async () => (await t.demo.auth.signIn(), await t.demo.setPlan('premium')));
        await t.expect('프리미엄이다', () => plan(t), (s) => s === '프리미엄');
        await t.click('로그아웃');
        await t.expect('무료로 돌아간다', () => plan(t), (s) => s === '무료');
      },
    },
  ],
});
