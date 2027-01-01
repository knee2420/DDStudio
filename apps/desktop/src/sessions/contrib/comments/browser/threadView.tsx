import type { Comment, CommentMaterial, CommentThread } from 'contracts';
import { Spinner } from 'design-kit/core/display/spinner';
import { Button, IconButton } from 'design-kit/core/inputs/button';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { useEffect, useMemo, useRef, useState } from 'react';
import { findMentions } from 'comment';
import { Avatar as KitAvatar } from 'design-kit/core/display/avatar';
import { compareWords } from 'version-control';
import { useObservable } from '../../../../base/browser/useObservable';
import { agoText } from '../../../../base/common/dates';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { INotificationService } from '../../../../platform/notification/common/notification';
import { Icon } from '../../../../workbench/browser/icons';
import { ILibraryService } from '../../../../workbench/contrib/library/common/library';
import { IEditorService, OpenDocument } from '../../../../workbench/services/editor/common/editorService';
import { MANAGERS } from '../common/managers';
import { ICommentsService } from '../common/commentsService';
import { Composer } from './composer';

export const roleOf = ({ author }: Comment): string => author.role ?? 'me';
export function Avatar({ role }: { role: string }) {
  const name = MANAGERS.find(({ id }) => id === role)?.name;
  return <KitAvatar size="sm" className="app-comment-avatar" data-role={role} title={name ?? '나'}><KitAvatar.Fallback>{name ? name.slice(0, 2) : '나'}</KitAvatar.Fallback></KitAvatar>;
}

/** 묶음 하나. 팝오버와 오른쪽 칸이 함께 쓴다 */
export function ThreadView({ thread, autoFocus = false }: { thread: CommentThread; autoFocus?: boolean }) {
  const comments = useService(ICommentsService);
  const progress = useObservable(comments.progress).get(thread.threadId);
  const list = useRef<HTMLOListElement>(null);
  // 새 답이 오면 맨 아래로
  useEffect(() => void (list.current && (list.current.scrollTop = list.current.scrollHeight)), [thread.comments.length, progress?.text]);
  return (
    <div className="app-thread" data-resolved={thread.resolvedAt !== null || undefined}>
      <ol ref={list} aria-label="댓글">
        {thread.comments.map((comment) => (
          <li key={comment.commentId}>
            <Avatar role={roleOf(comment)} />
            <div>
              <header><strong>{comment.author.name}</strong> <time>{agoText(comment.createdAt)}</time>{comment.editedAt !== null && <small>고침</small>}<CommentTools thread={thread} comment={comment} /></header>
              <CommentBody thread={thread} comment={comment} />
              {comment.state === 'writing' && (
                <p className="app-comment-working" role="status">
                  <Spinner size="sm" label="답을 쓰는 중" /> {progress?.text ?? '준비하는 중'}
                  <Button size="xs" variant="outline" onClick={() => comments.stop(thread.threadId)}><Icon name="stop" size={9} /> 중지</Button>
                  {progress && progress.materials.length > 0 && <small>{progress.materials.map((material) => material.title).join(' · ')}</small>}
                </p>
              )}
              {comment.state === 'failed' && <p className="app-comment-failed" role="alert">{comment.problem}</p>}
            </div>
          </li>
        ))}
      </ol>
      <Composer key={thread.threadId} label="답글" submitLabel="보내기" autoFocus={autoFocus} onSubmit={(written) => comments.reply(thread.threadId, written)} />
    </div>
  );
}

function CommentTools({ thread, comment }: { thread: CommentThread; comment: Comment }) {
  const comments = useService(ICommentsService);
  const notifications = useService(INotificationService);
  if (comment.state === 'writing') return null;
  const isLiked = comment.reactions.includes('👍');
  const run = (work: Promise<void>) => void work.catch((error: unknown) => notifications.error(error));
  return (
    <span className="app-comment-tools">
      <IconButton size="xs" label="좋아요" aria-pressed={isLiked} onClick={() => run(comments.change(thread.threadId, (now, rules) => rules.toggleReaction(now, comment.commentId, '👍')))}><Icon name="thumbs-up" size={11} /></IconButton>
      <IconButton size="xs" label="댓글 지우기" onClick={() => run(comments.change(thread.threadId, (now, rules) => rules.removeComment(now, comment.commentId)))}><Icon name="trash" size={11} /></IconButton>
    </span>
  );
}

