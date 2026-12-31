import { canonicalPathKey } from './pathGuard';

/**
 * 겹치는 자리를 쓰는 일을 차례로 한다. 폴더와 그 안의 파일도 겹친 것이다.
 * 폴더를 옮기는 사이에 그 안의 파일을 저장하면 옛 자리에 파일이 되살아난다.
 */
export class WriteQueue {
  private readonly pending = new Set<{ keys: string[]; done: Promise<unknown> }>();
  private readonly caseInsensitive: boolean;

  constructor(caseInsensitive = true) {
    this.caseInsensitive = caseInsensitive;
  }

  /** 옮기기처럼 두 자리를 쓰면 둘 다 준다 */
  enqueue<T>(relPaths: string | readonly string[], task: () => Promise<T>): Promise<T> {
    const keys = [relPaths].flat().map((path) => `${canonicalPathKey(path, this.caseInsensitive)}/`);
    const overlaps = (others: readonly string[]) => keys.some((key) => others.some((other) => key.startsWith(other) || other.startsWith(key)));
    // 먼저 온 것만 기다리므로 서로 기다리는 일이 없다
    const before = [...this.pending].filter((one) => overlaps(one.keys)).map(({ done }) => done);
    const run = Promise.all(before).then(task);
    const entry = { keys, done: run.catch(() => undefined) };
    this.pending.add(entry);
    void entry.done.then(() => this.pending.delete(entry));
    return run;
  }

  async drain(): Promise<void> {
    while (this.pending.size > 0) await Promise.all([...this.pending].map(({ done }) => done));
  }
}
