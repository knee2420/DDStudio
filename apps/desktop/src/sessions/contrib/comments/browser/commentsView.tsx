import type { CommentThread } from 'contracts';
import { sortThreads } from 'comment';
import { Button, IconButton } from 'design-kit/core/inputs/button';
import { Input } from 'design-kit/core/inputs/input';
import { Pressable } from 'design-kit/core/inputs/pressable';
import { Tabs } from 'design-kit/core/layout/tabs';
import { Menu } from 'design-kit/core/overlays/menu';
import { useState } from 'react';
import { isMarkdown, isOutline } from '../../../../editor/common/editorRegistry';
import { useObservable } from '../../../../base/browser/useObservable';
import { agoText } from '../../../../base/common/dates';
import { baseName } from '../../../../base/common/path';
import { locate } from '../../../../editor/common/anchors';
import { ICommandService } from '../../../../platform/commands/common/commands';
import { IEntitlementService } from '../../../../platform/entitlement/common/entitlement';
import { useService } from '../../../../platform/instantiation/browser/serviceContext';
import { Icon } from '../../../../workbench/browser/icons';
import { PlanNotice } from '../../../../workbench/browser/planNotice';
import { IEditorService, OpenDocument } from '../../../../workbench/services/editor/common/editorService';
import { useTextModel } from '../../../../workbench/services/textfile/browser/useTextModel';
import { AddComment, ShowComments } from '../common/comments';
import { ThreadActions } from './commentLayer';
import { ICommentsService } from '../common/commentsService';
import { focusedThread } from './focusedThread';
import { Avatar, roleOf, ThreadView } from './threadView';

/** 오른쪽 「댓글」 칸. 모두 훑거나, 하나를 크게 본다 */
export function CommentsView() {
  const comments = useService(ICommentsService);
  const entitlements = useService(IEntitlementService);
  const threads = useObservable(comments.threads);
  useObservable(entitlements.state);
  const focused = useObservable(focusedThread);
  const thread = threads.find(({ threadId }) => threadId === focused);
  // 요금제가 내려가도 있던 댓글은 읽을 수 있다
  if (threads.length === 0 && !entitlements.has('comments')) return <PlanNotice feature="comments" detail="문서의 한 자리에 댓글을 달고, 매니저를 불러 근거와 고칠 글을 받습니다" />;
  return <div className="app-comments">{thread ? <Focused thread={thread} /> : <AllThreads threads={threads} />}</div>;
}

function useGoTo() {
  const commands = useService(ICommandService);
  return ({ uri, anchor }: CommentThread) => commands.run(OpenDocument, { target: { uri, sourceId: null, anchor } });
}

function Focused({ thread }: { thread: CommentThread }) {
  const goTo = useGoTo();
  return (
    <>
      <header className="app-comment-head">
        <Button size="xs" variant="ghost" onClick={() => focusedThread.set(null)}>← 모두 보기</Button>
        <ThreadActions thread={thread} />
      </header>
      <Pressable className="app-comment-quote" title={`${baseName(thread.uri)}의 이 자리로`} onClick={() => goTo(thread)}>{thread.quote || baseName(thread.uri)}</Pressable>
      <ThreadView thread={thread} autoFocus />
    </>
  );
}

