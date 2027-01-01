import { ErrorShape } from 'contracts';
import { z } from 'zod';
import { Emitter, onUnexpectedError, type Event } from '../../../base/common/event';
import { Deferred } from '../../../base/common/async';
import { Disposable, toDisposable, type IDisposable } from '../../../base/common/lifecycle';
import type { Feature } from '../../entitlement/common/features';
import { AppError } from './appError';

/** 부탁하고 답을 받는 contract */
export interface RequestContract<I extends z.ZodType = z.ZodType, O extends z.ZodType = z.ZodType> {
  readonly kind: 'request';
  /** 스펙 문서의 이름에서 `contract.`을 뺀 것 */
  readonly name: string;
  readonly input: I;
  readonly output: O;
  /** 요금제로 가르는 기능. 받은 값에 따라 다르면 함수로 적고, 가르지 않는 때는 null */
  readonly feature?: Feature | ((input: any) => Feature | null);
}
/** 답이 없는 알림 */
export interface NoticeContract<I extends z.ZodType = z.ZodType> {
  readonly kind: 'notice';
  readonly name: string;
  readonly input: I;
}
export type InputOf<C> = C extends { input: infer I extends z.ZodType } ? z.input<I> : never;
export type ParsedInputOf<C> = C extends { input: infer I extends z.ZodType } ? z.output<I> : never;
export type OutputOf<C> = C extends { output: infer O extends z.ZodType } ? z.output<O> : never;
/** 돌려주는 쪽이 만드는 값. 비울 수 있는 칸은 적지 않아도 된다 */
export type ReplyOf<C> = C extends { output: infer O extends z.ZodType } ? z.input<O> : never;

type Shape = z.ZodRawShape;
/** 돌려줄 것이 없는 contract의 답 */
const nothing = z.object({});

export interface RequestOptions<I extends Shape> {
  /** 본체가 이 부탁을 들어주기 전에 로그인, 팀 규칙, 요금제를 이것으로 따진다 */
  feature: Feature | ((input: z.output<z.ZodObject<I>>) => Feature | null);
}
export function defineRequest<I extends Shape, O extends Shape = {}>(name: string, input: I, output?: O, options?: RequestOptions<I>): RequestContract<z.ZodObject<I>, z.ZodObject<O>> {
  return { kind: 'request', name, input: z.object(input), output: (output ? z.object(output) : nothing) as z.ZodObject<O>, ...options };
}
export function defineNotice<I extends Shape>(name: string, input: I): NoticeContract<z.ZodObject<I>> {
  return { kind: 'notice', name, input: z.object(input) };
}

/** 그림과 파일의 내용 */
export const Bytes = z.custom<Uint8Array>((value) => value instanceof Uint8Array, '바이트가 아닙니다');

/** 통로를 지나가는 모양. contract가 늘어도 이 네 가지는 그대로다 */
export type IpcMessage =
  /** carrier는 잰 것을 양쪽에서 잇는 이음표다. 재지 않으면 없다 */
  | { type: 'request'; id: number; name: string; input: unknown; carrier?: Record<string, string> }
  | { type: 'response'; id: number; output?: unknown; error?: ErrorShape }
  | { type: 'cancel'; id: number }
  | { type: 'notice'; name: string; input: unknown };

export interface IpcTransport {
  send(message: IpcMessage): void;
  readonly onMessage: Event<IpcMessage>;
}

/** 부탁마다 재는 방법. 통로는 무엇으로 재는지 모른다 */
export interface IpcMeter {
  call<T>(name: string, work: (carrier: Record<string, string>) => Promise<T>): Promise<T>;
  handle<T>(name: string, carrier: Record<string, string> | undefined, work: () => Promise<T>): Promise<T>;
}

