import type { RunState } from './types';

/** 한 번에 하나씩 적는다. 적는 동안 바뀐 것은 모아서 다음에 한 번 적는다 */
export function createSaver(save: ((state: RunState) => Promise<void>) | undefined, read: () => RunState, onError: (error: unknown) => void) {
  let writing: Promise<void> | null = null;
  let next: Promise<void> | null = null;
  let broken = false;

  const write = async () => {
    if (broken) return;
    try {
      await save!(structuredClone(read()));
    } catch (error) {
      broken = true;
      onError(error);
    }
  };
  const begin = (): Promise<void> => {
    // 이어서 바뀌는 것까지 함께 적는다. 반만 바뀐 모습이 남지 않는다
    const current = Promise.resolve().then(write).finally(() => {
      if (writing === current) writing = null;
    });
    return (writing = current);
  };

  /** 지금 모습까지 다 적으면 끝난다. 던지지 않는다 */
  return (): Promise<void> => {
    if (!save || broken) return Promise.resolve();
    if (!writing) return begin();
    next ??= writing.then(() => {
      next = null;
      return begin();
    });
    return next;
  };
}
