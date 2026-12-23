import { b, featurePage, menu, nodeOf, outlineOf, row, shape } from '../outlineDemo';

const visible = '.dd-outline-text';

export default featurePage({
  order: 2,
  title: '접기와 안으로 들어가기',
  does: '하위를 접어 숨기고, 불릿 하나를 한 쪽처럼 펼쳐 그 안만 봅니다.',
  cannot: '몇 단계까지만 펼치기, 걸러 보기, 정렬은 아직 없습니다. 옮긴 뒤에 넣을 기능입니다.',
  ours: 'store.toggleFold · setFoldDeep · setZoom',
  original: 'Gaeddong Outliner의 OutlineBreadcrumb, OutlineBulletControls',
  document: () => outlineOf('집 정리', b('부엌', [b('찬장', [b('접시'), b('컵')]), b('냉장고')]), b('거실', [b('책장')], { isFolded: true })),
  checks: [
    {
      title: '접고 편다',
      steps: '「부엌」을 접고, 접혀 있던 「거실」을 편다.',
      async run(t) {
        await t.click('접기 (두 번 누르면 하위 모두)', { within: row('부엌') });
        await t.expect('하위가 숨는다', () => t.text(visible), (s) => s === '부엌 | 거실');
        await t.click('펼치기 (두 번 누르면 하위 모두)', { within: row('거실') });
        await t.expect('하위가 보인다', () => t.text(visible), (s) => s === '부엌 | 거실 | 책장');
        await t.expect('접은 모양은 파일에 남는다', () => nodeOf(t, '부엌')?.isFolded, (v) => v === true);
        await t.expect('접기는 되돌리기에 쌓이지 않는다', () => t.demo.store.getState().canUndo(), (v) => !v);
      },
    },
    {
      title: '하위까지 한꺼번에 접고 편다',
      steps: '「부엌」의 메뉴에서 모두 접었다가 모두 편다.',
      async run(t) {
        await menu(t, '부엌', '하위 모두 접기');
        await t.expect('안쪽까지 접힌다', () => [nodeOf(t, '부엌')?.isFolded, nodeOf(t, '찬장')?.isFolded], (v) => v.every(Boolean));
        await menu(t, '부엌', '하위 모두 펼치기');
        await t.expect('안쪽까지 펼쳐진다', () => t.text(visible), (s) => s === '부엌 | 찬장 | 접시 | 컵 | 냉장고 | 거실');
      },
    },
    {
      title: '불릿 안으로 들어갔다 나온다',
      steps: '「찬장」의 점을 누르고, 위의 경로에서 「부엌」, 「처음」을 차례로 누른다.',
      async run(t) {
        const inside = { within: row('찬장') };
        await t.click('안으로 들어가기. 끌면 이동, Alt를 누른 채 놓으면 복제', inside);
        await t.expect('그 안만 보인다', () => t.text(visible), (s) => s === '접시 | 컵');
        await t.expect('경로가 보인다', () => t.text('.dd-outline-header nav button'), (s) => s === '처음 | 부엌 | 찬장');
        await t.click('부엌', { within: '.dd-outline-header' });
        await t.expect('한 단계 위로 나온다', () => t.text(visible), (s) => s === '찬장 | 접시 | 컵 | 냉장고');
        await t.click('처음');
        await t.expect('전체가 보인다', () => t.text(visible), (s) => s.startsWith('부엌 | 찬장'));
      },
    },
    {
      title: '들어간 곳에서 더하면 그 안에 들어간다',
      steps: '「냉장고」 안으로 들어가 아래의 새 불릿 추가를 누르고 쓴다.',
      async run(t) {
        await t.click('안으로 들어가기. 끌면 이동, Alt를 누른 채 놓으면 복제', { within: row('냉장고') });
        await t.expect('비어 있다고 알린다', () => t.text('.dd-outline-empty'), (s) => s === '아웃라인이 비어 있습니다');
        await t.click('새 불릿 추가');
        await t.type('김치');
        await t.expect('「냉장고」의 하위로 저장된다', () => shape(t), (s) => s === '부엌(찬장(접시 컵) 냉장고(김치)) 거실(책장)');
      },
    },
    {
      title: '보고 있던 불릿이 사라져도 막히지 않는다',
      steps: '「찬장」 안으로 들어간 뒤, 밖에서 「찬장」이 지워진 파일이 들어온다.',
      async run(t) {
        await t.click('안으로 들어가기. 끌면 이동, Alt를 누른 채 놓으면 복제', { within: row('찬장') });
        await t.code('「찬장」이 없는 내용으로 바꾸기', () => t.demo.model.replace({ ...t.demo.model.getDocument(), rootNodes: [b('베란다')] }));
        await t.expect('전체 보기로 돌아온다', () => t.text(visible), (s) => s === '베란다');
      },
    },
  ],
});
