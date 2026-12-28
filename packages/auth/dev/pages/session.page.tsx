import { featurePages, type Feature, type Tester } from 'dev-book/checks';
import { SessionDemo, SessionView } from '../sessionDemo';

type T = Tester<SessionDemo>;
const who = (t: T) => t.text('[data-testid=who]');

export default featurePages<SessionDemo, Feature<SessionDemo>>({ group: '우리 로그인', exportPath: 'auth', setup: () => new SessionDemo(), render: (demo) => <SessionView demo={demo} /> })({
  order: 1,
  title: '들어가고, 이어지고, 나가기',
  does: '로그인하면 누구인지(사람, 팀, 역할)를 알고, 앱을 다시 켜도 이어집니다. 나가면 이 컴퓨터에서 바로 지웁니다.',
  cannot: '무엇을 할 수 있는지는 모릅니다. 요금제는 entitlement가 답합니다. 여기서는 서버 없는 가짜 로그인을 씁니다.',
  ours: 'createAuthSession · signIn · restore · signOut',
  original: '—',
  checks: [
    {
      title: '다시 켜도 이어진다',
      steps: '로그인하고, 인터넷을 끊고, 앱을 다시 켠다.',
      async run(t) {
        await t.click('개인으로 로그인');
        await t.expect('누구인지 보인다', () => who(t), (s) => s.includes('한가람 · 개인'));
        await t.click('인터넷 끊기');
        await t.click('앱 다시 켜기');
        await t.expect('인터넷이 없어도 그대로다', () => who(t), (s) => s.includes('한가람'));
      },
    },
    {
      title: '팀과 역할을 안다',
      steps: '팀 관리자로 로그인한다.',
      async run(t) {
        await t.click('팀 관리자로 로그인');
        await t.expect('팀과 역할이 보인다', () => who(t), (s) => s.includes('바다팀 admin'));
      },
    },
    {
      title: '인터넷이 없어도 나갈 수 있다',
      steps: '로그인하고 인터넷을 끊은 뒤 로그아웃하고 다시 켠다.',
      async run(t) {
        await t.click('개인으로 로그인');
        await t.click('인터넷 끊기');
        await t.click('로그아웃');
        await t.expect('나갔다', () => who(t), (s) => s === '로그인하지 않음');
        await t.click('앱 다시 켜기');
        await t.expect('다시 켜도 돌아오지 않는다', () => who(t), (s) => s === '로그인하지 않음');
      },
    },
  ],
});
