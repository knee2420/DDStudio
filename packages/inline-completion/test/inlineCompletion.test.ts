import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanCompletion, createInlineCompletion, type CompletionPlace } from '../src/index';

const at = (before: string, after = ''): CompletionPlace => ({ before, after, blockBefore: before.split('\n').at(-1)!, blockAfter: after.split('\n')[0]! });

describe('답 다듬기', () => {
  const clean = (answer: string, before = '', after = '') => cleanCompletion(answer, { blockBefore: before, blockAfter: after });
  it('이미 쓴 글을 되풀이하면 뺀다', () => expect(clean('봄 매출이 조금 늘었다.', '봄 매출이')).toBe(' 조금 늘었다.'));
  it('뒤의 글과 겹치면 뺀다', () => expect(clean(' 조금 늘었고 가을에 줄었다', '봄에', ' 가을에 줄었다')).toBe(' 조금 늘었고'));
  it('코드 울타리와 감싼 따옴표를 뺀다', () => {
    expect(clean('```markdown\n- 하나\n- 둘\n```')).toBe('- 하나\n- 둘');
    expect(clean('"이어질 글"')).toBe('이어질 글');
    expect(clean('"하나"와 "둘"')).toBe('"하나"와 "둘"');
  });
  it('문장 뒤에는 한 칸 띄우고, 빈 줄에서는 띄우지 않는다', () => {
    expect(clean('그래서', '끝났다.')).toBe(' 그래서');
    expect(clean('  그래서', '')).toBe('그래서');
  });
  it('남는 것이 없으면 빈 글', () => expect(clean(' \n')).toBe(''));
});

describe('언제 부탁하나', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const make = (reply: (place: CompletionPlace) => string | Promise<string> = () => ' 이어질 글', auto = () => true) => {
    const request = vi.fn(async (place: CompletionPlace, _options: { signal: AbortSignal; instruction: string | null; previous: string | null }) => reply(place));
    const show = vi.fn<(text: string | null) => void>();
    return { request, show, completion: createInlineCompletion({ request, show, auto, delayMs: 100 }) };
  };

  it('멈춘 뒤 한 번만 부탁한다', async () => {
    const { request, completion } = make();
    for (const text of ['봄', '봄 매', '봄 매출']) completion.moved(at(text));
    expect(completion.getState().status).toBe('waiting');
    await vi.advanceTimersByTimeAsync(100);
    expect(request).toHaveBeenCalledTimes(1);
    expect(completion.getState()).toEqual({ status: 'shown', text: ' 이어질 글' });
  });
  it('밖에서 준 글도 제안이 되고, 이어 치면 남은 글이 보인다', () => {
    const { request, show, completion } = make();
    completion.offer(at('봄.'), '여름이다.');
    expect(completion.getState()).toEqual({ status: 'shown', text: ' 여름이다.' });
    completion.moved(at('봄. 여'));
    expect(show).toHaveBeenLastCalledWith('름이다.');
    expect(request).not.toHaveBeenCalled();
  });
  it('늦게 온 답은 보이지 않고, 앞 부탁에는 그만두라고 알린다', async () => {
    const answers: ((text: string) => void)[] = [];
    const { request, show, completion } = make(() => new Promise((resolve) => answers.push(resolve)));
    void completion.ask(at('하나'));
    completion.moved(at('하나 둘'));
    expect(request.mock.calls[0]![1].signal.aborted).toBe(true);
    answers[0]!(' 늦은 답');
    await vi.advanceTimersByTimeAsync(0);
    expect(show).not.toHaveBeenCalled();
  });
  it('제안과 같은 글을 치면 다시 부탁하지 않는다', async () => {
    const { request, completion } = make();
    await completion.ask(at('봄'));
    completion.moved(at('봄 이어'));
    expect(completion.getState()).toEqual({ status: 'shown', text: '질 글' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('버린 자리에서는 글이 바뀔 때까지 저절로 부탁하지 않는다. 직접 부르면 한다', async () => {
    const { request, completion } = make();
    await completion.ask(at('봄'));
    completion.dismissed();
    completion.moved(at('봄'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(request).toHaveBeenCalledTimes(1);
    await completion.ask(at('봄'));
    expect(request).toHaveBeenCalledTimes(2);
  });
  it('문장 가운데, 빈 문서, 조합 중에는 저절로 부탁하지 않는다', async () => {
    const { request, completion } = make();
    for (const place of [at('봄에', ' 늘었다'), at(''), null]) {
      completion.moved(place);
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(request).not.toHaveBeenCalled();
  });
  it('저절로를 꺼도 직접 부를 수 있다', async () => {
    const { request, completion } = make(undefined, () => false);
    completion.moved(at('봄'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(request).not.toHaveBeenCalled();
    await completion.ask(at('봄'));
    expect(completion.getState().status).toBe('shown');
  });
  it('다듬을 때는 보이던 제안과 고른 말을 함께 준다', async () => {
    const { request, completion } = make();
    await completion.ask(at('봄'));
    await completion.ask(at('봄'), '더 간결하게');
    expect(request.mock.calls[1]![1]).toMatchObject({ instruction: '더 간결하게', previous: ' 이어질 글' });
  });
  it('실패하면 까닭을 남기고 같은 자리에서 되풀이하지 않는다', async () => {
    const { request, completion } = make(() => Promise.reject(new Error('끊김')));
    await completion.ask(at('봄'));
    expect(completion.getState()).toMatchObject({ status: 'failed', error: { message: '끊김' } });
    completion.moved(at('봄'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(request).toHaveBeenCalledTimes(1);
  });
});