function AllThreads({ threads }: { threads: readonly CommentThread[] }) {
  const uri = useObservable(useService(IEditorService).active)?.uri ?? null;
  const commands = useService(ICommandService);
  const [query, setQuery] = useState('');
  const [isOnlyHere, setIsOnlyHere] = useState(false);
  const [showResolved, setShowResolved] = useState(false);
  const [onlyMine, setOnlyMine] = useState(false);
  const [sortBy, setSortBy] = useState<'place' | 'date' | 'replies'>('place');

  const wanted = query.trim().toLowerCase();
  const kept = threads.filter(
    (thread) =>
      (showResolved || thread.resolvedAt === null) &&
      (!onlyMine || thread.comments.some(({ author }) => author.kind === 'person')) &&
      (wanted === '' || [thread.quote, ...thread.comments.flatMap(({ text, author, evidence }) => [text, author.name, ...evidence.map(({ title }) => title)])].join(' ').toLowerCase().includes(wanted)),
  );
  const here = kept.filter((thread) => thread.uri === uri);
  const shown = isOnlyHere ? here : kept;
  const text = useTextModel(uri !== null && (isMarkdown(uri) || isOutline(uri)) ? uri : null)?.text ?? '';
  const sorted =
    sortBy === 'date' ? [...shown].sort((a, b) => b.updatedAt - a.updatedAt)
    : sortBy === 'replies' ? [...shown].sort((a, b) => b.comments.length - a.comments.length)
    : sortThreads(shown, (thread) => (thread.uri === uri && thread.anchor ? (locate(uri, text, thread.anchor)?.start ?? null) : null));
  return (
    <>
      <div className="app-comments-bar">
        <Tabs value={isOnlyHere ? 'here' : 'all'} onValueChange={(range: string) => setIsOnlyHere(range === 'here')}>
          <Tabs.List variant="plain" size="sm" aria-label="댓글의 범위">
            <Tabs.Tab value="all">모든 문서 <small>{kept.length}</small></Tabs.Tab>
            <Tabs.Tab value="here">이 문서 <small>{here.length}</small></Tabs.Tab>
          </Tabs.List>
        </Tabs>
        <Menu.Root>
          <Menu.Trigger render={<Button size="xs" variant="ghost" aria-label="거르고 차례 바꾸기" />}><Icon name="more" size={13} /></Menu.Trigger>
          <Menu.Portal><Menu.Positioner align="end"><Menu.Popup>
            {([['place', '본문의 차례로'], ['date', '최근 것부터'], ['replies', '답이 많은 것부터']] as const).map(([value, label]) => <Menu.Item key={value} onClick={() => setSortBy(value)}>{sortBy === value ? '✓ ' : ''}{label}</Menu.Item>)}
            <Menu.Separator />
            <Menu.Item onClick={() => setShowResolved(!showResolved)}>{showResolved ? '✓ ' : ''}마무리한 것도 보기</Menu.Item>
            <Menu.Item onClick={() => setOnlyMine(!onlyMine)}>{onlyMine ? '✓ ' : ''}내가 쓴 것만</Menu.Item>
          </Menu.Popup></Menu.Positioner></Menu.Portal>
        </Menu.Root>
      </div>
      <Input size="sm" type="search" aria-label="댓글 찾기" placeholder="댓글 찾기" value={query} onChange={(event) => setQuery(event.target.value)} />
      {sorted.length === 0 && (
        <div className="app-empty">
          <p>{threads.length === 0 ? '문서에서 글을 고르고 「댓글」을 누르면 여기에 모입니다' : '맞는 댓글이 없습니다'}</p>
          {isOnlyHere && kept.length > 0 && <Button size="xs" variant="outline" onClick={() => setIsOnlyHere(false)}>모든 문서의 댓글 보기 ({kept.length})</Button>}
          {threads.length === 0 && <Button size="xs" variant="outline" disabled={uri === null} onClick={() => commands.run(AddComment)}>이 문서에 댓글 달기</Button>}
        </div>
      )}
      <ul className="app-comments-list">{sorted.map((thread) => <Row key={thread.threadId} thread={thread} />)}</ul>
    </>
  );
}

function Row({ thread }: { thread: CommentThread }) {
  const comments = useService(ICommentsService);
  const commands = useService(ICommandService);
  const goTo = useGoTo();
  const active = useObservable(comments.active);
  const working = useObservable(comments.progress).get(thread.threadId);
  const first = thread.comments[0];
  const replies = thread.comments.length - 1;
  const open = () => {
    comments.setActive(thread.threadId);
    void goTo(thread);
  };
  return (
    <li data-active={thread.threadId === active || undefined} data-resolved={thread.resolvedAt !== null || undefined}>
      <header>
        {[...new Set(thread.comments.map(roleOf))].map((role) => <Avatar key={role} role={role} />)}
        <small>{baseName(thread.uri)} · {agoText(thread.updatedAt)}</small>
        <IconButton size="xs" label="크게 보기" onClick={() => commands.run(ShowComments, { threadId: thread.threadId })}><Icon name="chevron-right" size={12} /></IconButton>
        <ThreadActions thread={thread} />
      </header>
      <Pressable onClick={open}>
        {thread.quote && <q>{thread.quote}</q>}
        <span>{first?.text}</span>
        {working ? <small role="status">{working.text}</small> : replies > 0 && <small>답 {replies}개</small>}
      </Pressable>
    </li>
  );
}
