import type { Uri } from 'contracts';
import { combineObservables, type IObservable } from '../../../../base/common/observable';
import { Disposable } from '../../../../base/common/lifecycle';
import { registerDocumentLayer } from '../../../../editor/browser/documentLayers';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import type { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { AppError } from '../../../../platform/ipc/common/appError';
import { registerView } from '../../../common/views';
import { IDecorationsService, type FileDecorations } from '../../../services/decorations/common/decorations';
import { IEditorService } from '../../../services/editor/common/editorService';
import { IPendingFilesService, urisOf } from '../../pendingFiles/common/pendingFiles';
import { GoToNextEdit, GoToPreviousEdit, IncludeSkipped, IReviewService, KeepEdits, RestoreEdits, RevertEdits, REVIEW_VIEW } from '../common/review';
import { ChangeBar } from './changeBar';
import { ChangeList } from './changeList';
import { HunkLayer, HunkScrollMap } from './hunkLayer';
import './reviewService';

registerDocumentLayer({ id: 'changeBar', place: 'top', order: 1, component: ChangeBar });
registerDocumentLayer({ id: 'hunks', place: 'over', component: HunkLayer });
registerDocumentLayer({ id: 'hunkMap', place: 'edge', component: HunkScrollMap });

/** 파일 목록에 승인을 기다리는 문서와 파일 변경을 표시한다. 버전의 표시보다 앞선다 */
class ReviewDecorations extends Disposable {
  constructor(reviews: IReviewService, pendingFiles: IPendingFilesService, decorations: IDecorationsService) {
    super();
    const marks = combineObservables([reviews.counts, pendingFiles.items], (counts, items): FileDecorations => {
      const map = new Map<Uri, { tone: 'info'; label: string; badge: string }>();
      for (const [uri, count] of counts) {
        if (count > 0) map.set(uri, { tone: 'info', label: `승인 대기 ${count}곳`, badge: String(count) });
      }
      for (const uri of items.flatMap(urisOf)) if (!map.has(uri)) map.set(uri, { tone: 'info', label: '승인 대기', badge: '1' });
      return map;
    });
    this.register(decorations.addProvider(marks, 5));
  }
}
windowContributions.register('reviewDecorations', ReviewDecorations, [IReviewService, IPendingFilesService, IDecorationsService]);

const totals = new WeakMap<IReviewService, IObservable<number>>();
registerView({
  id: REVIEW_VIEW,
  title: '승인',
  icon: 'review',
  location: 'right',
  order: 2,
  component: ChangeList,
  count: (accessor) => {
    const reviews = accessor.get(IReviewService);
    const pendingFiles = accessor.get(IPendingFilesService);
    const total =
      totals.get(reviews) ??
      combineObservables([reviews.counts, pendingFiles.items], (counts, items) => [...counts.values()].reduce((sum, count) => sum + count, 0) + items.length);
    totals.set(reviews, total);
    return total;
  },
});

const menu = (order: number) => [{ id: MenuId.AppEdit, group: '3_review', order, when: 'documentOpen' }];
registerAction(KeepEdits, { title: '고친 곳 승인', menus: menu(1) }, async (accessor, input) => ({ left: await accessor.get(IReviewService).keep(input ?? {}) }));
registerAction(RevertEdits, { title: '고친 곳 거절', menus: menu(2) }, async (accessor, input) => ({ left: await accessor.get(IReviewService).revert(input ?? {}) }));
registerAction(RestoreEdits, { title: '승인·거절 되살리기', when: 'documentOpen', keybinding: 'Ctrl+Alt+Z', menus: menu(3) }, async (accessor, input) => ({ left: await accessor.get(IReviewService).restore(input?.uri ?? activeUri(accessor)) }));
registerAction(IncludeSkipped, { title: '건너뛴 곳도 바꾸기', palette: false }, async (accessor, { uri, hitIds }) => ({ hunks: await accessor.get(IReviewService).includeSkipped(uri, hitIds) }));

registerAction(GoToNextEdit, { title: '다음 고친 곳', when: 'documentOpen', keybinding: 'Alt+F5', menus: menu(4) }, (accessor) => step(accessor, 1));
registerAction(GoToPreviousEdit, { title: '이전 고친 곳', when: 'documentOpen', keybinding: 'Shift+Alt+F5', menus: menu(5) }, (accessor) => step(accessor, -1));

function activeUri(accessor: ServicesAccessor): Uri {
  const uri = accessor.get(IEditorService).active.get()?.uri;
  if (!uri) throw new AppError('not_found', '열린 문서가 없습니다');
  return uri;
}
/** 끝에서 더 가면 처음으로 */
function step(accessor: ServicesAccessor, by: 1 | -1): void {
  const reviews = accessor.get(IReviewService);
  const uri = activeUri(accessor);
  const hunks = reviews.reviewOf(uri).get()?.hunks ?? [];
  if (hunks.length === 0) return;
  const active = reviews.active.get();
  const at = active?.uri === uri ? hunks.findIndex((hunk) => hunk.hunkId === active.hunkId) : -1;
  const next = hunks[at < 0 ? (by > 0 ? 0 : hunks.length - 1) : (at + by + hunks.length) % hunks.length]!;
  reviews.setActive({ uri, hunkId: next.hunkId });
  if (next.target.anchor) accessor.get(IEditorService).activeView.get()?.reveal(next.target.anchor);
}
