import { describe, expect, it, vi } from 'vitest';
import { createPipeline, DeniedError, HANDLE, tapStream, type Around, type PipelineOptions, type StageTools, type StreamEnd } from '../src/index';

interface Request {
  user?: string;
}
type Options = Partial<PipelineOptions<Request, string>>;
const login = { name: '로그인', run: ({ user }: Request, { deny }: StageTools) => { if (!user) deny({ code: 'login.required', data: { to: '/login' } }); } };
const setup = (options: Options = {}) => {
  const handle = vi.fn((_: Request) => '답');
  return { handle, pipeline: createPipeline<Request, string>({ name: '시험', stages: [login], required: ['로그인'], handle, ...options }) };
};
const me = { user: '나' };

describe('요청과 응답', () => {
  it('단계를 모두 지난 뒤 실제 일을 하고 응답을 돌려준다', async () => {
    const { pipeline } = setup();
    expect(await pipeline.run(me)).toMatchObject({ status: 'done', response: '답', completed: ['로그인'] });
    expect(await pipeline.runOrThrow(me)).toBe('답');
    expect(await pipeline.run(me, { handle: () => '이번만' })).toMatchObject({ response: '이번만' });
  });
  it('감싸는 단계는 응답을 받아 바꾸거나, 그대로 두거나, 대신 돌려줄 수 있다', async () => {
    const seen: unknown[] = [];
    const { pipeline, handle } = setup({
      stages: [login, { name: '바꾸기', wrap: async (_, next) => `[${await next()}]` }, { name: '보기만', wrap: async (_, next) => { seen.push(await next()); } }],
    });
    expect(await pipeline.run(me)).toMatchObject({ response: '[답]' });
    expect(seen).toEqual(['답']);
    pipeline.use({ name: '저장해 둔 답', after: '로그인', wrap: () => '저장한 답' });
    expect(await pipeline.run(me)).toMatchObject({ status: 'done', response: '저장한 답' });
    expect(handle).toHaveBeenCalledOnce();
  });
  it('실제 일이 실패하면 거기부터 다시 할 수 있다', async () => {
    const work = vi.fn(() => '답').mockImplementationOnce(() => { throw new Error('끊김'); });
    const extra = vi.fn();
    const { pipeline } = setup({ stages: [login, { name: '준비', run: extra }], handle: work });
    expect(await pipeline.run(me)).toMatchObject({ status: 'failed', stage: HANDLE });
    expect(await pipeline.run(me, { from: HANDLE })).toMatchObject({ status: 'done', response: '답', skipped: ['준비'] });
    expect(extra).toHaveBeenCalledOnce();
    expect(() => pipeline.use({ name: HANDLE, run: () => {} })).toThrow(HANDLE);
  });
});

describe('막기', () => {
  it('까닭과 함께 막고, 실제 일은 하지 않는다', async () => {
    const { pipeline, handle } = setup();
    expect(await pipeline.run({})).toMatchObject({ status: 'denied', stage: '로그인', denial: { code: 'login.required', data: { to: '/login' } } });
    await expect(pipeline.runOrThrow({})).rejects.toMatchObject({ name: 'DeniedError', denial: { code: 'login.required' } });
    expect(handle).not.toHaveBeenCalled();
  });
  it('막힌 것은 다시 하지 않고, 누가 삼켜도 막힌 채다', async () => {
    const check = vi.fn((_: Request, { deny }: StageTools) => { try { deny({ code: 'no' }); } catch { /* 삼킴 */ } });
    const { pipeline, handle } = setup({
      required: [],
      stages: [{ name: '삼킴', wrap: (_, next) => next().catch(() => '가짜') }, { name: '검사', run: check, retry: { times: 3 } }],
    });
    expect(await pipeline.run(me)).toMatchObject({ status: 'denied', stage: '검사' });
    expect(check).toHaveBeenCalledOnce();
    expect(handle).not.toHaveBeenCalled();
  });
  it('실제 일도, 응답을 본 감싸는 단계도 막을 수 있다', async () => {
    expect(await setup({ handle: (_, { deny }) => deny({ code: 'server.refused' }) }).pipeline.run(me)).toMatchObject({ status: 'denied', stage: HANDLE });
    const late = setup({ stages: [login, { name: '나가는 검사', wrap: async (_, next, { deny }) => { await next(); deny({ code: 'secret' }); } }] });
    const outcome = await late.pipeline.run(me);
    expect(outcome).toMatchObject({ status: 'denied', stage: '나가는 검사' });
    expect(outcome).not.toHaveProperty('response');
  });
  it('막혀도 감싼 것은 되돌린다', async () => {
    const undo = vi.fn();
    const { pipeline } = setup({ stages: [{ name: '예약', wrap: async (_, next) => { try { return await next(); } catch (error) { undo(); throw error; } } }, login] });
    expect(await pipeline.run({})).toMatchObject({ status: 'denied', stage: '로그인' });
    expect(undo).toHaveBeenCalledOnce();
  });
  it('단계 안에서 돌린 다른 pipeline이 막은 것도 막힌 것이다', async () => {
    const outer = createPipeline<Request>({ name: '바깥', stages: [{ name: '허락받기', run: (request) => setup().pipeline.runOrThrow(request) }] });
    expect(await outer.run({})).toMatchObject({ status: 'denied', stage: '허락받기', denial: { code: 'login.required' } });
  });
  it('지켜보는 쪽에는 실패가 아니라 코드로 알린다', async () => {
    const seen: unknown[] = [];
    const around: Around<Request> = async ({ stage }, next) => { seen.push([stage, await next().catch((error: Error) => error)]); };
    await setup({ around: [around, around] }).pipeline.run({});
    const stopped = { stopped: 'login.required' };
    expect(seen).toEqual([['로그인', stopped], ['로그인', stopped], [null, stopped], [null, stopped]]);
  });
});

