import { useMemo } from 'react';
import { createVersionControl, type OutlineBody, type ReviewChange } from 'version-control';
import { ReviewView, useReview, type FormatView } from 'version-control/react';
import { serializeOutline, type OutlineDocument, type OutlineNode } from '../../src/index';
import { OutlineDiffView, type OutlineDiffTone } from '../../src/react';
import { b, featurePage, outlineOf } from '../outlineDemo';

const TONES: Record<ReviewChange['kind'], OutlineDiffTone> = { added: 'added', removed: 'removed', moved: 'moved', modified: 'modified', split: 'modified', merged: 'modified', format: 'modified' };

/** 비교 엔진의 결과를 줄에 넘기는 예. 앱도 이렇게 끼운다 */
function OutlineBodyView({ body }: { body: OutlineBody }) {
  const { review, layout, current, action, actionWidth } = useReview();
  const tones = new Map(review.changes.map(({ id, kind }) => [id, TONES[kind]]));
  const rows = body.rows.map((row) => ({
    ...row,
    tone: row.before === null ? ('added' as const) : row.after === null ? ('removed' as const) : row.change === null ? null : tones.get(row.change)!,
    before: row.before as unknown as OutlineNode | null,
    after: row.after as unknown as OutlineNode | null,
  }));
  return <OutlineDiffView layout={layout} rows={rows} compareText={body.inline} current={current} actionWidth={actionWidth} {...(body.title && { title: body.title })} {...(action && { action })} />;
}
const views = [{ id: 'outline', Body: OutlineBodyView } as FormatView];
const engine = createVersionControl();

const before = () => outlineOf('출시 준비', b('할 일', [b('문구', [], { text: '문구를 **다시** 쓴다' }), b('점검', [], { text: '점검표', nodeType: 'todo' }), b('지울 줄')]), b('나중', [b('옮길 줄')]));
const after = () => outlineOf('출시 준비 → 끝', b('할 일', [b('문구', [], { text: '문구를 **모두** 쓴다' }), b('점검', [], { text: '점검표', nodeType: 'todo', isCompleted: true }), b('새 줄', [], { note: '새로 단 노트' }), b('옮길 줄')]), b('나중'));

function Compare({ now }: { now: OutlineDocument }) {
  const session = useMemo(() => engine.review([{ path: '출시.outline', content: serializeOutline(before()) }], [{ path: '출시.outline', content: serializeOutline(now) }]), [now]);
  return <div className="od-demo"><ReviewView session={session} mode="revert" views={views} onApply={() => undefined} /></div>;
}

const tones = (t: { all: (selector: string) => HTMLElement[] }, change: string) => t.all(`.dd-outline-diff-cell[data-change="node:${change}"]`).map((cell) => cell.dataset.diff).join(' ');

export default featurePage({
  order: 11,
  title: '아웃라인 비교',
  does: '앞뒤가 달라진 아웃라인을 원래 줄의 모양 그대로 나란히 놓거나 하나로 합쳐 보입니다. 굵은 글, 링크, 체크 상자, 노트, 파일이 편집할 때와 같습니다.',
  cannot: '무엇이 달라졌는지는 스스로 찾지 않고 받습니다. 보드로 보는 문서도 불릿으로 견줍니다.',
  ours: 'OutlineDiffView',
  original: '원본에는 없던 기능',
  document: after,
  show: (now) => <Compare now={now} />,
  checks: [
    {
      title: '나란히와 통합',
      steps: '나란히 본 뒤 「통합」을 누른다.',
      async run(t) {
        await t.expect('고친 줄은 왼쪽이 지움, 오른쪽이 더함이다', () => tones(t, '문구'), (value) => value === 'removed added');
        await t.expect('제목은 화살표가 들어 있어도 앞뒤가 그대로다', () => t.all('.dd-outline-diff-title').map((title) => title.textContent).join(' / '), (value) => value === '출시 준비 / 출시 준비 → 끝');
        await t.click('통합');
        await t.expect('글만 고친 줄은 하나에 겹친다', () => tones(t, '문구'), (value) => value === 'modified');
        await t.expect('완료만 바뀐 줄은 두 줄로 보인다', () => tones(t, '점검'), (value) => value === 'removed added');
        await t.expect('옮긴 줄에 원래 자리가 보인다', () => t.text('.dd-outline-diff-moved'), (value) => value.includes('나중'));
      },
    },
  ],
});
