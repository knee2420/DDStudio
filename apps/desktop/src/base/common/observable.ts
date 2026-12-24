import { Emitter, type Event } from './event';

/** 지금 값과 바뀜을 함께 주는 것. 화면은 `useObservable`로 읽는다 */
export interface IObservable<T> {
  get(): T;
  readonly onDidChange: Event<T>;
}

export class ObservableValue<T> implements IObservable<T> {
  private readonly emitter = new Emitter<T>();
  readonly onDidChange = this.emitter.event;

  constructor(private value: T) {}

  get(): T {
    return this.value;
  }

  set(value: T): void {
    if (Object.is(value, this.value)) return;
    this.value = value;
    this.emitter.fire(value);
  }

  update(change: (value: T) => T): void {
    this.set(change(this.value));
  }
}

/** 다른 값에서 셈한 값. 원래 값이 그대로면 셈한 것도 같은 객체다 */
export function mapObservable<T, R>(source: IObservable<T>, map: (value: T) => R): IObservable<R> {
  let last: { from: T; result: R } | null = null;
  const read = (from: T): R => {
    if (!last || !Object.is(last.from, from)) last = { from, result: map(from) };
    return last.result;
  };
  return { get: () => read(source.get()), onDidChange: (listener) => source.onDidChange((value) => listener(read(value))) };
}

type ValuesOf<S extends readonly IObservable<unknown>[]> = { [K in keyof S]: S[K] extends IObservable<infer T> ? T : never };
/** 여러 값에서 셈한 값. 하나만 바뀌어도 알리고, 모두 그대로면 셈한 것도 같은 객체다 */
export function combineObservables<const S extends readonly IObservable<unknown>[], R>(sources: S, combine: (...values: ValuesOf<S>) => R): IObservable<R> {
  let last: { values: readonly unknown[]; result: R } | null = null;
  const get = (): R => {
    const values = sources.map((source) => source.get());
    if (!last || values.some((value, index) => !Object.is(value, last!.values[index]))) last = { values, result: combine(...(values as unknown as ValuesOf<S>)) };
    return last.result;
  };
  return {
    get,
    onDidChange: (listener) => {
      const subscriptions = sources.map((source) => source.onDidChange(() => listener(get())));
      return { dispose: () => subscriptions.forEach((subscription) => subscription.dispose()) };
    },
  };
}
