import type { SourceId, Uri } from 'contracts';
import { Badge } from 'design-kit/core/display/badge';
import { Button } from 'design-kit/core/inputs/button';
import { Toolbar } from 'design-kit/core/layout/toolbar';
import { useObservable } from '../../../../base/browser/useObservable';
import { Disposable } from '../../../../base/common/lifecycle';
import { mapObservable } from '../../../../base/common/observable';
import type { IDocumentView } from '../../../../editor/common/documentView';
import { BlockedError, IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { windowContributions } from '../../../../platform/instantiation/common/contributions';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { Icon } from '../../../../workbench/browser/icons';
import { PlanLock } from '../../../../workbench/browser/menuItems';
import { ISourceViewModels, type SourceMark } from '../../../../workbench/services/editor/browser/sourceViewModel';
import { ICommentsService } from '../common/commentsService';
import { NewThread, ThreadPopup } from './commentLayer';

/** 원문(PDF, 그림) 위의 댓글. 자리는 쪽과 네모로 적는다. 묶음은 파일에 딸리므로 폴더 밖의 자료에는 달지 않는다 */
function SourceComments({ uri, view }: { uri: Uri | null; sourceId: SourceId | null; view: IDocumentView | null }) {
  const comments = useService(ICommentsService);
  const entitlements = useService(IEntitlementService);
  useObservable(entitlements.state);
  const draft = useObservable(comments.draft);
  const active = useObservable(comments.active);
  const threads = useObservable(comments.threads).filter((thread) => thread.uri === uri && thread.resolvedAt === null);
  if (uri === null) return null;
  const add = () => {
    try {
      entitlements.require('comments');
      if (view) comments.startDraft(view);
    } catch (error) {
      if (!(error instanceof BlockedError)) throw error;
    }
  };
  const shown = threads.find(({ threadId }) => threadId === active);
  const own = draft?.uri === uri ? draft : null;
  return (
    <div className="app-source-comments">
      <Toolbar variant="bar" aria-label="원문의 댓글">
        <Toolbar.Item render={<Button size="xs" variant="ghost" title="고른 글에 댓글 달기. 고른 것이 없으면 자료 전체에" disabled={!view} onClick={add} />}><Icon name="comment" size={12} /> 댓글{threads.length > 0 && <Badge variant="accent">{threads.length}</Badge>}{!entitlements.has('comments') && <PlanLock />}</Toolbar.Item>
      </Toolbar>
      {(own || shown) && (
        <div className="app-popover" role="dialog" aria-label={own ? '새 댓글' : '댓글'} onKeyDown={(event) => { if (event.key === 'Escape') { if (own) comments.cancelDraft(); else comments.setActive(null); } }}>
          {own ? <NewThread draft={own} /> : <ThreadPopup thread={shown!} />}
        </div>
      )}
    </div>
  );
}

const NONE: readonly SourceMark[] = [];
class SourceCommentLayer extends Disposable {
  constructor(views: ISourceViewModels, comments: ICommentsService) {
    super();
    views.addLayer({
      marksOf: (uri) =>
        mapObservable(comments.threads, (threads) => {
          const own = threads.filter((thread) => uri !== null && thread.uri === uri && thread.resolvedAt === null);
          return own.length === 0 ? NONE : own.flatMap(({ threadId, anchor, comments: said }): SourceMark[] => (anchor?.kind === 'page' ? [{ id: threadId, anchor, tone: 'warning', shape: 'highlight', label: `댓글: ${said[0]?.text ?? ''}` }] : []));
        }),
      active: comments.active,
      onClick: (id) => comments.setActive(comments.active.get() === id ? null : id),
      toolbar: SourceComments,
    });
  }
}
windowContributions.register('sourceComments', SourceCommentLayer, [ISourceViewModels, ICommentsService]);
