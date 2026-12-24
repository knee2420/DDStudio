import { useCallback, useSyncExternalStore } from 'react';
import type { IObservable } from '../common/observable';

/** 값이 바뀌면 화면을 다시 그린다 */
export function useObservable<T>(source: IObservable<T>): T {
  const subscribe = useCallback(
    (changed: () => void) => {
      const subscription = source.onDidChange(changed);
      return () => subscription.dispose();
    },
    [source],
  );
  return useSyncExternalStore(subscribe, () => source.get());
}
