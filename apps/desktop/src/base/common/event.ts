import { toDisposable, type IDisposable } from './lifecycle';

/** 듣는 쪽에 내주는 모양. 알리는 것은 Emitter를 가진 쪽만 한다 */
export type Event<T> = (listener: (value: T) => void) => IDisposable;

export class Emitter<T> implements IDisposable {
  private readonly listeners = new Set<(value: T) => void>();

  readonly event: Event<T> = (listener) => {
    // 같은 함수를 두 번 걸어도 따로 치울 수 있게 감싼다
    const own = (value: T) => listener(value);
    this.listeners.add(own);
    return toDisposable(() => this.listeners.delete(own));
  };

  fire(value: T): void {
    for (const listener of [...this.listeners]) {
      // 듣는 쪽 하나가 실패해도 나머지는 들어야 한다
      try {
        listener(value);
      } catch (error) {
        reportError(error);
      }
    }
  }

  dispose(): void {
    this.listeners.clear();
  }
}

let report: (error: unknown) => void = (error) => console.error(error);
const reportError = (error: unknown) => report(error);
/** 아무도 받지 않은 실패를 어디에 적을지. 앱이 켜질 때 한 번 정한다 */
export const setUnexpectedErrorHandler = (handler: (error: unknown) => void): void => void (report = handler);
export const onUnexpectedError = reportError;
