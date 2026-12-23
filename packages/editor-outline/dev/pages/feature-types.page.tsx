import { b, edit, featurePage, menu, nodeOf, outlineOf, row } from '../outlineDemo';

export default featurePage({
  order: 3,
  title: '종류와 완료',
  does: '불릿을 제목, 할 일, 선택, 인용, 코드, 구분선으로 바꾸고 끝낸 일을 표시합니다.',
  cannot: '「선택」은 여러 개를 고를 수 있습니다. 하나만 고르게 막지 않습니다. 완료한 것을 숨기는 기능은 아직 없습니다.',
  ours: 'store.setNodesType · toggleCompleted (파일에는 nodeType, isCompleted, completedAt)',
  original: 'Gaeddong Outliner의 outlineNodeTypes',
  document: () => outlineOf('여행 준비', b('짐 싸기', [b('여권'), b('충전기')], { nodeType: 'todo' }), b('숙소', [b('호텔', [], { nodeType: 'choice' }), b('민박', [], { nodeType: 'choice' })]), b('메모')),
  checks: [
    {
      title: '할 일을 끝낸다',
      steps: '「짐 싸기」의 체크 상자를 누르고, 다시 누른다.',
      async run(t) {
        await t.click('완료 처리', { within: row('짐 싸기') });
        await t.expect('완료로 저장된다', () => nodeOf(t, '짐 싸기')?.isCompleted, (v) => v === true);
        await t.expect('끝낸 때도 적힌다', () => typeof nodeOf(t, '짐 싸기')?.completedAt, (v) => v === 'number');
        await t.expect('하위는 흐려질 뿐 완료되지 않는다', () => [t.all(`${row('여권')}[data-dimmed]`).length, nodeOf(t, '여권')?.isCompleted ?? false], ([dimmed, done]) => dimmed === 1 && !done);
        await t.click('완료 취소', { within: row('짐 싸기') });
        await t.expect('취소하면 원래대로다', () => nodeOf(t, '짐 싸기')?.isCompleted ?? false, (v) => !v);
      },
    },
    {
      title: 'Ctrl+엔터로 끝낸다',
      steps: '「메모」를 쓰다가 Ctrl+엔터를 누른다.',
      async run(t) {
        await edit(t, '메모');
        await t.press('Enter', { ctrl: true });
        await t.expect('어떤 종류든 완료할 수 있다', () => nodeOf(t, '메모')?.isCompleted, (v) => v === true);
      },
    },
    {
      title: '선택지에서 고른다',
      steps: '「호텔」의 점을 누른다. 이어서 Ctrl을 누른 채 누른다.',
      async run(t) {
        await t.click('선택', { within: row('호텔') });
        await t.expect('고른 것으로 저장된다', () => nodeOf(t, '호텔')?.isCompleted, (v) => v === true);
        await t.expect('줄이 그어지지 않는다', () => getComputedStyle(t.all(`${row('호텔')} .dd-outline-text`)[0]).textDecorationLine, (s) => s === 'none');
        await t.expect('다른 선택지는 그대로다', () => nodeOf(t, '민박')?.isCompleted ?? false, (v) => !v);
        await t.click('선택 취소', { within: row('호텔'), ctrl: true });
        await t.expect('Ctrl을 누르고 누르면 안으로 들어간다', () => t.text('.dd-outline-header nav [aria-current]'), (s) => s === '호텔');
      },
    },
    {
      title: '메뉴에서 종류를 바꾼다',
      steps: '「메모」의 메뉴에서 종류 바꾸기 → 제목 1, 다시 구분선을 고른다.',
      async run(t) {
        await menu(t, '메모', '종류 바꾸기', '제목 1');
        await t.expect('제목이 된다', () => nodeOf(t, '메모')?.nodeType, (v) => v === 'h1');
        await menu(t, '메모', '종류 바꾸기', '구분선');
        await t.expect('선만 보인다', () => t.all(`${row('메모')} hr`).length, (n) => n === 1);
        await t.expect('글자는 파일에 남아 있다', () => nodeOf(t, '메모')?.text, (s) => s === '메모');
      },
    },
  ],
});
