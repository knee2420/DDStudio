import { b, caretText, edit, featurePage, nodeOf, outlineOf, paste, row, shape } from '../outlineDemo';

const DOCUMENTS = [
  { target: '기획/로드맵', label: '로드맵', detail: '기획' },
  { target: '기획/회의록', label: '회의록', detail: '기획' },
  { target: '일기', label: '일기' },
];

export default featurePage({
  order: 5,
  title: '링크, 태그, 글자 모양',
  does: '[[문서]], #태그, 웹 주소, 굵게·기울임·취소선·강조·코드를 알아보고 모양으로 보입니다.',
  cannot: '링크를 여는 일과 문서 찾기는 앱이 합니다. 여기서는 부탁만 기록합니다. 한 줄 글이라 표나 제목 같은 Markdown은 바꾸지 않습니다.',
  ours: 'host.openLink · hoverLink · findLinks · copyNodeLink, parseInline',
  original: '옵시디언의 MarkdownRenderer와 링크 자동완성 (여기서는 직접 만듦)',
  document: () => outlineOf('링크', b('문서', [], { text: '먼저 [[기획/로드맵|로드맵]] 보기 #할일' }), b('웹', [], { text: '[공식 문서](https://example.com/a) 또는 https://example.com/b.' }), b('모양', [], { text: '**굵게** *기울임* ~~취소~~ ==강조== `code`' }), b('새 글')),
  host: (ask) => ({
    openLink: (target) => ask(`열기 ${target}`),
    findLinks: (query) => DOCUMENTS.filter(({ target }) => target.includes(query)),
    copyNodeLink: (id) => ask(`주소 복사 ${id}`),
  }),
  checks: [
    {
      title: '링크와 태그를 누르면 앱에 부탁한다',
      steps: '「로드맵」, 「#할일」, 「공식 문서」를 차례로 누른다.',
      async run(t) {
        await t.click('로드맵');
        await t.expect('보이는 이름이 아니라 문서 이름을 넘긴다', () => t.demo.asked.at(-1), (s) => s === '열기 기획/로드맵');
        await t.click('#할일');
        await t.expect('태그도 넘긴다', () => t.demo.asked.at(-1), (s) => s === '열기 #할일');
        await t.click('공식 문서');
        await t.expect('웹 주소를 넘긴다', () => t.demo.asked.at(-1), (s) => s === '열기 https://example.com/a');
        await t.click('https://example.com/b');
        await t.expect('문장 끝의 마침표는 주소가 아니다', () => t.demo.asked.at(-1), (s) => s === '열기 https://example.com/b');
        await t.expect('링크를 눌러도 편집은 시작되지 않는다', () => t.demo.store.getState().focusedNodeId, (id) => id === null);
      },
    },
    {
      title: '쓸 때는 글자 그대로 보인다',
      steps: '「모양」 줄의 「기울임」을 누른다.',
      async run(t) {
        await t.expect('평소에는 표시가 숨는다', () => t.text(`${row('모양')} .dd-outline-text`), (s) => s === '굵게 기울임 취소 강조 code');
        await t.act('「기울임」 글자를 누르기', () => t.all(`${row('모양')} em`)[0], (el) => {
          const { left, top, height } = el.getBoundingClientRect();
          el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: left + 1, clientY: top + height / 2 }));
        });
        await t.expect('누른 글자 자리에 캐럿이 놓인다', caretText, (s) => s === '**굵게** *|기울임* ~~취소~~ ==강조== `code`');
      },
    },
    {
      title: '[[ 를 치면 문서를 고를 수 있다',
      steps: '「새 글」 끝에 [[회 를 치고 엔터를 누른다.',
      async run(t) {
        await edit(t, '새 글');
        await t.type(' [[');
        await t.expect('문서 목록이 뜬다', () => t.all('[role=option]').length, (n) => n === 3);
        await t.type('회');
        await t.expect('맞는 것만 남는다', () => t.text('[role=option]'), (s) => s === '회의록기획');
        await t.press('Enter');
        await t.expect('링크가 완성되고 줄은 나뉘지 않는다', () => nodeOf(t, '새 글')?.text, (s) => s === '새 글 [[기획/회의록]]');
        await t.expect('캐럿은 링크 뒤에 있다', caretText, (s) => s.endsWith(']]|'));
      },
    },
    {
      title: '글자를 고르고 주소를 붙이면 링크가 된다',
      steps: '「새 글」을 모두 고르고 https://example.com 을 붙여 넣는다.',
      async run(t) {
        await edit(t, '새 글');
        await t.act('글자를 모두 고르기', () => document.activeElement ?? undefined, (el) => window.getSelection()!.selectAllChildren(el));
        await paste(t, '웹 주소를', 'https://example.com');
        await t.expect('이름이 있는 링크가 된다', () => nodeOf(t, '새 글')?.text, (s) => s === '[새 글](https://example.com)');
        await t.expect('다른 줄은 그대로다', () => shape(t).startsWith('먼저'));
      },
    },
  ],
});
