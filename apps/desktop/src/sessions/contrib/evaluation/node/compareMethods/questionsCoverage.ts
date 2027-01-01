import type { CompareItem } from 'contracts';
import { MarkSetId } from 'contracts';
import { AppError } from '../../../../../platform/ipc/common/appError';
import { IMarkHostService } from '../../../../../workbench/contrib/marks/common/markHost';
import { requireSources } from '../../../../../workbench/contrib/sources/common/agent/sourceAccess';
import { registerCompareMethod } from '../../common/compareMethod';

registerCompareMethod({
  id: 'questions.coverage',
  title: '질문마다 자료마다 답이 있는지 세기',
  needs: ['자료', '이름표로 나눈 마킹 벌'],
  counts: ['질문', '자료', '채움', '빈칸'],
  show: 'matrix',
  refs: { kinds: ['source'], optional: true },
  options: { markSetId: MarkSetId },
  async run(accessor, { refs, options }, call) {
    const marks = accessor.get(IMarkHostService);
    const set = await marks.getSet(options.markSetId);
    const sources = await requireSources(accessor, call, refs.length > 0 ? refs.map((ref) => ref.id) : set.sourceIds);
    if (sources.length === 0) throw new AppError('invalid', '견줄 자료가 없습니다');
    const all = await marks.marksOf({ markSetId: set.markSetId });
    const items = set.labels.flatMap((label) =>
      sources.map(({ info }): CompareItem => {
        const own = all.filter((mark) => mark.labelId === label.id && mark.sourceId === info.sourceId);
        const [first] = own;
        return {
          label: `${label.name} · ${info.title}`,
          refs: [{ kind: 'source', id: info.sourceId }, ...own.slice(0, 5).map((mark) => ({ kind: 'mark' as const, id: mark.markId }))],
          target: first ? { uri: info.uri, sourceId: info.sourceId, snapshotId: null, anchor: first.anchor, label: info.title } : null,
          ok: own.length > 0,
          note: own.length > 0 ? `${own.length}곳` : '짚은 곳이 없음',
        };
      }),
    );
    const filled = items.filter((item) => item.ok).length;
    return { counts: { 질문: set.labels.length, 자료: sources.length, 채움: filled, 빈칸: items.length - filled }, items };
  },
});
