import { onUnexpectedError } from './event';
import type { IDisposable } from './lifecycle';

export const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** 마지막으로 부른 뒤 잠잠해지면 한 번 한다 */
export class Debouncer implements IDisposable {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private work: (() => unknown) | undefined;

  constructor(private readonly ms: number) {}

  schedule(work: () => unknown): void {
    this.work = work;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.ms);
  }

  get pending(): boolean {
    return this.work !== undefined;
  }

  /** 기다리던 것이 있으면 지금 한다 */
  async flush(): Promise<void> {
    const work = this.work;
    this.cancel();
    try {
      await work?.();
    } catch (error) {
      onUnexpectedError(error);
    }
  }

  cancel(): void {
    clearTimeout(this.timer);
    this.work = undefined;
  }

  dispose(): void {
    this.cancel();
  }
}

/** 이름이 같은 일은 차례로, 다르면 함께 한다 */
export class Sequencer {
  private readonly tails = new Map<string, Promise<unknown>>();

  run<T>(key: string, work: () => Promise<T>): Promise<T> {
    const result = (this.tails.get(key) ?? Promise.resolve()).then(work);
    const tail = result.catch(() => undefined).then(() => {
      if (this.tails.get(key) === tail) this.tails.delete(key);
    });
    this.tails.set(key, tail);
    return result;
  }
}

/** 밖에서 끝내는 약속 */
export class Deferred<T> {
  resolve!: (value: T) => void;
  reject!: (error: unknown) => void;
  readonly promise = new Promise<T>((resolve, reject) => {
    this.resolve = resolve;
    this.reject = reject;
  });
}
