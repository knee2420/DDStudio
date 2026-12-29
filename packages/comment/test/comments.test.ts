import { CommentThread, type CommentMaterial } from 'contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { adoptedOf, completeMention, createComments, findMentions, isWriting, matchMentions, mentionQuery, sortThreads } from '../src/index';

let clock = 0;
let ids = 0;
beforeEach(() => void (clock = ids = 0));
const comments = createComments({ createId: () => `id${(ids += 1)}`, now: () => (clock += 1), me: '나' });
const open = (text = '근거가 있나요?') => comments.openThread({ uri: '글.md', anchor: { kind: 'quote', exact: '매출', prefix: '', suffix: '' }, quote: '매출', text });
const paper: CommentMaterial = { title: '논문.pdf', quote: '늘었다', detail: '3쪽', uri: '논문.pdf', sourceId: null, url: null, anchor: null };

describe('묶음', () => {
  it('저장할 모양에 맞는다', () => {
    const thread = open();
    expect(CommentThread.parse(thread)).toEqual(thread);
  });
  it('빈 댓글은 받지 않는다', () => {
    expect(() => open('  ')).toThrow('빈 댓글');
  });
  it('답을 달면 마무리한 것도 다시 열린다', () => {
    const done = comments.setResolved(open(), true);
    expect(done.resolvedAt).not.toBeNull();
    expect(comments.reply(done, { text: '하나 더', attached: [paper] })).toMatchObject({ resolvedAt: null, comments: [{}, { text: '하나 더', attached: [paper] }] });
  });
  it('첫 댓글을 지우면 묶음이 사라지고, 답을 지우면 남는다', () => {
    const thread = comments.reply(open(), { text: '답' });
    expect(comments.removeComment(thread, thread.comments[1]!.commentId)?.comments).toHaveLength(1);
    expect(comments.removeComment(thread, thread.comments[0]!.commentId)).toBeNull();
  });
  it('내 것만 고칠 수 있다', () => {
    const { thread, id } = comments.startAnswer(open(), { name: '리서치 매니저', role: 'research', taskId: 't' });
    expect(comments.editComment(thread, thread.comments[0]!.commentId, '고침').comments[0]).toMatchObject({ text: '고침', editedAt: expect.any(Number) });
    expect(() => comments.editComment(thread, id, '고침')).toThrow('고칠 수 없습니다');
  });
  it('표시는 누를 때마다 켜지고 꺼진다. 받은 값은 그대로다', () => {
    const thread = open();
    const id = thread.comments[0]!.commentId;
    const on = comments.toggleReaction(thread, id, '👍');
    expect(on.comments[0]!.reactions).toEqual(['👍']);
    expect(comments.toggleReaction(on, id, '👍').comments[0]!.reactions).toEqual([]);
    expect(thread.comments[0]!.reactions).toEqual([]);
  });
});

describe('에이전트의 답', () => {
  const ask = () => comments.startAnswer(open(), { name: '리서치 매니저', role: 'research', taskId: 't' });
  it('쓰는 중이다가 근거와 초안이 붙는다', () => {
    const { thread, id } = ask();
    expect(isWriting(thread)).toBe(true);
    const done = comments.finishAnswer(thread, id, { text: '찾았습니다', draft: '매출은 늘었다.', evidence: [paper] });
    expect(done.comments[1]).toMatchObject({ state: 'done', evidence: [paper], draft: { text: '매출은 늘었다.', state: 'waiting' } });
  });
  it('앱이 꺼졌던 답은 끊긴 것이 된다', () => {
    const { thread } = ask();
    expect(comments.cutAnswers(thread).comments[1]).toMatchObject({ state: 'failed', problem: '앱이 꺼져 끊겼습니다' });
    const quiet = open();
    expect(comments.cutAnswers(quiet)).toBe(quiet);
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
});

it('본문의 차례로 세우고, 자리를 잃은 것은 뒤에 둔다', () => {
  const [a, b, c] = [open('가'), open('나'), open('다')];
  const places = new Map([[a!.threadId, null], [b!.threadId, 9], [c!.threadId, 2]]);
  expect(sortThreads([a!, b!, c!], ({ threadId }) => places.get(threadId)!).map((thread) => thread.comments[0]!.text)).toEqual(['다', '나', '가']);
});

describe('부르기', () => {
  const known = [{ id: 'research', name: '리서치 매니저', aliases: ['리서치'] }, { id: 'resource', name: '리소스 매니저' }];
  it('빈칸이 든 이름과 줄인 이름을 알아보고, 메일은 넘긴다', () => {
    const text = '@리서치 매니저 찾아줘. a@리서치 @리서치야';
    expect(findMentions(text, known).map(({ who, start, end }) => [who.id, text.slice(start, end), start])).toEqual([['research', '@리서치 매니저', 0], ['research', '@리서치', text.lastIndexOf('@')]]);
  });
  it('치고 있는 말에 맞는 이름을 고르면 채운다', () => {
    const text = '이거 @리소 봐';
    expect(mentionQuery(text, 6)).toEqual({ query: '리소', start: 3 });
    expect(matchMentions('리소', known).map(({ id }) => id)).toEqual(['resource']);
    expect(completeMention(text, 6, '리소스 매니저')).toEqual({ text: '이거 @리소스 매니저 봐', cursor: 12 });
    expect(mentionQuery('메일 a@b', 6)).toBeNull();
  });
});
