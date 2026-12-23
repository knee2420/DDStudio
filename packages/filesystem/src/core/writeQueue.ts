import { canonicalPathKey } from './pathGuard';

export class WriteQueue {
  private readonly chains = new Map<string, Promise<unknown>>();
  private readonly caseInsensitive: boolean;

  constructor(caseInsensitive = true) {
    this.caseInsensitive = caseInsensitive;
  }

  enqueue<T>(relPath: string, task: () => Promise<T>): Promise<T> {
    const key = canonicalPathKey(relPath, this.caseInsensitive);
    const prev = this.chains.get(key) ?? Promise.resolve();
    const run = prev.then(
      () => task(),
      () => task(),
    );
    const cleanup = run.then(
      () => {
        if (this.chains.get(key) === cleanup) this.chains.delete(key);
      },
      () => {
        if (this.chains.get(key) === cleanup) this.chains.delete(key);
      },
    );
    this.chains.set(key, cleanup);
    return run;
  }

  async drain(): Promise<void> {
    while (this.chains.size > 0) {
      await Promise.allSettled([...this.chains.values()]);
    }
  }
}
