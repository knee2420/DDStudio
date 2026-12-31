import './screenMarks.css';
import './screenMarksService';
import type { ScreenMark } from 'contracts';
import { combineObservables } from '../../../../base/common/observable';
import { Disposable } from '../../../../base/common/lifecycle';
import { registerDocumentLayer } from '../../../../editor/browser/documentLayers';
import { registerAction } from '../../../../platform/actions/common/actions';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { registerTaskListPart } from '../../../common/taskLooks';
import { ISourceViewModels, type SourceMark } from '../../../services/editor/browser/sourceViewModel';
import { IEditorService } from '../../../services/editor/common/editorService';
import { AnswerScreenMark, GoToMark, IScreenMarksService, SetScreenMarkJobStatus } from '../common/screenMarks';
import { ScreenMarkBar } from './screenMarkBar';
import { ScreenMarkJobsPart } from './screenMarkHistory';
import { DocumentScreenMarkBar, ScreenMarkLayer, ScreenMarkMap } from './screenMarkLayer';

registerDocumentLayer({ id: 'screenMarkBar', place: 'top', order: 3, component: DocumentScreenMarkBar });
registerDocumentLayer({ id: 'screenMarks', place: 'over', order: 1, component: ScreenMarkLayer });
registerDocumentLayer({ id: 'screenMarkMap', place: 'edge', order: 1, component: ScreenMarkMap });
registerTaskListPart({ id: 'screenMarkJobs', order: 2, component: ScreenMarkJobsPart });

const toSourceMark = ({ markId, target, tone, shape, label, note }: ScreenMark, excluded: ReadonlySet<string>): SourceMark[] =>
  target.anchor ? [{ id: markId, anchor: target.anchor, tone: excluded.has(markId) ? 'muted' : tone, shape: excluded.has(markId) ? 'dim' : shape, label: [label, note].filter(Boolean).join(' · ') }] : [];

/** 원문(PDF, 그림) 위에도 같은 표시를 얹는다 */
class SourceScreenMarks extends Disposable {
  constructor(views: ISourceViewModels, marks: IScreenMarksService) {
    super();
    views.addLayer({
      marksOf: (uri, sourceId) => combineObservables([marks.of(uri, sourceId), marks.excluded], (own, excluded) => own.flatMap((mark) => toSourceMark(mark, excluded))),
      active: marks.active,
      onClick: (id) => marks.setActive(id),
      toolbar: ScreenMarkBar,
    });
  }
}
windowContributions.register('sourceScreenMarks', SourceScreenMarks, [ISourceViewModels, IScreenMarksService]);

registerAction(AnswerScreenMark, { title: '표시에 답하기', palette: false }, (accessor, { markIds, action, text = null }) => accessor.get(IScreenMarksService).answer(markIds, action, text));
registerAction(SetScreenMarkJobStatus, { title: '표시 상태 바꾸기', palette: false }, (accessor, { jobId, status }) => accessor.get(IScreenMarksService).setJobStatus(jobId, status));
registerAction(GoToMark, { title: '에이전트가 짚은 다음 자리로', keybinding: 'Alt+F8' }, async (accessor, input) => {
  const service = accessor.get(IScreenMarksService);
  if (input?.jobId !== undefined) {
    const job = service.jobs.get().find((each) => each.jobId === input.jobId);
    if (!job || job.marks.length === 0) throw new AppError('not_found', '이 작업에 짚은 자리가 없습니다');
    if (job.status !== 'on') await service.setJobStatus(job.jobId, 'on');
    const first = (input.markId ? job.marks.find((each) => each.markId === input.markId) : undefined) ?? job.marks[0]!;
    service.setActive(first.markId);
    await accessor.get(IEditorService).open(first.target);
    return;
  }
  const all = service.all.get();
  if (all.length === 0) throw new AppError('not_found', '지금 짚은 자리가 없습니다');
  const mark = input?.markId ? all.find((each) => each.markId === input.markId) : all[(all.findIndex((each) => each.markId === service.active.get()) + 1) % all.length];
  if (!mark) throw new AppError('not_found', '이미 지워진 표시입니다');
  service.setActive(mark.markId);
  await accessor.get(IEditorService).open(mark.target);
});