export interface HandlerContext {
  /** 부탁한 쪽이 그만두면 켜진다 */
  signal: AbortSignal;
  /** 저장된 것을 보고서야 어느 기능인지 알 때. 안 되면 던진다. 받은 값만으로 알면 contract의 `feature`에 적는다 */
  requireFeature(feature: Feature): Promise<void>;
}
/** 부탁마다 지나는 통로. 안 되는 일이면 work를 하지 않고 던진다 */
export interface IpcGate {
  run<T>(ask: { name: string; feature: Feature | null; input: unknown }, work: () => T | Promise<T>, options: { signal: AbortSignal }): Promise<T>;
}
export interface CallOptions {
  signal?: AbortSignal;
  /** 비우면 끝날 때까지 기다린다 */
  timeoutMs?: number;
}

/** 부르는 쪽이 아는 모양. 화면의 서비스는 이것만 받는다 */
export interface IContractChannel {
  call<C extends RequestContract>(contract: C, input: InputOf<C>, options?: CallOptions): Promise<OutputOf<C>>;
  notify<C extends NoticeContract>(contract: C, input: InputOf<C>): void;
  handle<C extends RequestContract>(contract: C, handler: (input: ParsedInputOf<C>, context: HandlerContext) => ReplyOf<C> | void | Promise<ReplyOf<C> | void>): IDisposable;
  on<C extends NoticeContract>(contract: C, listener: (input: ParsedInputOf<C>) => void): IDisposable;
}

/** 창과 본체 사이는 `IpcMainService`가 통로를 지나게 한다. 그 밖의 끝에는 가를 것이 없다 */
const notGated = async () => undefined;

function check(schema: z.ZodType, name: string, what: string, value: unknown): unknown {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const where = result.error.issues.map((issue) => `${issue.path.map(String).join('.') || '(전체)'} ${issue.message}`).join(', ');
  throw new AppError('invalid', `contract.${name}의 ${what}이 맞지 않습니다: ${where}`);
}

/**
 * 통로 하나의 한쪽 끝. 양쪽이 똑같이 부르고 답할 수 있다.
 * 보내기 전과 받은 뒤에 모두 검사하므로, 어느 쪽이 틀렸는지 그 자리에서 드러난다.
 */
export class ContractPeer extends Disposable implements IContractChannel {
  private nextId = 1;
  private readonly waiting = new Map<number, Deferred<unknown>>();
  private readonly working = new Map<number, AbortController>();
  private readonly handlers = new Map<string, { contract: RequestContract; handler: (input: any, context: HandlerContext) => unknown }>();
  private readonly listeners = new Map<string, { contract: NoticeContract; emitter: Emitter<any> }>();

  constructor(
    private readonly transport: IpcTransport,
    private readonly meter?: IpcMeter,
  ) {
    super();
    this.register(transport.onMessage((message) => void this.receive(message)));
  }

  call<C extends RequestContract>(contract: C, input: InputOf<C>, options: CallOptions = {}): Promise<OutputOf<C>> {
    return this.meter ? this.meter.call(contract.name, (carrier) => this.ask(contract, input, options, carrier)) : this.ask(contract, input, options);
  }

