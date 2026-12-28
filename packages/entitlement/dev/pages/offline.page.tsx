import { featurePages, type Feature, type Tester } from 'dev-book/checks';
import { OfflineDemo, OfflineView } from '../offline';

type T = Tester<OfflineDemo>;
const now = (t: T) => ['plan', 'basis', 'ai'].map((id) => t.text(`[data-testid=${id}]`)).join(' · ');

export default featurePages<OfflineDemo, Feature<OfflineDemo>>({
  group: '요금제',
  exportPath: 'entitlement/providers/signed',
  setup: () => new OfflineDemo(),
  render: (demo) => <OfflineView demo={demo} />,
  dispose: (demo) => demo.dispose(),
})({
  order: 7,
  title: '인터넷이 없을 때와 가짜 증서',
  does: '서버가 서명한 증서를 간직해 두고, 인터넷이 없어도 기한과 봐주는 시간까지는 그대로 씁니다. 그 뒤에는 무료로 내려가고 자료는 그대로입니다.',
  cannot: '서버가 아직 없어 여기서는 가짜 서버가 서명합니다. 앱 자체를 뜯어고치는 것까지는 막지 못하므로 돈이 드는 일은 서버가 한 번 더 봅니다.',
  ours: 'createSignedProvider · receipts · graceMs',
  original: 'jose의 jwtVerify',
  checks: [
    {
      title: '끊긴 채 다시 켜도 이어진다',
      steps: '인터넷을 끊고 앱을 다시 켠다.',
      async run(t) {
        await t.expect('프로로 켜진다', () => now(t), (s) => s === '프로 · 확인됨 · AI 열림');
        await t.click('인터넷 끊기');
        await t.click('앱 다시 켜기');
        await t.expect('간직한 증서로 프로다', () => now(t), (s) => s === '프로 · 확인됨 · AI 열림');
      },
    },
    {
      title: '봐주는 시간이 끝나면 무료로',
      steps: '끊은 채 나흘, 다시 여드레를 보낸다.',
      async run(t) {
        await t.demo.ready;
        await t.click('인터넷 끊기');
        await t.click('이틀 보내기');
        await t.click('이틀 보내기');
        await t.expect('기한이 지났지만 봐준다', () => now(t), (s) => s === '프로 · 봐주는 중 · AI 열림');
        await t.code('여드레 더 보내기', () => t.demo.pass(8));
        await t.expect('무료로 내려간다', () => now(t), (s) => s === '무료 · 바탕 요금제 · AI 잠김');
        await t.click('인터넷 잇기');
        await t.click('앱 다시 켜기');
        await t.expect('다시 이으면 돌아온다', () => now(t), (s) => s === '프로 · 확인됨 · AI 열림');
      },
    },
    {
      title: '고친 증서와 되돌린 시계는 믿지 않는다',
      steps: '증서를 프리미엄으로 고치고 끊은 채 다시 켠다.',
      async run(t) {
        await t.demo.ready;
        await t.click('시계를 나흘 뒤로');
        await t.expect('받은 때보다 앞선 시계는 믿지 않는다', () => now(t), (s) => s === '무료 · 바탕 요금제 · AI 잠김');
        await t.code('시계를 되돌리기', () => t.demo.pass(4));
        await t.click('증서 고쳐 쓰기');
        await t.click('인터넷 끊기');
        await t.click('앱 다시 켜기');
        await t.expect('프리미엄이 아니라 무료다', () => now(t), (s) => s === '무료 · 바탕 요금제 · AI 잠김');
      },
    },
  ],
});
