import { featurePages, type Feature, type Tester } from 'dev-book/checks';
import { SessionDemo, SessionView } from '../sessionDemo';

type T = Tester<SessionDemo>;
const message = (t: T) => t.text('[data-testid=message]');
const who = (t: T) => t.text('[data-testid=who]');

export default featurePages<SessionDemo, Feature<SessionDemo>>({
  group: '우리 로그인',
  exportPath: 'auth',
  setup: () => {
    const demo = new SessionDemo();
    void demo.signIn('개인');
    return demo;
  },
  render: (demo) => <SessionView demo={demo} />,
})({
  order: 2,
  title: '기한이 지났을 때',
  does: '토큰의 기한(한 시간)이 가까우면 알아서 새로 받습니다. 여러 곳에서 한꺼번에 불러도 한 번만 받습니다.',
  cannot: '서버가 로그인을 끊은 것은 새로 받을 때 압니다.',
  ours: 'getAccessToken()',
  original: '—',
  checks: [
    {
      title: '알아서 한 번만 새로 받는다',
      steps: '61분을 보내고 서버를 다섯 번 부른다.',
      async run(t) {
        await t.expect('로그인되어 있다', () => who(t), (s) => s.includes('한가람'));
        await t.click('61분 보내기');
        await t.click('서버 다섯 번 부르기');
        await t.expect('다섯 번이 같은 새 토큰을 쓴다', () => message(t), (s) => s === '다섯 번 모두 local-access-2');
        await t.expect('두 번째로 받은 것이다', () => t.text('[data-testid=issued]'), (s) => s === '토큰 2번 받음');
      },
    },
    {
      title: '인터넷이 끊긴 것은 로그아웃이 아니다',
      steps: '끊은 채 61분을 보내고 부른 뒤, 다시 잇는다.',
      async run(t) {
        await t.expect('로그인되어 있다', () => who(t), (s) => s.includes('한가람'));
        await t.click('인터넷 끊기');
        await t.click('61분 보내기');
        await t.click('서버 다섯 번 부르기');
        await t.expect('닿지 않는다고 한다', () => message(t), (s) => s === '서버에 닿지 않습니다');
        await t.expect('로그인은 그대로다', () => who(t), (s) => s.includes('한가람'));
        await t.click('인터넷 잇기');
        await t.click('서버 다섯 번 부르기');
        await t.expect('이으면 다시 된다', () => message(t), (s) => s.includes('local-access-2'));
      },
    },
    {
      title: '서버가 끊었으면 까닭을 알리고 나간다',
      steps: '서버에서 끊고 61분 뒤에 부른다.',
      async run(t) {
        await t.expect('로그인되어 있다', () => who(t), (s) => s.includes('한가람'));
        await t.click('서버에서 끊기');
        await t.click('61분 보내기');
        await t.click('서버 다섯 번 부르기');
        await t.expect('로그인이 풀렸다', () => who(t), (s) => s === '로그인이 풀렸습니다');
      },
    },
  ],
});
