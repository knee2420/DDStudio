import type { Target } from 'contracts';
import { Deferred } from '../../../base/common/async';
import { Emitter, onUnexpectedError } from '../../../base/common/event';
import { toDisposable, type IDisposable } from '../../../base/common/lifecycle';
import { registerSingleton } from '../../instantiation/common/extensions';
import { AppError, isAppError } from '../../ipc/common/appError';
import { IWorkbenchChannel } from '../../ipc/common/channels';
import type { IContractChannel } from '../../ipc/common/ipc';
import { AskModel, EndAskedWork, HoldAskedWork, createWorkId, IQuickAskService, type AskedWork, type AskedWorkEnd, type StartedWork } from '../common/quickAsk';

/** 답이 이보다 늦으면 그만둔다 */
const TIMEOUT = 120_000;
const TITLE_LENGTH = 60;

class QuickAskService implements IQuickAskService {
  private readonly working = new Set<AbortController>();
  private readonly placeMoved = new Emitter<{ workId: string; place: Target }>();
  readonly onDidMove = this.placeMoved.event;
  private follow: ((work: StartedWork) => string | null) | null = null;
  constructor(private readonly channel: IContractChannel) {
    // 창을 닫거나 새로 읽으면 하던 일도 사라진다. 「하는 중」으로 남지 않게 거둔다
    window.addEventListener('pagehide', () => this.working.forEach((each) => each.abort()));
  }
  async ask(question: Parameters<IQuickAskService['ask']>[0], signal?: AbortSignal): Promise<string> {
    return (await this.channel.call(AskModel, question, { signal, timeoutMs: TIMEOUT })).text;
  }
  moved(workId: string, place: Target): void {
    this.placeMoved.fire({ workId, place });
  }
  followWorks(follow: (work: StartedWork) => string | null): IDisposable {
    if (this.follow) throw new Error('시킨 일을 보는 곳이 이미 있습니다');
    this.follow = follow;
    return toDisposable(() => (this.follow = null));
  }
  async work<T>({ kind, title, places = [], session, quote, ended }: AskedWork<T>, run: (signal: AbortSignal, workId: string) => Promise<T>, given?: AbortSignal): Promise<T> {
    const own = new AbortController();
    const signal = given ? AbortSignal.any([given, own.signal]) : own.signal;
    if (signal.aborted) throw stopped();
    const workId = createWorkId();
    const over = new Deferred<AskedWorkEnd>();
    const end = (isDone: boolean, summary: string, at?: AskedWork<T>['places']) => void this.channel.call(EndAskedWork, { workId, isDone, summary, places: at ?? null }).catch(onUnexpectedError);
    this.working.add(own);
    const sessionId = this.sessionOf({ workId, kind, title, places, session, quote, ended: over.promise, stop: () => own.abort() });
    this.channel.call(HoldAskedWork, { workId, kind, title: firstLine(title), places, sessionId }, { signal }).catch((error: unknown) => {
      if (isAppError(error, 'cancelled')) own.abort();
      // 요금제에 막힌 것은 물을 때 똑같이 막히며 까닭을 알린다
      else if (!isAppError(error, 'needs_plan')) onUnexpectedError(error);
    });
    try {
      const value = await run(signal, workId);
      const { summary = '끝났습니다', places: at, answer = summary } = ended?.(value) ?? {};
      if (signal.aborted) over.resolve({ how: 'stopped', answer: '' });
      else {
        end(true, summary, at);
        over.resolve({ how: 'done', answer });
      }
      return value;
    } catch (error) {
      if (signal.aborted || isAppError(error, 'cancelled')) {
        own.abort();
        over.resolve({ how: 'stopped', answer: '' });
        throw stopped();
      }
      const { message } = AppError.from(error);
      end(false, message);
      over.resolve({ how: 'failed', answer: message });
      throw error;
    } finally {
      this.working.delete(own);
    }
  }
  /** 세션을 만들지 못해도 시킨 일은 한다 */
  private sessionOf(work: StartedWork): string | null {
    try {
      return this.follow?.(work) ?? null;
    } catch (error) {
      onUnexpectedError(error);
      return null;
    }
  }
}
const stopped = () => new AppError('cancelled', '멈췄습니다');
const firstLine = (text: string): string => text.split('\n').map((line) => line.trim()).find(Boolean)?.slice(0, TITLE_LENGTH) ?? '시킨 일';
registerSingleton(IQuickAskService, QuickAskService, [IWorkbenchChannel]);
