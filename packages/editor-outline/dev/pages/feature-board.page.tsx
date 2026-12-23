import { b, featurePage, menu, nodeOf, outlineOf, row, shape, type OutlineDemo } from '../outlineDemo';
import type { Tester } from 'dev-book/checks';

const column = (id: string) => `.dd-outline-column[aria-label="${id}"]`;

async function drag(t: Tester<OutlineDemo>, what: string, handle: () => HTMLElement | undefined, target: () => HTMLElement, side: 'left' | 'middle') {
  await t.act(what, handle, (dot) => {
    const dataTransfer = new DataTransfer();
    const rect = target().getBoundingClientRect();
    const at = { clientX: rect.left + (side === 'left' ? 4 : rect.width / 2), clientY: rect.top + rect.height / 2 };
    const fire = (el: Element, type: string) => el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer, ...at }));
    fire(dot, 'dragstart');
    fire(target(), 'dragover');
    fire(target(), 'drop');
    fire(dot, 'dragend');
  });
}

export default featurePage({
  order: 7,
  title: '보드로 보기',
  does: '같은 불릿을 칸과 카드로 보입니다. 불릿이 칸이 되고, 그 하위가 카드가 됩니다.',
  cannot: '칸의 폭은 저장하지 않습니다. 카드에서는 노트와 파일이 보이지 않고, 여러 카드를 한꺼번에 고를 수 없습니다.',
  ours: 'store.setDefaultView · setNodesViewMode, toBoardViewModel',
  original: 'Gaeddong Outliner의 OutlineBoard',
  document: () => ({ ...outlineOf('작업', b('할 것', [b('조사', [b('책')]), b('초안')]), b('하는 중', [b('회의')]), b('끝')), defaultView: 'board' as const }),
  checks: [
    {
      title: '불릿과 보드를 오간다',
      steps: '보기 방식에서 「불릿」, 다시 「보드」를 누른다.',
      async run(t) {
        await t.expect('칸이 세 개 보인다', () => t.all('.dd-outline-column').length, (n) => n === 3);
        const before = shape(t);
        await t.click('불릿');
        await t.expect('불릿으로 보인다', () => t.all('.dd-outline-row').length, (n) => n === 7);
        await t.expect('내용은 그대로고 보기 방식만 적힌다', () => [shape(t) === before, t.demo.model.getDocument().defaultView].join(), (s) => s === 'true,bullets');
        await t.click('보드');
        await t.expect('다시 보드다', () => t.all('.dd-outline-column').length, (n) => n === 3);
      },
    },
    {
      title: '카드를 다른 칸으로 옮긴다',
      steps: '「초안」 카드의 점을 끌어 비어 있는 「끝」 칸에 놓는다.',
      async run(t) {
        await drag(t, '「초안」을 「끝」 칸에 놓기', () => t.all(`${column('할 것')} .dd-outline-card`)[1]?.querySelector<HTMLElement>('.dd-outline-dot') ?? undefined, () => t.all(column('끝'))[0], 'middle');
        await t.expect('불릿도 옮겨진다', () => shape(t), (s) => s === '할 것(조사(책)) 하는 중(회의) 끝(초안)');
      },
    },
    {
      title: '칸의 순서를 바꾼다',
      steps: '「끝」 칸의 점을 끌어 「할 것」 칸의 왼쪽에 놓는다.',
      async run(t) {
        await drag(t, '「끝」 칸을 맨 앞에 놓기', () => t.all(`${column('끝')} .dd-outline-dot`)[0], () => t.all(column('할 것'))[0], 'left');
        await t.expect('순서가 바뀐다', () => shape(t), (s) => s === '끝 할 것(조사(책) 초안) 하는 중(회의)');
      },
    },
    {
      title: '카드를 더하고 바로 쓴다',
      steps: '「끝」 칸의 카드 추가를 누르고 쓴다. 이어서 되돌린다.',
      async run(t) {
        await t.click('카드 추가', { within: column('끝') });
        await t.type('발표');
        await t.expect('칸의 하위로 저장된다', () => shape(t), (s) => s.endsWith('끝(발표)'));
        await t.press('z', { ctrl: true });
        await t.expect('쓴 글이 되돌아간다', () => shape(t), (s) => s.endsWith('끝()') || s.endsWith('끝'));
      },
    },
    {
      title: '카드가 든 칸을 지울 때는 묻는다',
      steps: '「할 것」 칸의 삭제를 누르고 취소한다.',
      async run(t) {
        await t.click('칸 삭제', { within: column('할 것') });
        await t.expect('먼저 묻는다', () => t.all('[role=alertdialog]').length, (n) => n === 1);
        await t.click('취소', { within: '[role=alertdialog]' });
        await t.expect('그대로 있다', () => nodeOf(t, '할 것')?.children.length, (n) => n === 2);
      },
    },
    {
      title: '불릿 하나만 보드로 만든다',
      steps: '불릿 보기에서 「할 것」의 종류를 보드로 바꾸고 안으로 들어간다.',
      async run(t) {
        await t.click('불릿');
        await menu(t, '할 것', '종류 바꾸기', '보드');
        await t.expect('보드라고 표시된다', () => t.text(`${row('할 것')} .dd-outline-chip`), (s) => s === '보드');
        await t.click('안으로 들어가기. 끌면 이동, Alt를 누른 채 놓으면 복제', { within: row('할 것') });
        await t.expect('안은 보드로 보인다', () => t.all('.dd-outline-column').length, (n) => n === 2);
        await t.click('처음');
        await t.expect('전체는 여전히 불릿이다', () => t.all('.dd-outline-row').length, (n) => n === 7);
      },
    },
  ],
});
