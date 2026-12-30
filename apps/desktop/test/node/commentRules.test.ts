import { CommentThread, type CommentMaterial } from 'contracts';
import { expect, it } from 'vitest';
import { createCommentRules } from '../../src/sessions/contrib/comments/common/commentRules';

let ids = 0;
let clock = 0;
const comments = createCommentRules({ createId: () => `id${(ids += 1)}`, now: () => (clock += 1), me: '나' });
const paper: CommentMaterial = { title: '논문.pdf', quote: '늘었다', detail: '3쪽', uri: '논문.pdf', sourceId: null, url: null, anchor: null };
const open = () => comments.openThread({ uri: '글.md', anchor: { kind: 'quote', exact: '매출', prefix: '', suffix: '' }, quote: '매출', text: '근거가 있나요?', attached: [paper] });
const ask = () => comments.startAnswer(open(), { name: '리서치 매니저', role: 'research', taskId: 't' });
const adoptedOf = (thread: CommentThread) => thread.comments.find(({ draft }) => draft?.state === 'adopted') ?? null;

it('댓글과 답이 저장할 모양에 맞는다', () => {
  const { thread, id } = ask();
  expect(CommentThread.parse(thread)).toEqual(thread);
  const done = comments.finishAnswer(thread, id, { text: '찾았습니다', draft: '매출은 늘었다.', evidence: [paper] });
  expect(CommentThread.parse(done)).toEqual(done);
  expect(done.comments[0]).toMatchObject({ attached: [paper] });
  expect(done.comments[1]).toMatchObject({ state: 'done', taskId: 't', evidence: [paper], draft: { text: '매출은 늘었다.', state: 'waiting' } });
});
it('앱이 꺼졌던 답은 끊긴 것이 된다', () => {
  expect(comments.cutAnswers(ask().thread).comments[1]).toMatchObject({ state: 'failed', problem: '앱이 꺼져 끊겼습니다' });
});
it('본문에 들어간 초안은 하나뿐이다', () => {
  let { thread, id: first } = ask();
  thread = comments.finishAnswer(thread, first, { text: '', draft: '하나' });
  const next = comments.startAnswer(thread, { name: '리서치 매니저', role: 'research', taskId: 't2' });
  thread = comments.finishAnswer(next.thread, next.id, { text: '', draft: '둘' });
  thread = comments.adoptDraft(thread, first, '옛 글');
  thread = comments.adoptDraft(thread, next.id, '옛 글');
  expect(adoptedOf(thread)?.draft).toEqual({ text: '둘', state: 'adopted', replaced: '옛 글' });
  expect(thread.comments[1]!.draft?.state).toBe('waiting');
  expect(adoptedOf(comments.withdrawDraft(thread, next.id))).toBeNull();
  expect(() => comments.adoptDraft(thread, thread.comments[0]!.commentId, '')).toThrow('넣을 글이 없는');
});
