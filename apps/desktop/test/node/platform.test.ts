import { z } from 'zod';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Debouncer, Sequencer } from '../../src/base/common/async';
import { Emitter, setUnexpectedErrorHandler } from '../../src/base/common/event';
import { hashText } from '../../src/base/common/ids';
import { extensionOf, freeName, movedPath, parentOf } from '../../src/base/common/path';
import { ContextKey, ContextKeyService } from '../../src/platform/contextkey/common/contextkey';
import { createServiceIdentifier, describe as describeService, InstantiationService } from '../../src/platform/instantiation/common/instantiation';
import { AppError } from '../../src/platform/ipc/common/appError';
import { ContractPeer, createTransportPair, defineNotice, defineRequest } from '../../src/platform/ipc/common/ipc';
import { normalizeKeys } from '../../src/platform/keybinding/common/keybinding';

describe('서비스', () => {
  interface Named { name: string; dispose?(): void }
  const [A, B, C] = ['a', 'b', 'c'].map((id) => createServiceIdentifier<Named>(id)) as [ReturnType<typeof createServiceIdentifier<Named>>, ReturnType<typeof createServiceIdentifier<Named>>, ReturnType<typeof createServiceIdentifier<Named>>];

  it('처음 쓸 때 하나만 만들고, 만든 순서의 거꾸로 치운다', () => {
    const log: string[] = [];
    const make = (name: string) => class { name = name; constructor(..._: unknown[]) { log.push(`+${name}`); } dispose() { log.push(`-${name}`); } };
    const services = new InstantiationService(new Map([['a', describeService(make('a'), [B])], ['b', describeService(make('b'), [])]]));
    expect(log).toEqual([]);
    expect(services.get(A)).toBe(services.get(A));
    services.dispose();
    expect(log).toEqual(['+b', '+a', '-a', '-b']);
    expect(() => services.get(C)).toThrow('닫는 중');
  });

  it('서로 기다리면 길을 알려 준다', () => {
    class X { name = 'x'; constructor(_: Named) {} }
    const services = new InstantiationService(new Map([['a', describeService(X, [B])], ['b', describeService(X, [A])]]));
    expect(() => services.get(A)).toThrow('a → b → a');
    expect(() => services.get(C)).toThrow('등록되지 않은 서비스입니다: c');
  });
});

describe('통로', () => {
  const Add = defineRequest('test.add', { a: z.number(), b: z.number().default(1) }, { sum: z.number() });
  const Wait = defineRequest('test.wait', {});
  const Said = defineNotice('test.said', { text: z.string() });
  const pair = () => {
    const [a, b] = createTransportPair();
    return [new ContractPeer(a), new ContractPeer(b)] as const;
  };

  it('부르고 답하고, 빈칸은 채워진다', async () => {
    const [window, host] = pair();
    host.handle(Add, ({ a, b }) => ({ sum: a + b }));
    expect(await window.call(Add, { a: 2 })).toEqual({ sum: 3 });
  });
  it('틀린 값은 보내기 전에, 틀린 답은 돌려주기 전에 걸린다', async () => {
    const [window, host] = pair();
    host.handle(Add, () => ({ sum: '셋' }) as never);
    await expect(window.call(Add, { a: '둘' as never })).rejects.toMatchObject({ code: 'invalid', message: expect.stringContaining('받는 값') });
    await expect(window.call(Add, { a: 2 })).rejects.toMatchObject({ code: 'invalid', message: expect.stringContaining('돌려주는 값') });
  });
  it('실패의 종류가 건너간다. 맡은 곳이 없으면 not_found', async () => {
    const [window, host] = pair();
    host.handle(Add, () => { throw new AppError('locked', '잠겼습니다', { hint: '잠시 뒤에' }); });
    await expect(window.call(Add, { a: 1 })).rejects.toMatchObject({ code: 'locked', hint: '잠시 뒤에' });
    await expect(window.call(Wait, {})).rejects.toMatchObject({ code: 'not_found' });
  });
  it('그만두면 하던 쪽도 멈춘다', async () => {
    const [window, host] = pair();
    const stopped = vi.fn();
    host.handle(Wait, (_, { signal }) => new Promise((resolve) => signal.addEventListener('abort', () => { stopped(); resolve(); })));
    const abort = new AbortController();
    const waiting = window.call(Wait, {}, { signal: abort.signal });
    await Promise.resolve();
    abort.abort();
    await expect(waiting).rejects.toMatchObject({ code: 'cancelled' });
    await vi.waitFor(() => expect(stopped).toHaveBeenCalled());
    await expect(window.call(Wait, {}, { timeoutMs: 5 })).rejects.toMatchObject({ code: 'timeout' });
  });
  it('알림은 듣는 곳마다 간다', async () => {
    const [window, host] = pair();
    const heard: string[] = [];
    window.on(Said, ({ text }) => heard.push(text));
    window.on(Said, ({ text }) => heard.push(text)).dispose();
    host.notify(Said, { text: '안녕' });
    await vi.waitFor(() => expect(heard).toEqual(['안녕']));
  });
});

