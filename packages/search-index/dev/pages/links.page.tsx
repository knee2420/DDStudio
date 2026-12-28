import { featurePages, type Feature, type Tester } from 'dev-book/checks';
import { Demo, DemoView } from '../demo';

type T = Tester<Demo>;
const back = (t: T) => t.text('[data-testid=back]');
const found = (t: T) => t.text('[data-testid=found]');

export default featurePages<Demo, Feature<Demo>>({
  group: '써 보기',
  exportPath: 'search-index',
  setup: () => new Demo(),
  render: (demo) => <DemoView demo={demo} />,
  dispose: (demo) => demo.index.dispose(),
})({
  order: 1,
  title: '찾기와 백링크',
  does: '파일마다 두 글자 조각과 링크를 뽑아 둡니다. 찾을 때는 맞을 만한 파일만 읽고, 어느 글이 이 글을 이었는지는 읽지 않고 압니다.',
  cannot: '디스크와 DB를 모릅니다. 파일을 읽는 일과 색인을 담는 일은 앱이 넣어 줍니다. 뜻으로 찾는 것도 아직 없습니다.',
  ours: 'createSearchIndex · backlinks · planMove · rewriteLinks',
  original: 'Obsidian metadataCache · resolvedLinks',
  actions: [
    { label: '회의록 → 주간 회의', run: (demo) => void demo.rename('회의록.md', '주간 회의.md') },
    { label: '링크 하나 더 쓰기', run: (demo) => void demo.write('메모.md', '[[회의록]]을 다시 볼 것') },
  ],
  checks: [
    {
      title: '맞을 만한 파일만 읽는다',
      steps: '「봄계획」을 찾는다.',
      async run(t: T) {
        await t.demo.ready;
        await t.code("search('봄계획')", () => t.demo.look({ query: '봄계획' }));
        await t.expect('붙여 쓴 말도 찾는다', () => found(t), (s) => s.includes('봄계획을 세웠다'));
        await t.expect('파일 하나만 읽었다', () => t.demo.read, (n) => n === 1);
      },
    },
    {
      title: '이름을 바꾸면 이은 글도 고친다',
      steps: '「회의록」을 「주간 회의」로 바꾼다.',
      async run(t: T) {
        await t.demo.ready;
        await t.code('planMove → rewriteLinks', () => t.demo.rename('회의록.md', '주간 회의.md'));
        await t.expect('두 글이 새 이름을 가리킨다', () => back(t), (s) => s.includes('[[주간 회의#결정|지난 회의]]') && s.includes('[[주간 회의]] 정리하기'));
      },
    },
  ],
});
