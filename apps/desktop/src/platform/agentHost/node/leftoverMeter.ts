import type { TaskId } from 'contracts';
import { onUnexpectedError } from '../../../base/common/event';
import { Disposable, toDisposable } from '../../../base/common/lifecycle';
import { ITaskHostService } from '../../agentTasks/common/agentTasks';
import { hostContributions } from '../../instantiation/common/contributions';
import { IResourceProbe, type ResourceReading } from '../../telemetry/common/resources';
import { ITelemetryService } from '../../telemetry/common/telemetry';

/** 일하는 동안 이만큼마다 바깥 프로그램을 본다. 읽는 데 1초쯤 걸려 자주 하지 않는다 */
const EVERY_MS = 60_000;
/** 끝난 뒤 이만큼 지나 견준다. 치우는 데 걸리는 시간이다 */
const SETTLED_MS = 10_000;
const memoryOf = ({ outside }: ResourceReading) => Math.round(outside.reduce((sum, { memoryMB }) => sum + memoryMB, 0));

/** 맡긴 일이 끝난 뒤에 남은 것을 시작하기 전과 견준다. 창, 메모리, 바깥 에이전트의 프로그램 */
class LeftoverMeter extends Disposable {
  private readonly running = new Set<TaskId>();
  /** 아무 일도 하지 않던 때의 모습 */
  private before: Promise<ResourceReading | null> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private tasks = 0;

  constructor(private readonly telemetry: ITelemetryService, private readonly probe: IResourceProbe, tasks: ITaskHostService) {
    super();
    if (!telemetry.enabled) return;
    this.register(
      tasks.onDidBegin(({ taskId }) => {
        this.running.add(taskId);
        this.tasks += 1;
        // 앞의 일을 아직 견주지 않았으면 그때의 처음을 그대로 쓴다
        this.before ??= this.read();
        this.wait(EVERY_MS);
      }),
    );
    this.register(
      tasks.onDidEnd(({ taskId }) => {
        this.running.delete(taskId);
        if (this.running.size === 0) this.wait(SETTLED_MS);
      }),
    );
    this.register(toDisposable(() => clearTimeout(this.timer)));
  }

  private wait(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.look().catch(onUnexpectedError), ms);
    this.timer.unref();
  }
  private async read(): Promise<ResourceReading | null> {
    const reading = await this.probe.read();
    for (const { pid, name, memoryMB, orphan } of reading?.outside ?? []) this.telemetry.metric('process.outside', memoryMB, 'MB', { program: name, pid, orphan });
    return reading;
  }
  private async look(): Promise<void> {
    const now = await this.read();
    // 읽는 사이에 새 일이 시작했으면 다음에 견준다
    if (this.running.size > 0) return this.wait(EVERY_MS);
    const before = await this.before;
    const tasks = this.tasks;
    this.before = null;
    this.tasks = 0;
    if (!before || !now) return;
    const old = new Set(before.outside.map(({ pid }) => pid));
    if (before.privateMB !== null && now.privateMB !== null) {
      this.telemetry.metric('process.leftover_mb', now.privateMB - before.privateMB, 'MB', { tasks, before_mb: before.privateMB, after_mb: now.privateMB, processes: now.processes - before.processes, outside_mb: memoryOf(now) - memoryOf(before) });
    }
    this.telemetry.metric('process.leftover_pages', now.hiddenPages - before.hiddenPages, 'count', { pages: now.hiddenPages });
    this.telemetry.metric('process.leftover_programs', now.outside.filter(({ pid }) => !old.has(pid)).length, 'count', { programs: now.outside.length });
  }
}
hostContributions.register('leftoverMeter', LeftoverMeter, [ITelemetryService, IResourceProbe, ITaskHostService]);