function CommentBody({ thread, comment }: { thread: CommentThread; comment: Comment }) {
  const comments = useService(ICommentsService);
  const notifications = useService(INotificationService);
  const { text, attached, evidence, draft, commentId } = comment;
  const run = (work: Promise<void>) => void work.catch((error: unknown) => notifications.error(error));
  return (
    <>
      {text !== '' && <p className="app-comment-text"><WithMentions text={text} /></p>}
      {attached.map((material, index) => <span key={index} className="app-comment-attached"><Icon name="file" size={11} /> {material.title}</span>)}
      {draft && draft.state !== 'discarded' && (
        <div className="app-comment-draft" data-state={draft.state}>
          <Draft before={draft.replaced ?? thread.quote} after={draft.text} />
          <footer>
            {draft.state === 'adopted' ? (
              <Button size="xs" variant="outline" onClick={() => run(comments.withdraw(thread.threadId, commentId))}><Icon name="check" size={11} /> 채택됨 · 되돌리기</Button>
            ) : (
              <>
                <Button size="xs" variant="primary" aria-label="초안 채택" title="본문에 넣기" onClick={() => run(comments.adopt(thread.threadId, commentId))}><Icon name="check" size={11} /> 채택</Button>
                <IconButton size="xs" label="초안 버리기" title="쓰지 않기" onClick={() => run(comments.change(thread.threadId, (now, rules) => rules.withdrawDraft(now, commentId, true)))}><Icon name="close" size={11} /></IconButton>
              </>
            )}
          </footer>
        </div>
      )}
      {evidence.map((material, index) => <EvidenceCard key={index} material={material} thread={thread} />)}
    </>
  );
}

function WithMentions({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let from = 0;
  for (const { start, end } of findMentions(text, MANAGERS)) {
    parts.push(text.slice(from, start), <mark key={start}>{text.slice(start, end)}</mark>);
    from = end;
  }
  return [...parts, text.slice(from)];
}
/** 지금 글과 견준다 */
function Draft({ before, after }: { before: string; after: string }) {
  const spans = useMemo(() => compareWords(before, after), [before, after]);
  return <p>{spans.map(({ kind, text }, index) => (kind === 'removed' ? <del key={index}>{text}</del> : kind === 'added' ? <ins key={index}>{text}</ins> : <span key={index}>{text}</span>))}</p>;
}

/** 답의 근거 하나. 누르면 원문의 그 자리로 간다 */
function EvidenceCard({ material, thread }: { material: CommentMaterial; thread: CommentThread }) {
  const commands = useService(ICommandService);
  const editors = useService(IEditorService);
  const notifications = useService(INotificationService);
  const library = useService(ILibraryService);
  const [isOpen, setIsOpen] = useState(false);
  const { title, detail, quote, uri, sourceId, anchor } = material;
  const open = () => void commands.run(OpenDocument, { target: { uri, sourceId, anchor }, beside: true });
  const keep = () =>
    void library.add(thread.uri, { kind: quote ? 'excerpt' : 'file', title, excerpt: quote, fileUri: uri, sourceId, anchor, origin: 'comment' }).then(
      () => notifications.info('서재에 담았습니다', { detail: title }),
      (error: unknown) => notifications.error(error, '서재에 담지 못했습니다'),
    );
  const cite = () => {
    const writing = editors.activeView.get()?.writing.get();
    const name = title.replace(/\.(md|outline)$/i, '');
    if (editors.active.get()?.uri !== thread.uri || !writing?.insert(` [[${name}]]`)) notifications.error(new Error('이 댓글이 달린 문서를 열고 넣을 자리에 커서를 두세요'), '인용을 넣지 못했습니다');
  };
  return (
    <article className="app-comment-evidence" aria-label={`근거: ${title}`}>
      <Pressable variant="text" title="글 옆에서 원문 열기" onClick={open}>{title}</Pressable>
      {detail && <small>{detail}</small>}
      {isOpen && <blockquote>{quote}</blockquote>}
      <footer>
        <Button size="xs" variant="ghost" title="커서 자리에 링크로 넣기" onClick={cite}><Icon name="quote" size={11} /> 인용</Button>
        <Button size="xs" variant="ghost" title="이 문서의 서재에 담아 AI의 근거로 쓰기" onClick={keep}><Icon name="library" size={11} /> 서재에</Button>
        <Button size="xs" variant="ghost" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>세부 정보</Button>
        <Button size="xs" variant="ghost" onClick={open}>원문 열기</Button>
      </footer>
    </article>
  );
}
