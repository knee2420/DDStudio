import type { Anchor } from 'contracts';
import './comments.css';
import { mapObservable } from '../../../../base/common/observable';
import { registerDocumentLayer } from '../../../../editor/browser/documentLayers';
import { MenuId, registerAction } from '../../../../platform/actions/common/actions';
import type { ServicesAccessor } from '../../../../platform/instantiation/common/instantiation';
import { AppError } from '../../../../platform/ipc/common/appError';
import { ILayoutService } from '../../../../workbench/browser/layout';
import { registerExportExtra } from '../../../../workbench/contrib/export/common/export';
import { registerView } from '../../../../workbench/common/views';
import { IEditorService } from '../../../../workbench/services/editor/common/editorService';
import { IMaterialService } from '../../../services/materials/common/materials';
import { IWritingSessions } from '../../inlineWriting/common/writingSessions';
import { AddComment, COMMENTS_VIEW, ContinueHere, ShowComments } from '../common/comments';
import { CommentLayer, CommentScrollMap } from './commentLayer';
import { ICommentsService } from '../common/commentsService';
import './commentsService';
import './sourceComments';
import { CommentsView } from './commentsView';
import { focusedThread } from './focusedThread';

registerView({ id: COMMENTS_VIEW, title: '댓글', icon: 'comment', location: 'right', order: 2, component: CommentsView, count: (accessor) => mapObservable(accessor.get(ICommentsService).threads, (threads) => threads.filter((thread) => thread.resolvedAt === null).length) });
registerDocumentLayer({ id: 'comments', place: 'over', order: 4, component: CommentLayer });
registerDocumentLayer({ id: 'commentMap', place: 'edge', order: 3, component: CommentScrollMap });

const startDraft = (accessor: ServicesAccessor, at: { anchor: Anchor; quote: string } | void) => {
  const view = accessor.get(IEditorService).activeView.get();
  if (!view || !/\.(md|outline)$/i.test(view.uri)) throw new AppError('invalid', '문서를 열고 하세요');
  accessor.get(ICommentsService).startDraft(view, at ?? undefined);
};
registerAction(AddComment, { title: '댓글', feature: 'comments', icon: 'comment', when: 'documentOpen', keybinding: 'Ctrl+Shift+M', menus: [{ id: MenuId.DocumentSelection, order: 2 }, { id: MenuId.DocumentMore, group: '2_agent', order: 3 }] }, (accessor, input) => startDraft(accessor, input));
registerAction(ShowComments, { title: '댓글 모아 보기', icon: 'comment', when: 'workspaceOpen', menus: [{ id: MenuId.AppView, group: '2_views', order: 8 }] }, (accessor, input) => {
  focusedThread.set(input?.threadId ?? null);
  // 같은 것이 두 곳에 뜨지 않게
  accessor.get(ICommentsService).setActive(null);
  accessor.get(ILayoutService).showView(COMMENTS_VIEW);
});
registerAction(ContinueHere, { title: '적은 말로 이어 쓰기', feature: 'ai.inline', palette: false }, async (accessor, { uri, anchor, text, attached }) => {
  const view = accessor.get(IEditorService).activeView.get();
  const session = view && accessor.get(IWritingSessions).of(view);
  if (!session || view.uri !== uri) throw new AppError('invalid', 'Markdown 문서에서만 할 수 있습니다');
  const read = await Promise.all(attached.map((material) => accessor.get(IMaterialService).read(material, 3000)));
  accessor.get(ICommentsService).cancelDraft();
  if (anchor) view.caretAfter(anchor);
  await session.suggest(text || undefined, read.length > 0 ? read.map((each) => ({ title: each.material.title, text: each.text })) : undefined);
});

/** 마무리하지 않은 토론만, 글 끝에 모아 적는다 */
registerExportExtra({
  id: 'comments',
  label: '댓글',
  initial: false,
  apply(accessor, uri, markdown) {
    const threads = accessor.get(ICommentsService).threads.get().filter((thread) => thread.uri === uri && thread.resolvedAt === null);
    if (threads.length === 0) return markdown;
    const line = (text: string) => text.replace(/\s+/g, ' ').trim();
    const written = threads.map(({ quote, comments }) => [`> ${line(quote) || '문서 전체'}`, '', ...comments.map(({ author, text }) => `- **${author.name}**: ${line(text)}`)].join('\n'));
    return `${markdown.trimEnd()}\n\n## 댓글\n\n${written.join('\n\n')}\n`;
  },
});
