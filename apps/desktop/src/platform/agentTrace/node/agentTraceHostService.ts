import type { TaskId } from 'contracts';
import { appendFile, mkdir, open, readdir, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Sequencer } from '../../../base/common/async';
import { onUnexpectedError } from '../../../base/common/event';
import { Disposable } from '../../../base/common/lifecycle';
import { IAgentBackendHostService } from '../../agentBackends/common/agentBackends';
import { ITaskHostService } from '../../agentTasks/common/agentTasks';
import { IEnvironmentService } from '../../environment/common/environment';
import { hostContributions } from '../../instantiation/common/contributions';
import { registerSingleton } from '../../instantiation/common/extensions';
import { AppError } from '../../ipc/common/appError';
import { IWindowChannel } from '../../ipc/common/channels';
import { IAgentTraceHostService, ListTraces, parseTrace, ReadTrace, toTraceLine, type TraceInfo } from '../common/agentTrace';

const KEEP = 20;
const MAX_BYTES = 30 * 1024 * 1024;
/** 목록에 보일 부탁은 첫 줄에 있다 */
const HEAD_BYTES = 64 * 1024;
const FILE = /^(\d+)-(.+)\.jsonl$/;

interface OpenTrace {
  file: string;
  size: number;
  full: boolean;
}

/** 맡긴 일을 돌릴 때마다 파일 하나. 오래된 것부터 지운다 */
class AgentTraceHostService extends Disposable implements IAgentTraceHostService {
  readonly enabled: boolean;
  private readonly live = new Map<TaskId, OpenTrace>();
  private readonly sequence = new Sequencer();

  constructor(
    private readonly environment: IEnvironmentService,
    private readonly tasks: ITaskHostService,
    backends: IAgentBackendHostService,
    channel: IWindowChannel,
  ) {
    super();
    this.enabled = environment.agentTracePath !== null;
    this.register(channel.handle(ListTraces, async () => ({ traces: this.enabled ? await this.list() : null })));
    this.register(channel.handle(ReadTrace, async ({ traceId }) => ({ text: await this.read(traceId) })));
    if (!this.enabled) return;
    this.register(
      tasks.onDidBegin(({ taskId }) => {
        this.live.set(taskId, { file: join(this.folder, `${Date.now()}-${encodeURIComponent(taskId)}.jsonl`), size: 0, full: false });
        this.append(taskId, toTraceLine({ kind: 'begin', request: this.tasks.requireRunning(taskId).run.request }, null));
        void this.sequence.run('files', () => this.removeOld()).catch(onUnexpectedError);
      }),
    );
    this.register(backends.onDidLaunch(({ taskId, launch: { backendId, provider, model } }) => this.append(taskId, toTraceLine({ kind: 'launch', backendId, provider, model }, null))));
    this.register(
      tasks.onDidEnd(({ taskId, how }) => {
        this.append(taskId, toTraceLine({ kind: 'end', how }, null));
        this.live.delete(taskId);
      }),
    );
  }

  append(taskId: TaskId, line: string): void {
    const trace = this.live.get(taskId);
    if (!trace || trace.full) return;
    trace.size += Buffer.byteLength(line) + 1;
    trace.full = trace.size > MAX_BYTES;
    const text = trace.full ? toTraceLine({ kind: 'full' }, null) : line;
    void this.sequence
      .run('files', async () => {
        await mkdir(this.folder, { recursive: true });
        await appendFile(trace.file, `${text}\n`);
      })
      .catch(onUnexpectedError);
  }

  private get folder(): string {
    if (this.environment.agentTracePath === null) throw new AppError('denied', '원문을 남기지 않는 중입니다');
    return this.environment.agentTracePath;
  }
  /** 새것이 앞 */
  private async names(): Promise<string[]> {
    const names = await readdir(this.folder).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    return names.filter((name) => FILE.test(name)).sort((a, b) => Number(FILE.exec(b)![1]) - Number(FILE.exec(a)![1]));
  }
  private async removeOld(): Promise<void> {
    for (const name of (await this.names()).slice(KEEP)) await rm(join(this.folder, name), { force: true });
  }
  private list(): Promise<TraceInfo[]> {
    return this.sequence.run('files', async () => {
      const found: TraceInfo[] = [];
      for (const name of await this.names()) {
        const [, at, taskId] = FILE.exec(name)!;
        const file = join(this.folder, name);
        found.push({ traceId: name.slice(0, -'.jsonl'.length), taskId: decodeURIComponent(taskId!), at: Number(at), size: (await stat(file)).size, prompt: await promptOf(file) });
      }
      return found;
    });
  }
  private read(traceId: string): Promise<string> {
    return this.sequence.run('files', async () => {
      // 목록에 있는 것만 읽는다. 다른 자리의 파일은 열 수 없다
      if (!(await this.names()).includes(`${traceId}.jsonl`)) throw new AppError('not_found', '없는 기록입니다');
      return readFile(join(this.folder, `${traceId}.jsonl`), 'utf8');
    });
  }
}

async function promptOf(file: string): Promise<string> {
  const handle = await open(file);
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(HEAD_BYTES), 0, HEAD_BYTES, 0);
    const [first] = parseTrace(buffer.subarray(0, bytesRead).toString('utf8').split('\n', 1)[0]!);
    const prompt = first?.kind === 'begin' ? (first.request as { prompt?: unknown } | null)?.prompt : null;
    return typeof prompt === 'string' ? prompt.slice(0, 200) : '';
  } finally {
    await handle.close();
  }
}

registerSingleton(IAgentTraceHostService, AgentTraceHostService, [IEnvironmentService, ITaskHostService, IAgentBackendHostService, IWindowChannel]);
/** 아무도 부르지 않아도 목록을 달라는 화면에 답해야 한다 */
class AgentTraceStarter {
  constructor(readonly service: IAgentTraceHostService) {}
}
hostContributions.register('agentTrace', AgentTraceStarter, [IAgentTraceHostService]);
