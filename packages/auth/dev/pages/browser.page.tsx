import { featurePages, type Feature, type Tester } from 'dev-book/checks';
import { BrowserDemo, BrowserView } from '../browserDemo';

type T = Tester<BrowserDemo>;
const who = (t: T) => t.text('[data-testid=who]');
const page = (t: T) => t.text('[data-testid=page]');
const message = (t: T) => t.text('[data-testid=message]');

export default featurePages<BrowserDemo, Feature<BrowserDemo>>({
  group: '우리 로그인',
  exportPath: 'auth/providers/oidc · auth/node',
  setup: () => new BrowserDemo(),
  render: (demo) => <BrowserView demo={demo} />,
  dispose: (demo) => demo.dispose(),
})({
  order: 3,
  title: '브라우저로 로그인하고 돌아오기',
  does: '사람의 브라우저에서 로그인하고, 이 컴퓨터에 잠깐 연 자리로 돌아옵니다. 비밀번호는 앱을 거치지 않습니다.',
  cannot: '로그인 서버를 아직 고르지 않아 이 컴퓨터에서 도는 가짜 서버를 씁니다. 표준(OpenID Connect)을 따르는 서버면 주소만 바꿔 씁니다.',
  ours: 'createOidcProvider · listenOnLoopback',
  original: 'oauth4webapi · RFC 8252',
  checks: [
    {
      title: '허락하면 앱으로 돌아온다',
      steps: '「로그인」을 누르고 브라우저에서 「허락」을 누른다.',
      async run(t) {
        await t.click('로그인');
        await t.click('허락');
        await t.expect('브라우저에는 돌아가라고 뜬다', () => page(t), (s) => s.includes('앱으로 돌아가세요'));
        await t.expect('앱은 누구인지 안다', () => who(t), (s) => s.includes('한가람'));
        await t.click('로그아웃');
        await t.expect('나가면 서버에서도 끊긴다', () => message(t), (s) => s.endsWith('0개'));
      },
    },
    {
      title: '거절하면 들어가지 않는다',
      steps: '「로그인」을 누르고 「거절」을 누른다.',
      async run(t) {
        await t.click('로그인');
        await t.click('거절');
        await t.expect('거절했다고 알린다', () => message(t), (s) => s === '거절했습니다');
        await t.expect('로그인되지 않았다', () => who(t), (s) => s === '로그인하지 않음');
      },
    },
    {
      title: '짝이 맞지 않는 주소는 흘려보낸다',
      steps: '기다리는 동안 다른 프로그램이 가짜 주소로 찌른다.',
      async run(t) {
        await t.click('로그인');
        await t.click('가짜 주소로 찌르기');
        await t.expect('받지 않는다', () => page(t), (s) => s === '가짜 주소: 404');
        await t.expect('계속 기다린다', () => who(t), (s) => s === '로그인하는 중');
        await t.click('허락');
        await t.expect('진짜가 오면 들어간다', () => who(t), (s) => s.includes('한가람'));
      },
    },
    {
      title: '기다리다 그만둘 수 있다',
      steps: '「로그인」을 누르고 「그만두기」를 누른다.',
      async run(t) {
        await t.click('로그인');
        await t.click('그만두기');
        await t.expect('다시 누를 수 있다', () => who(t), (s) => s === '로그인하지 않음');
      },
    },
  ],
});
