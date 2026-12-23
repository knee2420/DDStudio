import { b, caretText, copy, dragBullet, dragSelect, edit, featurePage, menu, nodeOf, outlineOf, paste, row, shape } from '../outlineDemo';

const selected = '.dd-outline-row[data-selected] .dd-outline-text';

export default featurePage({
  order: 4,
  title: '여러 개 고르기와 붙여 넣기',
  does: '여러 불릿을 골라 한꺼번에 옮기고, 바꾸고, 복사합니다. 다른 앱의 목록도 불릿으로 붙습니다.',
  cannot: '떨어져 있는 줄을 하나씩 골라 더하는 것은 안 됩니다. 이어진 줄만 고릅니다.',
  ours: 'store.selectNodes · insertNodes · replaceNodes, parseOutlineToNodes · toOutlineText',
  original: 'Gaeddong Outliner의 useRowSelection, outlineClipboard',
  document: () => outlineOf('회의', b('안건', [b('예산'), b('일정')]), b('결정'), b('참고')),
  checks: [
    {
      title: '끌어서 고르고 들여쓴다',
      steps: '「결정」에서 「참고」까지 끌고 Tab을 누른다.',
      async run(t) {
        await dragSelect(t, '결정', '참고');
        await t.expect('두 줄이 골라진다', () => t.text(selected), (s) => s === '결정 | 참고');
        await t.expect('몇 개인지 보인다', () => t.text('.dd-outline-selection strong'), (s) => s === '2개 선택');
        await t.press('Tab');
        await t.expect('함께 들어간다', () => shape(t), (s) => s === '안건(예산 일정 결정 참고)');
        await t.press('z', { ctrl: true });
        await t.expect('한 번에 되돌아간다', () => shape(t), (s) => s === '안건(예산 일정) 결정 참고');
      },
    },
    {
      title: '키보드로 고르는 범위를 넓힌다',
      steps: '「결정」에서 Ctrl+A를 누르고(글이 비어 있지 않으면 두 번), Shift+↓, 그다음 Esc를 누른다.',
      async run(t) {
        await edit(t, '결정');
        await t.act('글자를 모두 고르기', () => document.activeElement ?? undefined, (el) => window.getSelection()!.selectAllChildren(el));
        await t.press('a', { ctrl: true });
        await t.expect('불릿이 골라진다', () => t.text(selected), (s) => s === '결정');
        await t.press('ArrowDown', { shift: true });
        await t.expect('아래로 넓어진다', () => t.text(selected), (s) => s === '결정 | 참고');
        await t.press('Escape');
        await t.expect('풀린다', () => t.all(selected).length, (n) => n === 0);
      },
    },
    {
      title: '고른 것을 메뉴로 바꾼다',
      steps: '「결정」과 「참고」를 고르고, 「결정」의 메뉴에서 할 일로 바꾼다.',
      async run(t) {
        await dragSelect(t, '결정', '참고');
        await menu(t, '결정', '종류 바꾸기', '할 일');
        await t.expect('고른 것이 모두 바뀐다', () => [nodeOf(t, '결정')?.nodeType, nodeOf(t, '참고')?.nodeType], (v) => v.every((type) => type === 'todo'));
        await t.expect('고른 상태가 유지된다', () => t.text(selected), (s) => s === '결정 | 참고');
      },
    },
    {
      title: '여러 개를 지울 때는 묻는다',
      steps: '「결정」과 「참고」를 고르고 막대의 삭제를 누른다. 한 번은 취소하고, 한 번은 지운다.',
      async run(t) {
        await dragSelect(t, '결정', '참고');
        await t.click('삭제', { within: '.dd-outline-selection' });
        await t.expect('몇 개인지 알려 준다', () => t.text('[role=alertdialog] h2'), (s) => s === '불릿 2개와 그 하위 항목을 모두 지울까요?');
        await t.click('취소', { within: '[role=alertdialog]' });
        await t.expect('취소하면 그대로다', () => shape(t), (s) => s === '안건(예산 일정) 결정 참고');
        await t.click('삭제', { within: '.dd-outline-selection' });
        await t.click('삭제', { within: '[role=alertdialog]' });
        await t.expect('지워진다', () => shape(t), (s) => s === '안건(예산 일정)');
      },
    },
    {
      title: '다른 불릿의 하위로 옮긴다',
      steps: '「참고」의 메뉴에서 이동을 누르고, 「예산」을 찾아 고른다.',
      async run(t) {
        await menu(t, '참고', '이동');
        await t.act('옮길 곳 찾기 칸 누르기', () => t.all('[role=dialog] input')[0], (el) => el.focus());
        await t.type('예산');
        await t.expect('맞는 곳만 남고, 어디에 있는지 보인다', () => t.text('.dd-outline-destinations button'), (s) => s === '맨 위 단계로 | 예산안건');
        await t.click('예산안건');
        await t.expect('하위로 들어간다', () => shape(t), (s) => s === '안건(예산(참고) 일정) 결정');
      },
    },
    {
      title: '묶음을 끌어 옮긴다',
      steps: '「결정」과 「참고」를 고르고 「결정」의 점을 「예산」 위에 놓는다.',
      async run(t) {
        await dragSelect(t, '결정', '참고');
        await dragBullet(t, '결정', '예산', 'before');
        await t.expect('순서를 지키며 함께 간다', () => shape(t), (s) => s === '안건(결정 참고 예산 일정)');
      },
    },
    {
      title: '복사해서 붙이면 종류까지 따라온다',
      steps: '할 일로 바꾼 「안건」부터 「일정」까지 골라 복사하고, 「참고」에 붙여 넣는다.',
      async run(t) {
        await menu(t, '안건', '종류 바꾸기', '할 일');
        await dragSelect(t, '안건', '일정');
        const copied = await copy(t);
        await t.expect('다른 앱에는 글 목록으로 간다', () => copied.getData('text/plain'), (s) => s === '- [ ] 안건\n  - 예산\n  - 일정');
        await edit(t, '참고');
        await paste(t, '복사한 것을', copied);
        await t.expect('아래에 들어간다', () => shape(t), (s) => s === '안건(예산 일정) 결정 참고 안건(예산 일정)');
        await t.expect('할 일인 것도 그대로다', () => t.demo.model.getDocument().rootNodes.at(-1)?.nodeType, (v) => v === 'todo');
        await t.expect('원본과 다른 불릿이다', () => t.demo.model.getDocument().rootNodes.at(-1)?.id !== '안건');
      },
    },
    {
      title: '잘라내서 옮긴다',
      steps: '「결정」부터 「참고」까지 잘라내고 「일정」에 붙여 넣는다.',
      async run(t) {
        await dragSelect(t, '결정', '참고');
        const cut = await copy(t, 'cut');
        await t.expect('사라진다', () => shape(t), (s) => s === '안건(예산 일정)');
        await t.expect('바로 위 불릿을 이어 쓴다', caretText, (s) => s.includes('일정'));
        await edit(t, '일정');
        await paste(t, '잘라낸 것을', cut);
        await t.expect('새 자리에 들어간다', () => shape(t), (s) => s === '안건(예산 일정 결정 참고)');
      },
    },
    {
      title: '다른 앱의 목록을 불릿으로 붙인다',
      steps: '「참고」에 들여쓴 Markdown 목록을 붙여 넣는다. 한 줄짜리도 붙여 본다.',
      async run(t) {
        await edit(t, '참고');
        await paste(t, 'Markdown 목록을', '- 도서\n  - [x] 소설\n  - [ ] 시집\n- 영화');
        await t.expect('들여쓰기가 단계가 된다', () => shape(t), (s) => s === '안건(예산 일정) 결정 참고 도서(소설 시집) 영화');
        await t.expect('체크 표시도 읽는다', () => t.all('[role=checkbox]').map((el) => el.getAttribute('aria-checked')).join(), (s) => s === 'true,false');
      },
    },
    {
      title: '비어 있는 불릿에 붙여도 하위를 잃지 않는다',
      steps: '「안건」의 글자를 지우고 두 줄을 붙여 넣는다.',
      async run(t) {
        await t.code('「안건」의 글자 지우기', () => t.demo.store.getState().updateText('안건', ''));
        await edit(t, '안건');
        await paste(t, '두 줄을', '하나\n둘');
        await t.expect('하위가 남아 있다', () => shape(t), (s) => s.includes('예산') && s.includes('하나') && s.includes('둘'));
        await t.expect('원래 불릿도 있다', () => t.all(row('안건')).length, (n) => n === 1);
      },
    },
  ],
});
