import { LEVELS, type TelemetryRecord } from '../contract/records';
import type { Processor, Sink, SinkStatus } from '../contract/sink';

const MAX_WAIT_MS = 60_000;

/** 남길 곳 하나의 줄. 쓰는 일이 겹치지 않게 하고, 실패하면 간격을 늘려 다시 쓴다 */
class SinkQueue {
  private waiting: TelemetryRecord[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private writing: Promise<boolean> | null = null;
  private failures = 0;
  private written = 0;
  private dropped = 0;
  private lastError: string | null = null;

  constructor(readonly sink: Sink) {}

  push(record: TelemetryRecord): void {
    const { sink } = this;
    if (sink.kinds && !sink.kinds.includes(record.kind)) return;
    if (sink.minLevel && record.kind === 'log' && LEVELS.indexOf(record.level) < LEVELS.indexOf(sink.minLevel)) return;
    let kept: TelemetryRecord | null = record;
    try {
      if (sink.allowed && !sink.allowed()) return;
      for (const step of sink.process ?? []) {
        kept = step(kept);
        if (!kept) return;
      }
    } catch (error) {
      // 가리다가 실패한 것은 남기지 않는다. 가리지 못한 채로 나가면 안 된다
      this.dropped += 1;
      this.lastError = String(error);
      return;
    }
    this.waiting.push(kept);
    const over = this.waiting.length - (sink.queueSize ?? 5000);
    if (over > 0) {
      this.waiting.splice(0, over);
      this.dropped += over;
    }
    const wait = sink.flushMs ?? 1000;
    if (wait === 0 && this.failures === 0) void this.drain();
    else this.schedule(wait);
  }

  /** 지금 쌓인 것을 쓴다. 다 썼으면 true */
  async flush(): Promise<boolean> {
    return this.drain();
  }

  async dispose(): Promise<void> {
    await this.flush();
    clearTimeout(this.timer);
    await this.sink.dispose?.();
  }

  status(): SinkStatus {
    return { id: this.sink.id, waiting: this.waiting.length, written: this.written, dropped: this.dropped, lastError: this.lastError };
  }

  /** 남길 곳이 바로 쓰면 이것도 바로 끝난다. 그래야 메모리에 둔 것이 늘 최신이다 */
  private drain(): boolean | Promise<boolean> {
    if (this.writing) return this.writing.then(() => this.drain());
    clearTimeout(this.timer);
    this.timer = undefined;
    while (this.waiting.length > 0) {
      const wrote = this.writeOnce();
      if (wrote === false) return false;
      if (wrote === true) continue;
      this.writing = wrote.finally(() => (this.writing = null));
      return this.writing.then((ok) => ok && this.drain());
    }
    return true;
  }

  private writeOnce(): boolean | Promise<boolean> {
    const { sink } = this;
    const batch = this.waiting.splice(0, sink.batchSize ?? 500);
    const done = () => {
      this.written += batch.length;
      this.failures = 0;
      return true;
    };
    const failed = (error: unknown) => {
      this.failures += 1;
      this.lastError = error instanceof Error ? error.message : String(error);
      const all = [...batch, ...this.waiting];
      const over = Math.max(0, all.length - (sink.queueSize ?? 5000));
      this.waiting = all.slice(over);
      this.dropped += over;
      this.schedule(Math.min(MAX_WAIT_MS, Math.max(1000, sink.flushMs ?? 1000) * 2 ** (this.failures - 1)));
      return false;
    };
    try {
      // 쌓아 둔 사이에 동의를 거두었을 수 있다
      if (sink.allowed && !sink.allowed()) {
        this.dropped += batch.length + this.waiting.length;
        this.waiting = [];
        return true;
      }
      const writing = sink.write(batch);
      return writing ? writing.then(done, failed) : done();
    } catch (error) {
      return failed(error);
    }
  }

  private schedule(ms: number): void {
    if (this.timer !== undefined) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.flush();
    }, ms);
    // Node에서는 이것 때문에 프로세스가 끝나지 못하면 안 된다
    (this.timer as { unref?: () => void }).unref?.();
  }
}

/** 받은 것을 남길 곳마다 나누어 준다 */
export class Hub {
  private queues: SinkQueue[] = [];
  private refused = 0;
  private lastError: string | null = null;

  /** `entry`는 들어오는 문에서 한 번만 거친다. 어느 남길 곳도 거치지 않은 것을 볼 수 없다 */
  constructor(private readonly entry: readonly Processor[] = []) {}

  add(sink: Sink): () => Promise<void> {
    if (this.queues.some((queue) => queue.sink.id === sink.id)) throw new Error(`같은 이름의 남길 곳이 있습니다: ${sink.id}`);
    const queue = new SinkQueue(sink);
    this.queues = [...this.queues, queue];
    return async () => {
      this.queues = this.queues.filter((other) => other !== queue);
      await queue.dispose();
    };
  }
  push(record: TelemetryRecord): void {
    let kept: TelemetryRecord | null = record;
    try {
      for (const step of this.entry) {
        kept = step(kept);
        if (!kept) return;
      }
    } catch (error) {
      // 가리지 못한 채로 들이지 않는다
      this.refused += 1;
      this.lastError = String(error);
      return;
    }
    for (const queue of this.queues) queue.push(kept);
  }
  async flush(): Promise<void> {
    await Promise.all(this.queues.map((queue) => queue.flush()));
  }
  status(): SinkStatus[] {
    const refused = this.refused > 0 ? [{ id: 'entry', waiting: 0, written: 0, dropped: this.refused, lastError: this.lastError }] : [];
    return [...refused, ...this.queues.map((queue) => queue.status())];
  }
  async dispose(): Promise<void> {
    const { queues } = this;
    this.queues = [];
    await Promise.allSettled(queues.map((queue) => queue.dispose()));
  }
}