  private async ask<C extends RequestContract>(contract: C, input: InputOf<C>, { signal, timeoutMs }: CallOptions, carrier?: Record<string, string>): Promise<OutputOf<C>> {
    const checked = check(contract.input, contract.name, '받는 값', input);
    if (signal?.aborted) throw new AppError('cancelled', '취소했습니다');
    const id = this.nextId++;
    const answer = new Deferred<unknown>();
    this.waiting.set(id, answer);
    const giveUp = (error: AppError) => {
      if (!this.waiting.delete(id)) return;
      this.transport.send({ type: 'cancel', id });
      answer.reject(error);
    };
    const onAbort = () => giveUp(new AppError('cancelled', '취소했습니다'));
    signal?.addEventListener('abort', onAbort, { once: true });
    const timer = timeoutMs === undefined ? undefined : setTimeout(() => giveUp(new AppError('timeout', `답이 없습니다: contract.${contract.name}`, { retryable: true })), timeoutMs);
    try {
      this.transport.send({ type: 'request', id, name: contract.name, input: checked, ...(carrier && { carrier }) });
      return check(contract.output, contract.name, '돌려주는 값', await answer.promise) as OutputOf<C>;
    } finally {
      this.waiting.delete(id);
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }

  notify<C extends NoticeContract>(contract: C, input: InputOf<C>): void {
    this.transport.send({ type: 'notice', name: contract.name, input: check(contract.input, contract.name, '값', input) });
  }

  handle<C extends RequestContract>(contract: C, handler: (input: ParsedInputOf<C>, context: HandlerContext) => ReplyOf<C> | void | Promise<ReplyOf<C> | void>): IDisposable {
    if (this.handlers.has(contract.name)) throw new Error(`이미 맡은 contract입니다: ${contract.name}`);
    this.handlers.set(contract.name, { contract, handler });
    return toDisposable(() => this.handlers.delete(contract.name));
  }

  on<C extends NoticeContract>(contract: C, listener: (input: ParsedInputOf<C>) => void): IDisposable {
    let entry = this.listeners.get(contract.name);
    if (!entry) this.listeners.set(contract.name, (entry = { contract, emitter: new Emitter() }));
    return entry.emitter.event(listener);
  }

  /** 저쪽이 사라졌다. 기다리던 부탁은 실패로 끝낸다 */
  disconnected(reason: string): void {
    for (const answer of this.waiting.values()) answer.reject(new AppError('io_error', reason, { retryable: true }));
    this.waiting.clear();
    for (const abort of this.working.values()) abort.abort();
    this.working.clear();
  }

  override dispose(): void {
    this.disconnected('통로가 닫혔습니다');
    super.dispose();
  }

  private async receive(message: IpcMessage): Promise<void> {
    switch (message.type) {
      case 'response': {
        const answer = this.waiting.get(message.id);
        if (!answer) return;
        if (message.error) answer.reject(AppError.from(message.error));
        else answer.resolve(message.output);
        return;
      }
      case 'cancel':
        this.working.get(message.id)?.abort();
        return;
      case 'notice': {
        const entry = this.listeners.get(message.name);
        if (!entry) return;
        try {
          entry.emitter.fire(check(entry.contract.input, message.name, '값', message.input));
        } catch (error) {
          onUnexpectedError(error);
        }
        return;
      }
      case 'request': {
        const { id, name } = message;
        const abort = new AbortController();
        this.working.set(id, abort);
        try {
          const entry = this.handlers.get(name);
          if (!entry) throw new AppError('not_found', `맡은 곳이 없는 contract입니다: ${name}`);
          const input = check(entry.contract.input, name, '받는 값', message.input);
          const work = async () => entry.handler(input, { signal: abort.signal, requireFeature: notGated });
          const output = (await (this.meter ? this.meter.handle(name, message.carrier, work) : work())) ?? {};
          this.transport.send({ type: 'response', id, output: check(entry.contract.output, name, '돌려주는 값', output) });
        } catch (error) {
          this.transport.send({ type: 'response', id, error: AppError.from(error).toShape() });
        } finally {
          this.working.delete(id);
        }
      }
    }
  }
}

/** 창과 본체 사이의 봉투. to와 from은 화면이 아닌 쪽의 이름이다 */
export interface WindowEnvelope {
  peer: 'workbench' | 'agent';
  message: IpcMessage;
}
export const IPC_CHANNEL = 'ddstudio:contract';

/** 한 프로그램 안에서 두 끝을 바로 잇는다. 시험에서도 실제처럼 값을 복사해 넘긴다 */
export function createTransportPair(): [IpcTransport, IpcTransport] {
  const [a, b] = [new Emitter<IpcMessage>(), new Emitter<IpcMessage>()];
  const post = (to: Emitter<IpcMessage>) => (message: IpcMessage) => {
    const copy = structuredClone(message);
    queueMicrotask(() => to.fire(copy));
  };
  return [
    { send: post(b), onMessage: a.event },
    { send: post(a), onMessage: b.event },
  ];
}
