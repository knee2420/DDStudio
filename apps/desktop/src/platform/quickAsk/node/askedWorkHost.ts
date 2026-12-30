import { TaskError } from 'background-tasks';
import { Target } from 'contracts';
import { z } from 'zod';
import { Deferred } from '../../../base/common/async';
import { onUnexpectedError } from '../../../base/common/event';
import { Disposable } from '../../../base/common/lifecycle';
import { BY_PERSON, IBackgroundTasksHostService } from '../../backgroundTasks/common/backgroundTasks';
import { hostContributions } from '../../instantiation/common/contributions';
import { AppError } from '../../ipc/common/appError';
import { IWindowChannel } from '../../ipc/common/channels';
import { IWorkspaceHostService } from '../../workspaces/common/workspaces';
import { ASKED_WORKS, EndAskedWork, GetAskedPlaces, HoldAskedWork } from '../common/quickAsk';

const Input = z.object({ workId: z.string(), workspaceId: z.string().nullable(), places: z.array(Target), sessionId: z.string().nullable().default(null) });
type Input = z.infer<typeof Input>;
const Result = z.object({ places: z.array(Target) });
interface Ending {
  isDone: boolean;
  summary: string;
  places: Target[] | null;
}

/** 화면이 바로 모델에게 묻는 일을 「작업」에 올린다. 실제로 도는 곳은 화면이고, 여기서는 줄을 잡고 끝나기를 기다린다 */
class AskedWorkHost extends Disposable {
  private readonly works = new Map<string, Deferred<Ending>>();

  constructor(
    channel: IWindowChannel,
    private readonly background: IBackgroundTasksHostService,
    private readonly workspaces: IWorkspaceHostService,
  ) {
    super();
    for (const [name, { label, feature }] of Object.entries(ASKED_WORKS)) {
      background.registerKind(
        {
          name,
          label,
          feature,
          parse: (input) => Input.parse(input),
          split: (input: Input) => [{ key: input.workId, label, input }],
          uses: ['asked'],
          afterRestart: 'mark',
          run: async ({ workId }: Input, { signal }) => {
            const work = this.works.get(workId);
            if (!work) throw new TaskError('gone', '이미 끝난 일입니다');
            const { isDone, summary, places } = await untilAborted(work.promise, signal);
            if (!isDone) throw new TaskError('ask_failed', summary);
            return { summary, ...(places && { result: { places } }) };
          },
        },
        // 답이 갈 곳은 시킨 자리다. 다시 하기도 거기서 한다
        { endsItself: true, sessionOf: (input) => Input.parse(input).sessionId },
      );
    }
    this.register(channel.handle(HoldAskedWork, ({ kind, title, ...input }, { signal }) => this.hold(kind, title, input, signal)));
    this.register(channel.handle(EndAskedWork, ({ workId, ...ending }) => void this.works.get(workId)?.resolve(ending)));
    this.register(channel.handle(GetAskedPlaces, async ({ jobId }) => ({ places: await this.placesOf(jobId) })));
  }

  private async hold(kind: string, title: string, given: Omit<Input, 'workspaceId'>, signal: AbortSignal): Promise<void> {
    const { workId } = given;
    this.works.set(workId, new Deferred());
    try {
      const input: Input = { ...given, workspaceId: this.workspaces.current?.id ?? null };
      const { id } = await this.background.submit({ kind, title, input, owner: BY_PERSON });
      const stop = () => void this.background.stop(id).catch(onUnexpectedError);
      signal.addEventListener('abort', stop, { once: true });
      if (signal.aborted) stop();
      const { status } = await this.background.wait(id);
      if (status === 'stopped') throw new AppError('cancelled', '멈췄습니다');
    } finally {
      this.works.delete(workId);
    }
  }
  private async placesOf(jobId: string): Promise<Target[]> {
    const job = this.background.get(jobId);
    const item = job && Object.hasOwn(ASKED_WORKS, job.kind) ? job.items[0] : undefined;
    if (!item) return [];
    const { workspaceId, places } = Input.parse(this.background.input(item.id));
    if (workspaceId !== (this.workspaces.current?.id ?? null)) return [];
    const after = item.status === 'done' ? Result.safeParse(await this.background.result(item.id)).data?.places : undefined;
    return [...(after ?? []), ...places];
  }
}
function untilAborted<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(signal.reason as Error);
    if (signal.aborted) return onAbort();
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}
hostContributions.register('askedWork', AskedWorkHost, [IWindowChannel, IBackgroundTasksHostService, IWorkspaceHostService]);