describe('작은 도구', () => {
  afterEach(() => setUnexpectedErrorHandler((error) => console.error(error)));

  it('쓸 수 있는 때', () => {
    const keys = new ContextKeyService();
    const open = new ContextKey('test.open', false);
    const kind = new ContextKey<string>('test.kind', 'md');
    expect(keys.matches('test.open')).toBe(false);
    keys.set(open, true);
    keys.set(kind, 'pdf');
    expect(keys.matches("test.open && test.kind == 'pdf'")).toBe(true);
    expect(keys.matches("!test.open || test.kind != 'pdf'")).toBe(false);
    expect(() => keys.matches('(a)')).toThrow();
  });
  it('경로와 단축키', () => {
    expect([extensionOf('a/b.MD'), extensionOf('.obsidian'), parentOf('a/b/c.md'), parentOf('a')]).toEqual(['md', '', 'a/b', '']);
    expect(movedPath('a/b/c.md', 'a/b', 'z')).toBe('z/c.md');
    expect(movedPath('a/bc.md', 'a/b', 'z')).toBe('a/bc.md');
    expect(freeName('글.md', (name) => ['글.md', '글 2.md'].includes(name))).toBe('글 3.md');
    expect(normalizeKeys('Shift+Ctrl+s')).toBe(normalizeKeys('ctrl+SHIFT+S'));
    expect(hashText('가')).toBe(hashText('가'));
    expect(hashText('가')).not.toBe(hashText('나'));
  });
  it('듣는 쪽 하나가 실패해도 나머지는 듣는다', () => {
    const failed = vi.fn();
    setUnexpectedErrorHandler(failed);
    const emitter = new Emitter<number>();
    const heard: number[] = [];
    emitter.event(() => { throw new Error('실패'); });
    emitter.event((value) => heard.push(value));
    emitter.fire(1);
    expect(heard).toEqual([1]);
    expect(failed).toHaveBeenCalledOnce();
  });
  it('같은 이름의 일은 차례로 하고, 하나가 실패해도 이어진다', async () => {
    const sequencer = new Sequencer();
    const log: string[] = [];
    const first = sequencer.run('a', async () => { await Promise.resolve(); log.push('1'); throw new Error('x'); });
    const second = sequencer.run('a', async () => void log.push('2'));
    await expect(first).rejects.toThrow('x');
    await second;
    expect(log).toEqual(['1', '2']);
  });
  it('모아서 하는 일은 마지막 것만 한 번 한다', async () => {
    const debouncer = new Debouncer(1000);
    const log: number[] = [];
    debouncer.schedule(() => log.push(1));
    debouncer.schedule(() => log.push(2));
    await debouncer.flush();
    await debouncer.flush();
    expect(log).toEqual([2]);
  });
});
