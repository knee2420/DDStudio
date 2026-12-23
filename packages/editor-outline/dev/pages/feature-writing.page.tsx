import { caretText, copy, dragBullet, edit, featurePage, nodeOf, outlineOf, b, shape } from '../outlineDemo';

export default featurePage({
  order: 1,
  title: '글쓰기와 옮기기',
  does: '불릿에 글을 쓰고, 나누고, 합치고, 들여쓰고, 끌어서 옮깁니다. 무엇을 했든 되돌릴 수 있습니다.',
  cannot: '한 불릿은 한 줄 글입니다. 여러 줄이 필요하면 노트를 씁니다. 되돌리기 기록은 100번까지이고, 화면을 닫으면 사라집니다.',
  ours: 'OutlineEditor · createOutlineEditorStore',
  original: 'Gaeddong Outliner의 outlineEditor, OutlineRow, applyPatch',
  document: () => outlineOf('장보기', b('채소', [b('당근'), b('양파')]), b('우유'), b('빵')),
  checks: [
    {
      title: '글 가운데서 엔터를 누르면 둘로 나뉜다',
      steps: '「우유」의 「우」 뒤를 누르고 엔터를 누른다.',
      async run(t) {
        await edit(t, '우유', 1);
        await t.press('Enter');
        await t.expect('「우」와 「유」로 나뉜다', () => shape(t), (s) => s === '채소(당근 양파) 우 유 빵');
        await t.expect('캐럿은 새 불릿의 맨 앞에 있다', caretText, (s) => s === '|유');
        await t.type('산');
        await t.expect('이어서 쓰면 새 불릿에 들어간다', () => shape(t), (s) => s.includes('산유'));
      },
    },
    {
      title: '맨 앞에서 백스페이스를 누르면 윗줄과 합쳐진다',
      steps: '「빵」의 맨 앞에서 백스페이스를 누른다. 하위가 있는 「채소」에서도 눌러 본다.',
      async run(t) {
        await edit(t, '빵', 0);
        await t.press('Backspace');
        await t.expect('윗줄에 붙는다', () => shape(t), (s) => s === '채소(당근 양파) 우유빵');
        await t.expect('캐럿은 이어 붙인 자리에 있다', caretText, (s) => s === '우유|빵');
        await edit(t, '채소', 0);
        await t.press('Backspace');
        await t.expect('하위가 있는 불릿은 지우지 않는다', () => shape(t), (s) => s === '채소(당근 양파) 우유빵');
      },
    },
    {
      title: 'Tab으로 들여쓰고 Shift+Tab으로 내어쓴다',
      steps: '「우유」의 「우」 뒤에서 Tab, 이어서 Shift+Tab을 누른다.',
      async run(t) {
        await edit(t, '우유', 1);
        await t.press('Tab');
        await t.expect('「채소」의 하위가 된다', () => shape(t), (s) => s === '채소(당근 양파 우유) 빵');
        await t.expect('쓰던 자리에 캐럿이 남는다', caretText, (s) => s === '우|유');
        await t.press('Tab', { shift: true });
        await t.expect('제자리로 돌아온다', () => shape(t), (s) => s === '채소(당근 양파) 우유 빵');
      },
    },
    {
      title: 'Alt+화살표로 순서를 바꾼다',
      steps: '「빵」에서 Alt+↑를 두 번 누른다.',
      async run(t) {
        await edit(t, '빵', 1);
        await t.press('ArrowUp', { alt: true });
        await t.press('ArrowUp', { alt: true });
        await t.expect('맨 위로 올라간다', () => shape(t), (s) => s === '빵 채소(당근 양파) 우유');
        await t.expect('순서가 바뀌어도 계속 쓸 수 있다', caretText, (s) => s === '빵|');
      },
    },
    {
      title: '화살표로 줄을 오간다',
      steps: '「당근」에서 ↓, ↓, ↑를 누른다.',
      async run(t) {
        await edit(t, '당근', 1);
        await t.press('ArrowDown');
        await t.expect('아랫줄의 같은 자리로 간다', caretText, (s) => s === '양|파');
        await t.press('ArrowDown');
        await t.expect('상위 단계로도 이어진다', caretText, (s) => s === '우|유');
        await t.press('ArrowUp');
        await t.expect('다시 올라온다', caretText, (s) => s === '양|파');
      },
    },
    {
      title: '되돌리고 다시 한다',
      steps: '글을 쓰고, 나누고, 들여쓴 다음 Ctrl+Z를 세 번, Ctrl+Y를 한 번 누른다.',
      async run(t) {
        await edit(t, '빵');
        await t.type(' 두 개');
        await t.press('Enter');
        await t.press('Tab');
        await t.press('z', { ctrl: true });
        await t.expect('들여쓰기만 되돌아간다', () => shape(t), (s) => s.startsWith('채소(당근 양파) 우유 빵 두 개 '));
        await t.press('z', { ctrl: true });
        await t.press('z', { ctrl: true });
        await t.expect('쓴 글도 한 번에 되돌아간다', () => shape(t), (s) => s === '채소(당근 양파) 우유 빵');
        await t.press('y', { ctrl: true });
        await t.expect('다시 하면 글이 돌아온다', () => shape(t), (s) => s === '채소(당근 양파) 우유 빵 두 개');
        await t.expect('캐럿도 그 불릿에 있다', caretText, (s) => s.replace('|', '') === '빵 두 개');
      },
    },
    {
      title: '불릿 점을 끌어 옮긴다',
      steps: '「빵」의 점을 「우유」의 글자 오른쪽에, 그다음 「당근」의 위에 놓는다.',
      async run(t) {
        await dragBullet(t, '빵', '우유', 'inside');
        await t.expect('글자 오른쪽에 놓으면 하위로 들어간다', () => shape(t), (s) => s === '채소(당근 양파) 우유(빵)');
        await dragBullet(t, '빵', '당근', 'before');
        await t.expect('위에 놓으면 그 위로 간다', () => shape(t), (s) => s === '채소(빵 당근 양파) 우유');
        await dragBullet(t, '채소', '당근', 'inside');
        await t.expect('자기 하위에는 놓이지 않는다', () => shape(t), (s) => s === '채소(빵 당근 양파) 우유');
      },
    },
    {
      title: 'Alt를 누른 채 놓으면 복제된다',
      steps: '「채소」의 점을 Alt를 누른 채 「빵」의 아래에 놓는다.',
      async run(t) {
        await dragBullet(t, '채소', '빵', 'after', { alt: true });
        await t.expect('하위까지 복제된다', () => shape(t), (s) => s === '채소(당근 양파) 우유 빵 채소(당근 양파)');
        await t.expect('원래 불릿은 그대로다', () => nodeOf(t, '채소')?.children.length, (n) => n === 2);
      },
    },
    {
      title: '글자만 고른 채 복사하면 불릿을 건드리지 않는다',
      steps: '「우유」의 글자를 골라 Ctrl+C를 누른다.',
      async run(t) {
        await edit(t, '우유');
        const copied = await copy(t);
        await t.expect('편집기는 브라우저에 맡긴다', () => copied.types.length, (n) => n === 0);
      },
    },
  ],
});
