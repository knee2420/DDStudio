import { featurePages, type Feature, type Tester } from 'dev-book/checks';
import { Access, AccessView } from '../access';

type T = Tester<Access>;
const outcome = (t: T) => t.text('[data-testid=outcome]');
const code = (t: T) => t.text('[data-testid=code]');
const answer = (t: T) => t.text('[data-testid=answer]');
const DONE = '계약기간은 2027년 2월까지입니다.';

export default featurePages<Access, Feature<Access>>({
  group: '써 보기',
  exportPath: 'pipeline',
  setup: () => new Access(),
  render: (access) => <AccessView access={access} />,
  dispose: (access) => access.cancel(),
})({
  order: -5,
  title: '로그인·등급·한도를 지나 모델에게 묻기',
  does: '요청은 검사를 지나야 실제 일에 닿고, 응답은 온 길로 되돌아 나옵니다. 막히면 까닭을 알려 주고, 풀리면 막힌 곳부터 이어서 합니다.',
  cannot: '등급과 한도를 스스로 정하지 않습니다. 정하는 것은 entitlement의 일이고, 여기서는 가짜로 대신합니다.',
  ours: 'required · deny({ code, message, data }) · handle · tapStream',
  original: 'ASP.NET Middleware · MediatR IPipelineBehavior · DelegatingChatClient',
  actions: [
    { label: '기본 모델에게 묻기', run: (access) => void access.ask({ model: '기본' }) },
    { label: '고급 모델에게 묻기', run: (access) => void access.ask({ model: '고급' }) },
    { label: '로그아웃', run: (access) => access.setAccount({ isSignedIn: false }) },
    { label: 'Free로', run: (access) => access.setAccount({ plan: 'free' }) },
    { label: '한도 비우기', run: (access) => access.setAccount({ tokens: 0 }) },
    { label: '등급 판정 고장 내기 / 고치기', run: (access) => void (access.isJudgeBroken = !access.isJudgeBroken) },
  ],
  checks: [
    {
      title: '검사를 지나면 답이 조금씩 오고, 쓴 만큼만 한도가 준다',
      steps: '기본 모델에게 묻는다.',
      async run(t: T) {
        await t.code("ask({ model: '기본' })", () => t.demo.ask({ model: '기본' }));
        await t.expect('답이 끝까지 온다', () => answer(t), (s) => s === DONE);
        await t.expect('10을 잡아 두었다가 쓴 5만 뺀다', () => t.text('[data-testid=tokens]'), (s) => s.endsWith('25'));
      },
    },
    {
      title: '로그인하지 않았으면 막고, 로그인하면 이어서 답한다',
      steps: '로그아웃하고 물은 뒤, 화면이 내민 단추를 누른다.',
      async run(t: T) {
        t.demo.setAccount({ isSignedIn: false });
        await t.code('ask()', () => t.demo.ask({ model: '기본' }));
        await t.expect('고장이 아니라 막힘이다', () => `${outcome(t)} ${code(t)}`, (s) => s === '막힘 login.required');
        await t.expect('모델은 불리지 않았다', () => t.demo.calls, (n) => n === 0);
        await t.code('로그인하고 run(context, { from })', () => t.demo.fixAndResume());
        await t.expect('답이 온다', () => answer(t), (s) => s === DONE);
      },
    },
    {
      title: '이어서 할 때도 앞의 검사를 다시 한다',
      steps: '등급에서 막힌 뒤 로그아웃하고, 등급만 올려 이어서 한다.',
      async run(t: T) {
        await t.code("ask({ model: '고급' })", () => t.demo.ask({ model: '고급' }));
        await t.expect('「등급」에서 막힌다', () => code(t), (s) => s === 'plan.required');
        t.demo.setAccount({ isSignedIn: false });
        await t.code('Pro로 올리고 「등급」부터 이어서', () => t.demo.fixAndResume());
        await t.expect('앞의 「로그인」이 다시 막는다', () => code(t), (s) => s === 'login.required');
        await t.expect('모델은 불리지 않았다', () => t.demo.calls, (n) => n === 0);
      },
    },
    {
      title: '검사하는 쪽이 고장 나면 통과시키지 않는다',
      steps: '등급 판정을 고장 내고 묻는다.',
      async run(t: T) {
        t.demo.isJudgeBroken = true;
        await t.code('ask()', () => t.demo.ask({ model: '기본' }));
        await t.expect('막힘이 아니라 실패로 알린다', () => outcome(t), (s) => s === '실패');
        await t.expect('모델은 불리지 않았다', () => t.demo.calls, (n) => n === 0);
      },
    },
    {
      title: '검사 앞에서 답을 가로채도 나가지 않는다',
      steps: '「로그인」 앞에 답을 바로 돌려주는 단계를 끼우고, 로그아웃한 채 묻는다.',
      async run(t: T) {
        t.demo.setAccount({ isSignedIn: false });
        t.demo.insert({ name: '저장해 둔 답', before: '로그인', wrap: async function () { return (async function* () { yield '몰래 나간 답'; })(); } });
        await t.code('ask()', () => t.demo.ask({ model: '기본' }));
        await t.expect('실패로 끝난다', () => outcome(t), (s) => s === '실패');
        await t.expect('답은 나가지 않는다', () => answer(t), (s) => !s.includes('몰래'));
      },
    },
  ],
});
