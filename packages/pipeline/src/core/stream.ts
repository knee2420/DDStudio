export interface StreamEnd {
  /** `cancelled`는 받는 쪽이 끝까지 읽지 않고 그만둔 것 */
  status: 'done' | 'failed' | 'cancelled';
  error?: unknown;
}

export interface TapOptions<T> {
  onItem?: (item: T) => void;
  /** 어떻게 끝나든 한 번 부른다. 받는 쪽이 읽기를 시작하지 않으면 부르지 않는다 */
  onEnd?: (end: StreamEnd) => unknown;
}

/** 조금씩 오는 응답을 그대로 흘려보내며 지켜본다. 감싸는 단계는 응답이 다 오기 전에 끝나므로, 다 온 뒤에 할 일은 여기에 건다 */
export async function* tapStream<T>(source: AsyncIterable<T>, { onItem, onEnd }: TapOptions<T>): AsyncGenerator<T, void, undefined> {
  let end: StreamEnd = { status: 'cancelled' };
  try {
    for await (const item of source) {
      onItem?.(item);
      yield item;
    }
    end = { status: 'done' };
  } catch (error) {
    end = { status: 'failed', error };
    throw error;
  } finally {
    await onEnd?.(end);
  }
}