describe('꼭 지나야 하는 단계', () => {
  it('없으면 돌지 않고, 조건을 달 수도 없다', async () => {
    const { pipeline, handle } = setup({ stages: [] });
    expect(await pipeline.run(me)).toMatchObject({ status: 'failed', stage: '로그인' });
    expect(handle).not.toHaveBeenCalled();
    expect(() => pipeline.use({ ...login, when: () => false })).toThrow('when');
    const remove = pipeline.use(login);
    expect(pipeline.stages()).toMatchObject([{ name: '로그인', required: true }]);
    expect(await pipeline.run(me)).toMatchObject({ status: 'done' });
    remove();
    expect(await pipeline.run(me)).toMatchObject({ status: 'failed' });
  });
  it('이어서 할 때도 다시 검사한다', async () => {
    const other = vi.fn();
    const { pipeline, handle } = setup({ stages: [login, { name: '준비', run: other }, { name: '연결', run: () => {} }] });
    expect(await pipeline.run({}, { from: '연결' })).toMatchObject({ status: 'denied', stage: '로그인' });
    expect(await pipeline.run(me, { from: '연결' })).toMatchObject({ status: 'done', skipped: ['준비'] });
    expect([other, handle].map((fn) => fn.mock.calls.length)).toEqual([0, 1]);
  });
  it('검사 앞에서 응답을 돌려주거나 검사의 실패를 삼키면 응답을 내보내지 않는다', async () => {
    const early = setup({ stages: [{ name: '가로챔', wrap: () => '가짜' }, login] });
    expect(await early.pipeline.run(me)).toMatchObject({ status: 'failed', stage: '로그인' });
    const error = new Error('판정 고장');
    const swallowed = setup({ stages: [{ name: '삼킴', wrap: (_, next) => next().catch(() => '가짜') }, { name: '로그인', run: () => Promise.reject(error) }] });
    const outcome = await swallowed.pipeline.run(me);
    expect(outcome).toMatchObject({ status: 'failed', stage: '로그인', error });
    expect(outcome).not.toHaveProperty('response');
    expect(swallowed.handle).not.toHaveBeenCalled();
  });
  it('감싸는 단계도 꼭 지나야 하는 것으로 둘 수 있다', async () => {
    const quota = { name: '한도', wrap: (_: Request, next: () => Promise<string | undefined>) => next() };
    expect(await setup({ required: ['한도'], stages: [quota] }).pipeline.run(me)).toMatchObject({ status: 'done' });
    expect(await setup({ required: ['한도'], stages: [{ name: '한도', wrap: () => '지나치기' }] }).pipeline.run(me)).toMatchObject({ status: 'failed', stage: '한도' });
  });
});

describe('조금씩 오는 응답', () => {
  const words = async function* (broken = false) {
    yield '가';
    if (broken) throw new Error('끊김');
    yield '나';
  };
  const read = async (source: AsyncIterable<string>, until?: string) => {
    const got: string[] = [];
    for await (const word of source) {
      got.push(word);
      if (word === until) break;
    }
    return got;
  };
  it('그대로 흘려보내고, 어떻게 끝나든 한 번 알린다', async () => {
    const ends: StreamEnd[] = [];
    const items: string[] = [];
    const tap = (broken?: boolean) => tapStream(words(broken), { onItem: (word) => items.push(word), onEnd: (end) => ends.push(end) });
    expect(await read(tap())).toEqual(['가', '나']);
    await expect(read(tap(true))).rejects.toThrow('끊김');
    expect(await read(tap(), '가')).toEqual(['가']);
    expect(ends).toMatchObject([{ status: 'done' }, { status: 'failed', error: { message: '끊김' } }, { status: 'cancelled' }]);
    expect(items).toEqual(['가', '나', '가', '가']);
  });
  it('DeniedError는 코드와 설명을 담는다', () => {
    expect(new DeniedError({ code: 'a' }).message).toBe('a');
    expect(new DeniedError({ code: 'a', message: '안 됨' }).message).toBe('안 됨');
  });
});
