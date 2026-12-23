import type { OutlineHost } from '../../src/react';
import { b, dropOutside, edit, featurePage, menu, nodeOf, outlineOf, row, shape } from '../outlineDemo';

const PICTURE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="steelblue"/><circle cx="80" cy="45" r="28" fill="white"/></svg>')}`;
const TREE_ITEM = 'application/x-dd-tree-item';

const host = (ask: (what: string) => void): OutlineHost => ({
  files: {
    resolveUrl: (target) => (target.includes('없는') ? null : PICTURE),
    open: (target) => ask(`열기 ${target}`),
    pick: () => Promise.resolve('자료/고른 파일.docx'),
    importFiles: (files) => (files.some((file) => file.size === 0) ? Promise.reject(new Error('빈 파일입니다')) : Promise.resolve(files.map((file) => `첨부/${file.name}`))),
    thumbnail: () => Promise.resolve(PICTURE),
  },
  drops: {
    accepts: (types) => types.includes(TREE_ITEM),
    read: (data) => [{ text: `[[${data.getData(TREE_ITEM)}]]` }],
  },
  onError: (error) => ask(`오류 ${(error as Error).message}`),
});

export default featurePage({
  order: 6,
  title: '노트와 파일',
  does: '불릿에 부연 설명을 달고, 그림·PDF·다른 파일을 붙입니다.',
  cannot: '파일을 보관하고 여는 일은 앱이 합니다. 파일에는 주소만 적힙니다. 떼어 내도 원래 파일은 지우지 않습니다.',
  ours: 'store.setNote · insertDropped, host.files · host.drops',
  original: 'Gaeddong Outliner의 OutlineNoteInput, attachments',
  document: () => outlineOf('자료', b('사진', [], { file: { target: '사진/바다.png' } }), b('보고서', [], { file: { target: '문서/보고서.pdf' }, note: '3쪽 표를 다시 볼 것\n그리고 결론' }), b('잃어버린 것', [], { file: { target: '없는 파일.zip' } }), b('정리', [b('하위')]), b('', [], { id: '빈 줄' })),
  host,
  checks: [
    {
      title: '긴 노트는 한 줄만 보이고, 누르면 다 보인다',
      steps: '「보고서」의 두 줄짜리 노트를 본 다음 누른다.',
      async run(t) {
        const note = () => t.all(`${row('보고서')} .dd-outline-note`)[0];
        const height = () => note().getBoundingClientRect().height;
        await t.expect('한 줄 높이다', () => note() !== undefined && note().scrollHeight > height() + 5);
        const folded = height();
        await t.act('노트 누르기', note, (el) => el.focus());
        await t.expect('두 줄이 다 보인다', height, (h) => h > folded * 1.5);
      },
    },
    {
      title: '노트를 쓰고 돌아온다',
      steps: '「정리」에서 Shift+엔터를 누르고 쓴 다음 Esc를 누른다.',
      async run(t) {
        await edit(t, '정리');
        await t.press('Enter', { shift: true });
        await t.type('주말까지');
        await t.expect('노트로 저장된다', () => nodeOf(t, '정리')?.note, (s) => s === '주말까지');
        await t.press('Escape');
        await t.expect('불릿으로 돌아온다', () => t.demo.store.getState().focusedNodeId, (id) => id === '정리');
        await t.press('z', { ctrl: true });
        await t.expect('쓴 노트가 한 번에 되돌아간다', () => nodeOf(t, '정리')?.note ?? '(없음)', (s) => s === '(없음)');
      },
    },
    {
      title: '비운 노트는 사라진다',
      steps: '「정리」에 노트를 열었다가 쓰지 않고 다른 불릿을 누른다.',
      async run(t) {
        await menu(t, '정리', '노트 추가');
        await t.expect('쓸 칸이 열린다', () => t.all(`${row('정리')} .dd-outline-note`).length, (n) => n === 1);
        await edit(t, '하위');
        await t.expect('칸이 사라진다', () => t.all(`${row('정리')} .dd-outline-note`).length, (n) => n === 0);
        await t.expect('파일에도 남지 않는다', () => 'note' in nodeOf(t, '정리')!, (v) => !v);
      },
    },
    {
      title: '파일을 종류에 맞게 보인다',
      steps: '화면을 본다. 「사진」의 그림을 누른다.',
      async run(t) {
        await t.expect('그림이 보인다', () => t.all(`${row('사진')} img`).length, (n) => n === 1);
        await t.expect('PDF는 첫 쪽이 보인다', () => t.all(`${row('보고서')} img`).length, (n) => n === 1);
        await t.expect('찾을 수 없는 파일은 이름만 보인다', () => t.text(`${row('잃어버린 것')} [data-missing]`), (s) => s === '없는 파일.zip');
        await t.act('그림 누르기', () => t.all(`${row('사진')} .dd-outline-file button`)[0], (el) => el.click());
        await t.expect('열어 달라고 부탁한다', () => t.demo.asked.at(-1), (s) => s === '열기 사진/바다.png');
      },
    },
    {
      title: '파일을 골라 붙이고 뗀다',
      steps: '「하위」의 메뉴에서 파일 붙이기를 누르고, 생긴 파일을 뗀다.',
      async run(t) {
        await menu(t, '하위', '파일 붙이기');
        await t.expect('글이 있는 불릿이면 그 아래에 들어간다', () => nodeOf(t, '하위')?.children[0]?.file?.target, (s) => s === '자료/고른 파일.docx');
        await t.click('파일 떼기 (파일은 지우지 않습니다)', { within: row(nodeOf(t, '하위')!.children[0].id) });
        await t.expect('주소만 사라진다', () => nodeOf(t, '하위')?.children[0]?.file === undefined);
      },
    },
    {
      title: '밖에서 끌어온 파일을 붙인다',
      steps: '빈 줄에 파일 두 개를 끌어다 놓는다.',
      async run(t) {
        await dropOutside(t, '파일 두 개', '빈 줄', (data) => ['a.png', 'b.txt'].forEach((name) => data.items.add(new File(['x'], name))));
        await t.expect('첫 파일은 그 줄에, 다음 것은 새 줄에 붙는다', () => t.demo.model.getDocument().rootNodes.slice(-2).map((node) => node.file?.target), (v) => v.join() === '첨부/a.png,첨부/b.txt');
        await t.code('되돌리기', () => t.demo.store.getState().undo());
        await t.expect('한 번에 되돌아간다', () => t.demo.model.getDocument().rootNodes.length, (n) => n === 5);
      },
    },
    {
      title: '파일 트리에서 끌어온 문서는 링크가 된다',
      steps: '왼쪽 파일 트리의 문서를 「정리」에, 그다음 빈 곳에 놓는다.',
      async run(t) {
        await dropOutside(t, '「회의록」 문서', '정리', (data) => data.setData(TREE_ITEM, '회의록'));
        await t.expect('하위에 링크로 들어간다', () => shape(t), (s) => s.includes('정리(하위 [[회의록]])'));
        await dropOutside(t, '「로드맵」 문서', null, (data) => data.setData(TREE_ITEM, '로드맵'));
        await t.expect('빈 곳에 놓으면 맨 끝에 들어간다', () => shape(t), (s) => s.endsWith('[[로드맵]]'));
      },
    },
    {
      title: '보관하지 못하면 알리고 아무것도 바꾸지 않는다',
      steps: '빈 파일을 「정리」에 놓는다. 이 앱은 빈 파일을 거절한다.',
      async run(t) {
        const before = shape(t);
        await dropOutside(t, '빈 파일', '정리', (data) => data.items.add(new File([], '빈.txt')));
        await t.expect('앱에 까닭이 전해진다', () => t.demo.asked.at(-1), (s) => s === '오류 빈 파일입니다');
        await t.expect('아웃라인은 그대로다', () => shape(t), (s) => s === before);
      },
    },
  ],
});
