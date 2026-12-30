import type { CommentThread } from 'contracts';
import type { BookPage } from 'dev-book';
import { Button } from 'design-kit/core/inputs/button';
import { useState } from 'react';
import { completeMention, findMentions, matchMentions, mentionQuery } from '../../src/index';
import { adoptedOf, createCommentRules } from '../documentComments';

const MANAGERS = [{ id: 'research', name: '리서치 매니저' }, { id: 'reference', name: '레퍼런스 매니저' }, { id: 'resource', name: '리소스 매니저' }];
const comments = createCommentRules({ createId: () => crypto.randomUUID(), now: Date.now, me: '나' });
const ORIGINAL = '매출이 늘었다.';

/** 문장 하나와 거기에 달린 묶음 하나. 매니저 대신 정해 둔 답을 준다 */
function Playground({ log }: { log: (message: string) => void }) {
  const [sentence, setSentence] = useState(ORIGINAL);
  const [thread, setThread] = useState<CommentThread | null>(null);
  const [text, setText] = useState('');
  const query = mentionQuery(text, text.length);

  const send = () => {
    const next = thread ? comments.reply(thread, { text }) : comments.openThread({ uri: '글.md', anchor: null, quote: sentence, text });
    setText('');
    setThread(next);
    const called = findMentions(text, MANAGERS)[0]?.who;
    if (!called) return;
    log(`${called.name}를 불렀습니다`);
    const { thread: asked, id } = comments.startAnswer(next, { name: called.name, role: called.id, taskId: null });
    setThread(asked);
    setTimeout(() => setThread((now) => now && comments.finishAnswer(now, id, { text: '근거를 찾았습니다', draft: '매출이 12% 늘었다.' })), 200);
  };
  return (
    <div className="db-pane">
      <p data-testid="sentence">{sentence}</p>
      <ol aria-label="댓글">
        {thread?.comments.map(({ commentId, author, text: said, state, draft }) => (
          <li key={commentId}>
            <strong>{author.name}</strong> {state === 'writing' ? '쓰는 중…' : said}
            {draft && <> <q>{draft.text}</q> <Button size="sm" onClick={() => {
              const isIn = draft.state === 'adopted';
              setSentence(isIn ? draft.replaced! : draft.text);
              setThread(isIn ? comments.withdrawDraft(thread, commentId) : comments.adoptDraft(thread, commentId, adoptedOf(thread)?.draft?.replaced ?? sentence));
            }}>{draft.state === 'adopted' ? '채택 취소' : '본문에 채택'}</Button></>}
          </li>
        ))}
      </ol>
      {query && <div className="db-row">{matchMentions(query.query, MANAGERS).map(({ id, name }) => <Button key={id} size="sm" variant="outline" onClick={() => setText(completeMention(text, text.length, name).text)}>@{name}</Button>)}</div>}
      <div className="db-row">
        <input aria-label="댓글 쓰기" value={text} onChange={(event) => setText(event.target.value)} />
        <Button size="sm" variant="primary" disabled={text.trim() === ''} onClick={send}>달기</Button>
        {thread && <Button size="sm" variant="ghost" onClick={() => setThread(comments.setResolved(thread, thread.resolvedAt === null))}>{thread.resolvedAt === null ? '해결' : '다시 열기'}</Button>}
      </div>
    </div>
  );
}

export default {
  group: '써 보기',
  order: 1,
  title: '댓글 묶음',
  badge: 'live',
  exportPath: 'comment',
  description: '댓글을 달고 @로 매니저를 불러, 받은 초안을 본문에 넣고 뺍니다.',
  spec: [
    { name: 'createComments', type: '({ createId, now, me, extra }) => Comments', description: '묶음을 받아 바뀐 묶음을 돌려주는 함수들. 자료와 초안 같은 칸은 앱이 extra로 더한다' },
    { name: 'findMentions', type: '(text, known) => Mention[]', description: '글에서 부른 이름을 찾는다' },
    { name: 'sortThreads', type: '(threads, placeOf) => Thread[]', description: '본문의 차례로 세운다' },
  ],
  render: (log) => <Playground log={log} />,
} satisfies BookPage;
